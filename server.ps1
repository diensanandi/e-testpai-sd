param(
    [int]$Port = 3080,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$baseDir = $PSScriptRoot
$dataDir = Join-Path $baseDir "data"
$dbPath = Join-Path $dataDir "database.json"
$seedJsPath = Join-Path $baseDir "js\seed.js"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path $dataDir)) {
    New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
}

function Load-SeedObject {
    if (-not (Test-Path $seedJsPath)) {
        throw "Berkas seed.js tidak ditemukan di $seedJsPath"
    }
    $raw = [System.IO.File]::ReadAllText($seedJsPath, $utf8NoBom)
    $raw = $raw -replace '^\s*window\.ETEST_SEED\s*=\s*', ''
    $raw = $raw.Trim()
    if ($raw.EndsWith(";")) {
        $raw = $raw.Substring(0, $raw.Length - 1).Trim()
    }
    return ($raw | ConvertFrom-Json)
}

function Ensure-Database {
    if (-not (Test-Path $dbPath)) {
        $seed = Load-SeedObject
        Save-Database $seed
    }
}

function Load-Database {
    Ensure-Database
    $json = [System.IO.File]::ReadAllText($dbPath, $utf8NoBom)
    $db = $json | ConvertFrom-Json
    # Pastikan properti array tetap bertipe array
    if ($null -eq $db.classes) { $db | Add-Member -NotePropertyName "classes" -NotePropertyValue @() -Force }
    if ($null -eq $db.students) { $db | Add-Member -NotePropertyName "students" -NotePropertyValue @() -Force }
    if ($null -eq $db.questions) { $db | Add-Member -NotePropertyName "questions" -NotePropertyValue @() -Force }
    if ($null -eq $db.attempts) { $db | Add-Member -NotePropertyName "attempts" -NotePropertyValue @() -Force }
    $db.classes = @($db.classes)
    $db.students = @($db.students)
    $db.questions = @($db.questions)
    $db.attempts = @($db.attempts)
    return $db
}

function Save-Database($db) {
    $db.classes = @($db.classes)
    $db.students = @($db.students)
    $db.questions = @($db.questions)
    $db.attempts = @($db.attempts)
    $json = $db | ConvertTo-Json -Depth 15
    [System.IO.File]::WriteAllText($dbPath, $json, $utf8NoBom)
}

function Get-PropValue($obj, [string]$name) {
    if ($null -eq $obj) { return $null }
    if ($obj -is [System.Collections.IDictionary]) {
        if ($obj.Contains($name)) { return $obj[$name] }
        return $null
    }
    $prop = $obj.PSObject.Properties[$name]
    if ($null -ne $prop) { return $prop.Value }
    return $null
}

function Set-PropValue($obj, [string]$name, $value) {
    if ($obj -is [System.Collections.IDictionary]) {
        $obj[$name] = $value
    } else {
        $obj | Add-Member -NotePropertyName $name -NotePropertyValue $value -Force
    }
}

function Normalize-TextAnswer($val) {
    if ($null -eq $val) { return "" }
    $s = $val.ToString().Trim().ToLowerInvariant()
    $s = [System.Text.RegularExpressions.Regex]::Replace($s, "\s+", " ")
    $s = $s.TrimEnd('.', ',', '!', '?', ';', ':')
    return $s.Trim()
}

function Evaluate-Answer($question, $studentAnswer, $manualOverride) {
    if ($null -ne $manualOverride) {
        return [bool]$manualOverride
    }
    if ([string]::IsNullOrWhiteSpace($studentAnswer)) {
        return $false
    }
    $type = $question.type
    $key = if ($null -eq $question.answerKey) { "" } else { $question.answerKey.ToString() }
    if ($type -eq "pg") {
        return ($studentAnswer.ToString().Trim().ToUpperInvariant() -eq $key.Trim().ToUpperInvariant())
    }
    if ($type -eq "bs") {
        return ((Normalize-TextAnswer $studentAnswer) -eq (Normalize-TextAnswer $key))
    }
    $normAns = Normalize-TextAnswer $studentAnswer
    $accepted = $key -split ','
    foreach ($opt in $accepted) {
        $normOpt = Normalize-TextAnswer $opt
        if ($normOpt -ne "" -and $normOpt -eq $normAns) {
            return $true
        }
    }
    return $false
}

function Compute-Keterangan([double]$score, [double]$kkm) {
    if ($score -ge $kkm) {
        if ($score -ge 90) { return "Tuntas (Sangat Baik)" }
        if ($score -ge 80) { return "Tuntas (Baik)" }
        return "Tuntas (Cukup)"
    }
    return "Belum Tuntas (Perlu Bimbingan)"
}

function Recalculate-Attempt($db, $attempt) {
    $qMap = @{}
    foreach ($q in $db.questions) { $qMap[$q.id] = $q }

    $gradeKey = $attempt.grade.ToString()
    $cfg = Get-PropValue $db.examConfigs $gradeKey
    $kkm = if ($null -ne $cfg -and $null -ne $cfg.kkm) { [double]$cfg.kkm } else { 70 }

    $autoResults = [PSCustomObject]@{}
    $correct = 0
    $qIds = @($attempt.questionIds)
    $total = $qIds.Count

    foreach ($qid in $qIds) {
        $q = $qMap[$qid]
        $ans = Get-PropValue $attempt.answers $qid
        $ovr = Get-PropValue $attempt.manualOverrides $qid
        if ($null -eq $q) {
            $isOk = if ($null -ne $ovr) { [bool]$ovr } else { $false }
        } else {
            $isOk = Evaluate-Answer $q $ans $ovr
        }
        Set-PropValue $autoResults $qid $isOk
        if ($isOk) { $correct++ }
    }

    $wrong = $total - $correct
    $score = if ($total -gt 0) { [Math]::Round(($correct / [double]$total) * 100, 2) } else { 0 }
    $ket = Compute-Keterangan $score $kkm

    Set-PropValue $attempt "autoResults" $autoResults
    Set-PropValue $attempt "totalQuestions" $total
    Set-PropValue $attempt "correctCount" $correct
    Set-PropValue $attempt "wrongCount" $wrong
    Set-PropValue $attempt "score" $score
    Set-PropValue $attempt "keterangan" $ket
}

function Sanitize-QuestionForStudent($q) {
    return [PSCustomObject]@{
        id      = $q.id
        grade   = $q.grade
        type    = $q.type
        text    = $q.text
        options = $q.options
    }
}

function Read-JsonBody($request) {
    $reader = New-Object System.IO.StreamReader($request.InputStream, [System.Text.Encoding]::UTF8)
    $text = $reader.ReadToEnd()
    $reader.Close()
    if ([string]::IsNullOrWhiteSpace($text)) { return [PSCustomObject]@{} }
    return ($text | ConvertFrom-Json)
}

function Send-Json($response, $data, [int]$statusCode = 200) {
    $response.StatusCode = $statusCode
    $response.ContentType = "application/json; charset=utf-8"
    $response.Headers.Add("Cache-Control", "no-store")
    $json = $data | ConvertTo-Json -Depth 15
    $bytes = $utf8NoBom.GetBytes($json)
    $response.ContentLength64 = $bytes.Length
    $response.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Send-Error($response, [string]$message, [int]$statusCode = 400) {
    Send-Json $response ([PSCustomObject]@{ ok = $false; error = $message }) $statusCode
}

$adminTokens = @{}

function Require-Admin($request, $response) {
    $auth = $request.Headers["Authorization"]
    if ([string]::IsNullOrWhiteSpace($auth) -or -not $auth.StartsWith("Bearer ")) {
        Send-Error $response "Sesi admin tidak valid atau telah berakhir. Silakan login kembali." 401
        return $false
    }
    $token = $auth.Substring(7).Trim()
    if (-not $adminTokens.ContainsKey($token)) {
        Send-Error $response "Sesi admin telah berakhir. Silakan login kembali." 401
        return $false
    }
    return $true
}

Ensure-Database

$listener = $null
$selectedPort = $Port
for ($p = $Port; $p -le ($Port + 9); $p++) {
    try {
        $tryListener = New-Object System.Net.HttpListener
        $tryListener.Prefixes.Add("http://localhost:$p/")
        $tryListener.Start()
        $listener = $tryListener
        $selectedPort = $p
        break
    } catch {
        if ($tryListener) { $tryListener.Close() }
    }
}

if ($null -eq $listener) {
    Write-Host "Gagal menjalankan server pada port $Port-$($Port+9)." -ForegroundColor Red
    exit 1
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  E-TEST PAI SD - Penilaian PAI & Budi Pekerti SD         " -ForegroundColor Cyan
Write-Host "  Server aktif di : http://localhost:$selectedPort/        " -ForegroundColor Green
Write-Host "  Database        : $dbPath                               " -ForegroundColor Gray
Write-Host "  Tekan Ctrl+C untuk menghentikan server.                 " -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan

if (-not $NoBrowser) {
    Start-Process "http://localhost:$selectedPort/"
}

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response
        $method = $request.HttpMethod.ToUpperInvariant()
        $path = $request.Url.AbsolutePath

        try {
            $response.Headers.Add("Access-Control-Allow-Origin", "*")
            $response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            $response.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization")

            if ($method -eq "OPTIONS") {
                $response.StatusCode = 204
                $response.OutputStream.Close()
                continue
            }

            if ($path.StartsWith("/api/")) {
                $db = Load-Database

                # 1. Health Check
                if ($path -eq "/api/health" -and $method -eq "GET") {
                    Send-Json $response ([PSCustomObject]@{ ok = $true; mode = "server"; port = $selectedPort })
                }
                # 2. Bootstrap Public Data (NO answerKey!)
                elseif ($path -eq "/api/bootstrap" -and $method -eq "GET") {
                    $sortedClasses = @($db.classes | Sort-Object grade, name)
                    $studentsPub = @($db.students | ForEach-Object {
                        [PSCustomObject]@{ id = $_.id; fullName = $_.fullName; classId = $_.classId }
                    } | Sort-Object fullName)
                    $schoolInfo = [PSCustomObject]@{
                        schoolName = $db.settings.schoolName
                        academicYear = $db.settings.academicYear
                        semester = $db.settings.semester
                        allowReviewAfterSubmit = [bool]$db.settings.allowReviewAfterSubmit
                    }
                    Send-Json $response ([PSCustomObject]@{
                        ok = $true
                        schoolInfo = $schoolInfo
                        classes = $sortedClasses
                        students = $studentsPub
                        examConfigs = $db.examConfigs
                    })
                }
                # 3. Student Login
                elseif ($path -eq "/api/student/login" -and $method -eq "POST") {
                    $body = Read-JsonBody $request
                    $fullName = if ($null -eq $body.fullName) { "" } else { $body.fullName.ToString().Trim() }
                    $classId = if ($null -eq $body.classId) { "" } else { $body.classId.ToString().Trim() }
                    $password = if ($null -eq $body.password) { "" } else { $body.password.ToString().Trim() }

                    if ([string]::IsNullOrWhiteSpace($fullName) -or [string]::IsNullOrWhiteSpace($classId)) {
                        Send-Error $response "Nama lengkap dan kelas wajib diisi." 400
                    } elseif ($password -ne "123") {
                        Send-Error $response "Password salah. Password untuk semua siswa adalah 123." 401
                    } else {
                        $cls = $db.classes | Where-Object { $_.id -eq $classId } | Select-Object -First 1
                        if ($null -eq $cls) {
                            Send-Error $response "Kelas tidak ditemukan." 404
                        } else {
                            $normInput = [System.Text.RegularExpressions.Regex]::Replace($fullName.ToLowerInvariant(), "\s+", " ")
                            $student = $db.students | Where-Object {
                                $_.classId -eq $classId -and ([System.Text.RegularExpressions.Regex]::Replace($_.fullName.Trim().ToLowerInvariant(), "\s+", " ") -eq $normInput)
                            } | Select-Object -First 1

                            if ($null -eq $student) {
                                Send-Error $response "Nama '$fullName' tidak terdaftar di $($cls.name). Periksa kembali ejaan atau kelas Anda." 401
                            } else {
                                $cfg = Get-PropValue $db.examConfigs $cls.grade.ToString()
                                $availCount = @($db.questions | Where-Object { [int]$_.grade -eq [int]$cls.grade }).Count
                                $attempt = $db.attempts | Where-Object { $_.studentId -eq $student.id -and [int]$_.grade -eq [int]$cls.grade } | Select-Object -First 1

                                # Cek apakah waktu attempt in_progress sudah habis
                                if ($null -ne $attempt -and $attempt.status -eq "in_progress" -and $null -ne $attempt.endsAt -and $attempt.endsAt -ne "") {
                                    $ends = [DateTimeOffset]::Parse($attempt.endsAt)
                                    if ([DateTimeOffset]::UtcNow -ge $ends) {
                                        Recalculate-Attempt $db $attempt
                                        Set-PropValue $attempt "status" "submitted"
                                        Set-PropValue $attempt "submittedAt" ([DateTimeOffset]::UtcNow.ToString("o"))
                                        Save-Database $db
                                    }
                                }

                                $reviewQuestions = @()
                                if ($null -ne $attempt -and $attempt.status -eq "submitted" -and [bool]$db.settings.allowReviewAfterSubmit) {
                                    $qMap = @{}
                                    foreach ($q in $db.questions) { $qMap[$q.id] = $q }
                                    $reviewQuestions = @($attempt.questionIds | ForEach-Object { $qMap[$_] } | Where-Object { $null -ne $_ })
                                }

                                Send-Json $response ([PSCustomObject]@{
                                    ok = $true
                                    student = $student
                                    classInfo = $cls
                                    examConfig = $cfg
                                    availableQuestionCount = $availCount
                                    attempt = $attempt
                                    reviewQuestions = @($reviewQuestions)
                                })
                            }
                        }
                    }
                }
                # 4. Student Start / Resume Exam
                elseif ($path -eq "/api/student/start" -and $method -eq "POST") {
                    $body = Read-JsonBody $request
                    $student = $db.students | Where-Object { $_.id -eq $body.studentId } | Select-Object -First 1
                    if ($null -eq $student) {
                        Send-Error $response "Data siswa tidak ditemukan." 404
                    } else {
                        $cls = $db.classes | Where-Object { $_.id -eq $student.classId } | Select-Object -First 1
                        $grade = [int]$cls.grade
                        $cfg = Get-PropValue $db.examConfigs $grade.ToString()

                        $existing = $db.attempts | Where-Object { $_.studentId -eq $student.id -and [int]$_.grade -eq $grade } | Select-Object -First 1
                        if ($null -ne $existing) {
                            if ($existing.status -eq "submitted") {
                                Send-Error $response "Ujian sudah dikumpulkan dan tidak dapat diubah lagi." 403
                            } else {
                                # Cek waktu habis
                                if ($null -ne $existing.endsAt -and $existing.endsAt -ne "") {
                                    $ends = [DateTimeOffset]::Parse($existing.endsAt)
                                    if ([DateTimeOffset]::UtcNow -ge $ends) {
                                        Recalculate-Attempt $db $existing
                                        Set-PropValue $existing "status" "submitted"
                                        Set-PropValue $existing "submittedAt" ([DateTimeOffset]::UtcNow.ToString("o"))
                                        Save-Database $db
                                        Send-Json $response ([PSCustomObject]@{ ok = $true; autoSubmitted = $true; attempt = $existing; questions = @() })
                                        $response.OutputStream.Close()
                                        continue
                                    }
                                }
                                $qMap = @{}
                                foreach ($q in $db.questions) { $qMap[$q.id] = $q }
                                $safeQs = @($existing.questionIds | ForEach-Object {
                                    if ($qMap.ContainsKey($_)) { Sanitize-QuestionForStudent $qMap[$_] }
                                } | Where-Object { $null -ne $_ })
                                Send-Json $response ([PSCustomObject]@{ ok = $true; autoSubmitted = $false; attempt = $existing; questions = @($safeQs); examConfig = $cfg })
                            }
                        } else {
                            $gradeQs = @($db.questions | Where-Object { [int]$_.grade -eq $grade })
                            if ($gradeQs.Count -eq 0) {
                                Send-Error $response "Belum ada soal ujian untuk Kelas $grade. Silakan hubungi Guru PAI." 400
                            } else {
                                $targetCount = if ($null -ne $cfg -and [int]$cfg.questionCount -gt 0) { [int]$cfg.questionCount } else { 10 }
                                if ([bool]$cfg.shuffleQuestions) {
                                    $gradeQs = @($gradeQs | Get-Random -Count ([Math]::Min($targetCount, $gradeQs.Count)))
                                } else {
                                    $gradeQs = @($gradeQs | Select-Object -First $targetCount)
                                }
                                $qIds = @($gradeQs | ForEach-Object { $_.id })
                                $now = [DateTimeOffset]::UtcNow
                                $endsAt = $null
                                if ($null -ne $cfg -and [bool]$cfg.timerEnabled -and [int]$cfg.timerMinutes -gt 0) {
                                    $endsAt = $now.AddMinutes([int]$cfg.timerMinutes).ToString("o")
                                }
                                $newAttempt = [PSCustomObject]@{
                                    id = "att-" + [Guid]::NewGuid().ToString("N").Substring(0, 10)
                                    studentId = $student.id
                                    studentName = $student.fullName
                                    classId = $cls.id
                                    className = $cls.name
                                    grade = $grade
                                    examTitle = if ($null -ne $cfg) { $cfg.title } else { "Penilaian PAI Kelas $grade" }
                                    questionIds = @($qIds)
                                    answers = [PSCustomObject]@{}
                                    manualOverrides = [PSCustomObject]@{}
                                    autoResults = [PSCustomObject]@{}
                                    status = "in_progress"
                                    startedAt = $now.ToString("o")
                                    endsAt = $endsAt
                                    submittedAt = $null
                                    totalQuestions = $qIds.Count
                                    correctCount = 0
                                    wrongCount = 0
                                    score = 0
                                    keterangan = ""
                                }
                                $db.attempts = @($db.attempts) + $newAttempt
                                Save-Database $db
                                $safeQs = @($gradeQs | ForEach-Object { Sanitize-QuestionForStudent $_ })
                                Send-Json $response ([PSCustomObject]@{ ok = $true; autoSubmitted = $false; attempt = $newAttempt; questions = @($safeQs); examConfig = $cfg })
                            }
                        }
                    }
                }
                # 5. Student Auto-Save Answer
                elseif ($path -eq "/api/student/save-answer" -and $method -eq "POST") {
                    $body = Read-JsonBody $request
                    $attempt = $db.attempts | Where-Object { $_.id -eq $body.attemptId } | Select-Object -First 1
                    if ($null -eq $attempt) {
                        Send-Error $response "Sesi ujian tidak ditemukan." 404
                    } elseif ($attempt.status -eq "submitted") {
                        Send-Error $response "Ujian sudah dikumpulkan, jawaban tidak dapat diubah." 403
                    } else {
                        if ($null -eq $attempt.answers) { Set-PropValue $attempt "answers" ([PSCustomObject]@{}) }
                        Set-PropValue $attempt.answers $body.questionId $body.answer
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true; savedAt = [DateTimeOffset]::UtcNow.ToString("o") })
                    }
                }
                # 6. Student Submit Exam
                elseif ($path -eq "/api/student/submit" -and $method -eq "POST") {
                    $body = Read-JsonBody $request
                    $attempt = $db.attempts | Where-Object { $_.id -eq $body.attemptId } | Select-Object -First 1
                    if ($null -eq $attempt) {
                        Send-Error $response "Sesi ujian tidak ditemukan." 404
                    } else {
                        if ($attempt.status -ne "submitted") {
                            Recalculate-Attempt $db $attempt
                            Set-PropValue $attempt "status" "submitted"
                            Set-PropValue $attempt "submittedAt" ([DateTimeOffset]::UtcNow.ToString("o"))
                            Save-Database $db
                        }
                        $reviewQuestions = @()
                        if ([bool]$db.settings.allowReviewAfterSubmit) {
                            $qMap = @{}
                            foreach ($q in $db.questions) { $qMap[$q.id] = $q }
                            $reviewQuestions = @($attempt.questionIds | ForEach-Object { $qMap[$_] } | Where-Object { $null -ne $_ })
                        }
                        Send-Json $response ([PSCustomObject]@{
                            ok = $true
                            attempt = $attempt
                            reviewQuestions = @($reviewQuestions)
                        })
                    }
                }
                # 7. Admin Login
                elseif ($path -eq "/api/admin/login" -and $method -eq "POST") {
                    $body = Read-JsonBody $request
                    $user = if ($null -eq $body.username) { "" } else { $body.username.ToString().Trim() }
                    $pass = if ($null -eq $body.password) { "" } else { $body.password.ToString() }
                    if ($user -eq $db.settings.adminUsername -and $pass -eq $db.settings.adminPassword) {
                        $tok = [Guid]::NewGuid().ToString("N")
                        $adminTokens[$tok] = [DateTimeOffset]::UtcNow
                        Send-Json $response ([PSCustomObject]@{ ok = $true; token = $tok; username = $user })
                    } else {
                        Send-Error $response "Username atau password admin salah." 401
                    }
                }
                # 8. Admin Protected Endpoints
                elseif ($path.StartsWith("/api/admin/")) {
                    if (-not (Require-Admin $request $response)) {
                        $response.OutputStream.Close()
                        continue
                    }

                    if ($path -eq "/api/admin/dashboard" -and $method -eq "GET") {
                        $safeSettings = [PSCustomObject]@{
                            schoolName = $db.settings.schoolName
                            academicYear = $db.settings.academicYear
                            semester = $db.settings.semester
                            adminUsername = $db.settings.adminUsername
                            allowReviewAfterSubmit = [bool]$db.settings.allowReviewAfterSubmit
                        }
                        Send-Json $response ([PSCustomObject]@{
                            ok = $true
                            settings = $safeSettings
                            classes = @($db.classes | Sort-Object grade, name)
                            students = @($db.students | Sort-Object classId, fullName)
                            examConfigs = $db.examConfigs
                            questions = @($db.questions)
                            attempts = @($db.attempts)
                        })
                    }
                    # Classes CRUD
                    elseif ($path -eq "/api/admin/classes" -and $method -eq "POST") {
                        $body = Read-JsonBody $request
                        $cid = $body.id.ToString().Trim()
                        $cname = $body.name.ToString().Trim()
                        $cgrade = [int]$body.grade
                        if ([string]::IsNullOrWhiteSpace($cid) -or [string]::IsNullOrWhiteSpace($cname) -or $cgrade -lt 1 -or $cgrade -gt 6) {
                            Send-Error $response "ID kelas, nama kelas, dan tingkat kelas (1-6) wajib valid."
                        } elseif ($db.classes | Where-Object { $_.id -eq $cid }) {
                            Send-Error $response "Kode kelas '$cid' sudah ada."
                        } else {
                            $newCls = [PSCustomObject]@{ id = $cid; name = $cname; grade = $cgrade }
                            $db.classes = @($db.classes) + $newCls
                            Save-Database $db
                            Send-Json $response ([PSCustomObject]@{ ok = $true; classItem = $newCls })
                        }
                    }
                    elseif ($path -eq "/api/admin/classes" -and $method -eq "PUT") {
                        $body = Read-JsonBody $request
                        $cls = $db.classes | Where-Object { $_.id -eq $body.id } | Select-Object -First 1
                        if ($null -eq $cls) {
                            Send-Error $response "Kelas tidak ditemukan." 404
                        } else {
                            Set-PropValue $cls "name" $body.name.ToString().Trim()
                            Set-PropValue $cls "grade" ([int]$body.grade)
                            # Update className on attempts
                            foreach ($att in $db.attempts) {
                                if ($att.classId -eq $cls.id) {
                                    Set-PropValue $att "className" $cls.name
                                }
                            }
                            Save-Database $db
                            Send-Json $response ([PSCustomObject]@{ ok = $true; classItem = $cls })
                        }
                    }
                    elseif ($path -eq "/api/admin/classes" -and $method -eq "DELETE") {
                        $cid = $request.QueryString["id"]
                        $hasStudents = @($db.students | Where-Object { $_.classId -eq $cid }).Count -gt 0
                        if ($hasStudents) {
                            Send-Error $response "Tidak dapat menghapus kelas yang masih memiliki siswa. Hapus atau pindahkan siswa terlebih dahulu."
                        } else {
                            $db.classes = @($db.classes | Where-Object { $_.id -ne $cid })
                            Save-Database $db
                            Send-Json $response ([PSCustomObject]@{ ok = $true })
                        }
                    }
                    # Students CRUD
                    elseif ($path -eq "/api/admin/students" -and $method -eq "POST") {
                        $body = Read-JsonBody $request
                        $fname = $body.fullName.ToString().Trim()
                        $cid = $body.classId.ToString().Trim()
                        if ([string]::IsNullOrWhiteSpace($fname) -or [string]::IsNullOrWhiteSpace($cid)) {
                            Send-Error $response "Nama lengkap dan kelas wajib diisi."
                        } else {
                            $newStu = [PSCustomObject]@{
                                id = "stu-" + [Guid]::NewGuid().ToString("N").Substring(0, 8)
                                fullName = $fname
                                classId = $cid
                            }
                            $db.students = @($db.students) + $newStu
                            Save-Database $db
                            Send-Json $response ([PSCustomObject]@{ ok = $true; student = $newStu })
                        }
                    }
                    elseif ($path -eq "/api/admin/students/bulk" -and $method -eq "POST") {
                        $body = Read-JsonBody $request
                        $cid = $body.classId.ToString().Trim()
                        $names = @($body.names)
                        $added = @()
                        foreach ($n in $names) {
                            $trimmed = $n.ToString().Trim()
                            if (-not [string]::IsNullOrWhiteSpace($trimmed)) {
                                $s = [PSCustomObject]@{
                                    id = "stu-" + [Guid]::NewGuid().ToString("N").Substring(0, 8)
                                    fullName = $trimmed
                                    classId = $cid
                                }
                                $db.students = @($db.students) + $s
                                $added += $s
                            }
                        }
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true; addedCount = $added.Count; students = @($added) })
                    }
                    elseif ($path -eq "/api/admin/students" -and $method -eq "PUT") {
                        $body = Read-JsonBody $request
                        $stu = $db.students | Where-Object { $_.id -eq $body.id } | Select-Object -First 1
                        if ($null -eq $stu) {
                            Send-Error $response "Siswa tidak ditemukan." 404
                        } else {
                            Set-PropValue $stu "fullName" $body.fullName.ToString().Trim()
                            Set-PropValue $stu "classId" $body.classId.ToString().Trim()
                            $cls = $db.classes | Where-Object { $_.id -eq $stu.classId } | Select-Object -First 1
                            foreach ($att in $db.attempts) {
                                if ($att.studentId -eq $stu.id) {
                                    Set-PropValue $att "studentName" $stu.fullName
                                    if ($null -ne $cls) {
                                        Set-PropValue $att "classId" $cls.id
                                        Set-PropValue $att "className" $cls.name
                                    }
                                }
                            }
                            Save-Database $db
                            Send-Json $response ([PSCustomObject]@{ ok = $true; student = $stu })
                        }
                    }
                    elseif ($path -eq "/api/admin/students" -and $method -eq "DELETE") {
                        $sid = $request.QueryString["id"]
                        $db.students = @($db.students | Where-Object { $_.id -ne $sid })
                        $db.attempts = @($db.attempts | Where-Object { $_.studentId -ne $sid })
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true })
                    }
                    # Questions CRUD
                    elseif ($path -eq "/api/admin/questions" -and $method -eq "POST") {
                        $body = Read-JsonBody $request
                        $newQ = [PSCustomObject]@{
                            id = "q-" + $body.grade + "-" + [Guid]::NewGuid().ToString("N").Substring(0, 7)
                            grade = [int]$body.grade
                            type = $body.type.ToString().Trim()
                            text = $body.text.ToString().Trim()
                            options = $body.options
                            answerKey = $body.answerKey.ToString().Trim()
                        }
                        $db.questions = @($db.questions) + $newQ
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true; question = $newQ })
                    }
                    elseif ($path -eq "/api/admin/questions" -and $method -eq "PUT") {
                        $body = Read-JsonBody $request
                        $q = $db.questions | Where-Object { $_.id -eq $body.id } | Select-Object -First 1
                        if ($null -eq $q) {
                            Send-Error $response "Soal tidak ditemukan." 404
                        } else {
                            Set-PropValue $q "grade" ([int]$body.grade)
                            Set-PropValue $q "type" $body.type.ToString().Trim()
                            Set-PropValue $q "text" $body.text.ToString().Trim()
                            Set-PropValue $q "options" $body.options
                            Set-PropValue $q "answerKey" $body.answerKey.ToString().Trim()
                            Save-Database $db
                            Send-Json $response ([PSCustomObject]@{ ok = $true; question = $q })
                        }
                    }
                    elseif ($path -eq "/api/admin/questions/bulk" -and $method -eq "POST") {
                        $body = Read-JsonBody $request
                        $items = @($body.questions)
                        $added = @()
                        foreach ($item in $items) {
                            $txt = if ($null -eq $item.text) { "" } else { $item.text.ToString().Trim() }
                            if (-not [string]::IsNullOrWhiteSpace($txt)) {
                                $newQ = [PSCustomObject]@{
                                    id = "q-" + $item.grade + "-" + [Guid]::NewGuid().ToString("N").Substring(0, 7)
                                    grade = [int]$item.grade
                                    type = $item.type.ToString().Trim()
                                    text = $txt
                                    options = $item.options
                                    answerKey = if ($null -eq $item.answerKey) { "" } else { $item.answerKey.ToString().Trim() }
                                }
                                $db.questions = @($db.questions) + $newQ
                                $added += $newQ
                            }
                        }
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true; addedCount = $added.Count })
                    }
                    elseif ($path -eq "/api/admin/parse-document" -and $method -eq "POST") {
                        $body = Read-JsonBody $request
                        $fileName = if ($null -eq $body.fileName) { "doc.bin" } else { $body.fileName.ToString() }
                        $ext = [System.IO.Path]::GetExtension($fileName).ToLowerInvariant()
                        $bytes = [Convert]::FromBase64String($body.base64Data.ToString())
                        $tmpPath = Join-Path ([System.IO.Path]::GetTempPath()) ("etest_" + [Guid]::NewGuid().ToString("N") + $ext)
                        try {
                            [System.IO.File]::WriteAllBytes($tmpPath, $bytes)
                            $extracted = ""
                            if ($ext -eq ".docx") {
                                Add-Type -AssemblyName System.IO.Compression.FileSystem
                                $zip = [System.IO.Compression.ZipFile]::OpenRead($tmpPath)
                                try {
                                    $entry = $zip.GetEntry("word/document.xml")
                                    if ($null -ne $entry) {
                                        $sr = New-Object System.IO.StreamReader($entry.Open(), [System.Text.Encoding]::UTF8)
                                        $xmlRaw = $sr.ReadToEnd()
                                        $sr.Close()
                                        [xml]$xdoc = $xmlRaw
                                        $ns = New-Object System.Xml.XmlNamespaceManager($xdoc.NameTable)
                                        $ns.AddNamespace("w", "http://schemas.openxmlformats.org/wordprocessingml/2006/main")
                                        $pNodes = $xdoc.SelectNodes("//w:p", $ns)
                                        $linesList = New-Object System.Collections.Generic.List[string]
                                        foreach ($p in $pNodes) {
                                            $tNodes = $p.SelectNodes(".//w:t", $ns)
                                            $sb = New-Object System.Text.StringBuilder
                                            foreach ($t in $tNodes) { [void]$sb.Append($t.InnerText) }
                                            $ln = $sb.ToString().Trim()
                                            if ($ln.Length -gt 0) { $linesList.Add($ln) }
                                        }
                                        $extracted = ($linesList -join "`n")
                                    }
                                } finally {
                                    $zip.Dispose()
                                }
                            } else {
                                $word = $null
                                $doc = $null
                                try {
                                    $word = New-Object -ComObject Word.Application
                                    $word.Visible = $false
                                    $word.DisplayAlerts = 0
                                    $doc = $word.Documents.Open($tmpPath, $false, $true, $false, "", "", $true)
                                    $extracted = $doc.Content.Text
                                } finally {
                                    if ($null -ne $doc) { try { $doc.Close($false) } catch {} }
                                    if ($null -ne $word) { try { $word.Quit() } catch {} }
                                }
                            }
                            Send-Json $response ([PSCustomObject]@{ ok = $true; text = $extracted })
                        } finally {
                            if (Test-Path $tmpPath) { Remove-Item $tmpPath -Force -ErrorAction SilentlyContinue }
                        }
                    }
                    elseif ($path -eq "/api/admin/questions" -and $method -eq "DELETE") {
                        $qid = $request.QueryString["id"]
                        $db.questions = @($db.questions | Where-Object { $_.id -ne $qid })
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true })
                    }
                    # Exam Config per Grade
                    elseif ($path -eq "/api/admin/exam-config" -and $method -eq "PUT") {
                        $body = Read-JsonBody $request
                        $gKey = $body.grade.ToString()
                        $cfg = [PSCustomObject]@{
                            grade = [int]$body.grade
                            title = $body.title.ToString().Trim()
                            questionCount = [int]$body.questionCount
                            timerEnabled = [bool]$body.timerEnabled
                            timerMinutes = [int]$body.timerMinutes
                            displayMode = $body.displayMode.ToString()
                            shuffleQuestions = [bool]$body.shuffleQuestions
                            kkm = [int]$body.kkm
                        }
                        Set-PropValue $db.examConfigs $gKey $cfg
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true; examConfig = $cfg })
                    }
                    # Settings
                    elseif ($path -eq "/api/admin/settings" -and $method -eq "PUT") {
                        $body = Read-JsonBody $request
                        Set-PropValue $db.settings "schoolName" $body.schoolName.ToString().Trim()
                        Set-PropValue $db.settings "academicYear" $body.academicYear.ToString().Trim()
                        Set-PropValue $db.settings "semester" $body.semester.ToString().Trim()
                        Set-PropValue $db.settings "allowReviewAfterSubmit" ([bool]$body.allowReviewAfterSubmit)
                        if (-not [string]::IsNullOrWhiteSpace($body.newAdminPassword)) {
                            Set-PropValue $db.settings "adminPassword" $body.newAdminPassword.ToString()
                        }
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true })
                    }
                    # Manual Grading Override
                    elseif ($path -eq "/api/admin/attempts/grade" -and $method -eq "POST") {
                        $body = Read-JsonBody $request
                        $att = $db.attempts | Where-Object { $_.id -eq $body.attemptId } | Select-Object -First 1
                        if ($null -eq $att) {
                            Send-Error $response "Data ujian siswa tidak ditemukan." 404
                        } else {
                            if ($null -eq $att.manualOverrides) { Set-PropValue $att "manualOverrides" ([PSCustomObject]@{}) }
                            Set-PropValue $att.manualOverrides $body.questionId ([bool]$body.isCorrect)
                            Recalculate-Attempt $db $att
                            Save-Database $db
                            Send-Json $response ([PSCustomObject]@{ ok = $true; attempt = $att })
                        }
                    }
                    # Reset / Ulangi Ujian Siswa
                    elseif ($path -eq "/api/admin/attempts/reset" -and $method -eq "POST") {
                        $body = Read-JsonBody $request
                        $db.attempts = @($db.attempts | Where-Object { $_.id -ne $body.attemptId })
                        Save-Database $db
                        Send-Json $response ([PSCustomObject]@{ ok = $true })
                    }
                    # Reset ke Data Awal
                    elseif ($path -eq "/api/admin/reset-seed" -and $method -eq "POST") {
                        $seed = Load-SeedObject
                        Save-Database $seed
                        Send-Json $response ([PSCustomObject]@{ ok = $true })
                    }
                    else {
                        Send-Error $response "Endpoint admin tidak ditemukan." 404
                    }
                }
                else {
                    Send-Error $response "Endpoint tidak ditemukan." 404
                }
            }
            else {
                # Static File Server
                $relPath = $path.TrimStart('/')
                if ([string]::IsNullOrEmpty($relPath)) { $relPath = "index.html" }
                $relPath = $relPath -replace '/', '\'
                $filePath = [System.IO.Path]::GetFullPath((Join-Path $baseDir $relPath))

                if (-not $filePath.StartsWith($baseDir, [System.StringComparison]::OrdinalIgnoreCase)) {
                    $response.StatusCode = 403
                } elseif (Test-Path $filePath -PathType Leaf) {
                    $bytes = [System.IO.File]::ReadAllBytes($filePath)
                    $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
                    switch ($ext) {
                        ".html" { $response.ContentType = "text/html; charset=utf-8" }
                        ".js"   { $response.ContentType = "application/javascript; charset=utf-8" }
                        ".css"  { $response.ContentType = "text/css; charset=utf-8" }
                        ".json" { $response.ContentType = "application/json; charset=utf-8" }
                        ".svg"  { $response.ContentType = "image/svg+xml" }
                        ".png"  { $response.ContentType = "image/png" }
                        ".jpg"  { $response.ContentType = "image/jpeg" }
                        ".ico"  { $response.ContentType = "image/x-icon" }
                        default { $response.ContentType = "application/octet-stream" }
                    }
                    $response.ContentLength64 = $bytes.Length
                    $response.OutputStream.Write($bytes, 0, $bytes.Length)
                } else {
                    $response.StatusCode = 404
                    $msg = $utf8NoBom.GetBytes("404 Berkas Tidak Ditemukan")
                    $response.OutputStream.Write($msg, 0, $msg.Length)
                }
            }
        } catch {
            try {
                Send-Error $response ("Kesalahan server: " + $_.Exception.Message) 500
            } catch {}
        } finally {
            try { $response.OutputStream.Close() } catch {}
        }
    }
} finally {
    if ($listener) { $listener.Stop(); $listener.Close() }
}

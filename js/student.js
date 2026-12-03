// Modul Siswa: Login, Beranda Identitas, Pengerjaan Tes (Auto-Save & Timer), dan Hasil Nilai Otomatis

(function (global) {
  function esc(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDuration(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    return `${pad(mins)}:${pad(secs)}`;
  }

  function formatTypeLabel(type) {
    if (type === "pg") return "Pilihan Ganda";
    if (type === "bs") return "Benar / Salah";
    return "Isian Singkat";
  }

  const StudentModule = {
    state: {
      student: null,
      classInfo: null,
      examConfig: null,
      availableQuestionCount: 0,
      attempt: null,
      questions: [],
      reviewQuestions: [],
      currentIndex: 0,
      displayMode: "single", // "single" | "all"
      timerInterval: null,
      saveStatus: "Tersimpan otomatis",
      isianDebounce: null
    },

    clearTimer() {
      if (this.state.timerInterval) {
        clearInterval(this.state.timerInterval);
        this.state.timerInterval = null;
      }
    },

    logout() {
      this.clearTimer();
      this.state.student = null;
      this.state.classInfo = null;
      this.state.examConfig = null;
      this.state.attempt = null;
      this.state.questions = [];
      this.state.reviewQuestions = [];
      this.state.currentIndex = 0;
      global.App.renderStudentLogin();
    },

    renderLogin(container, bootstrapData) {
      this.clearTimer();
      const classes = bootstrapData.classes || [];
      const students = bootstrapData.students || [];
      const schoolInfo = bootstrapData.schoolInfo || {};

      const classOptions = classes
        .map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
        .join("");

      container.innerHTML = `
        <div class="container">
          <section class="islamic-hero">
            <div class="hero-content">
              <div>
                <div class="hero-salam">☪️ Assalamu'alaikum Warahmatullahi Wabarakatuh</div>
                <h1 class="hero-title">Selamat Datang di E-TEST PAI SD</h1>
                <p class="hero-desc">
                  Aplikasi Penilaian Mata Pelajaran Pendidikan Agama Islam dan Budi Pekerti
                  ${schoolInfo.schoolName ? "— " + esc(schoolInfo.schoolName) : ""}.
                  Silakan masuk menggunakan nama lengkap, pilih kelasmu, dan masukkan password.
                </p>
              </div>
              <div class="hero-ornament">
                <img src="assets/logo-sdn1-cineumbeuy.jpg" alt="Logo SD Negeri 1 Cineumbeuy" class="hero-school-logo" />
              </div>
            </div>
          </section>

          <div class="login-grid">
            <div class="card">
              <div class="card-header">
                <h2 class="card-title">🎒 Login Siswa</h2>
                <span class="badge badge-blue">Kelas 1 – Kelas 6</span>
              </div>

              <div id="studentLoginAlert"></div>

              <form id="studentLoginForm" autocomplete="off">
                <div class="form-group">
                  <label class="form-label" for="stuClassSelect">1. Pilih Kelas</label>
                  <select id="stuClassSelect" class="form-select" required>
                    <option value="">-- Pilih Kelas Kamu --</option>
                    ${classOptions}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label" for="stuFullNameInput">2. Nama Lengkap Siswa</label>
                  <input type="text" id="stuFullNameInput" class="form-control" placeholder="Ketik nama lengkap atau klik namamu di bawah" required />
                  <div id="stuNameSuggestions" class="name-suggestions hidden"></div>
                </div>

                <div class="form-group">
                  <label class="form-label" for="stuPasswordInput">3. Password</label>
                  <div class="password-wrap">
                    <input type="password" id="stuPasswordInput" class="form-control" placeholder="Masukkan password (123)" required />
                    <button type="button" class="password-toggle" id="toggleStuPwd">Lihat</button>
                  </div>
                  <div class="form-hint">Password standar untuk semua siswa adalah <strong>123</strong>.</div>
                </div>

                <button type="submit" class="btn btn-primary btn-lg btn-block" id="btnStudentLogin">
                  MASUK KE UJIAN →
                </button>
              </form>
            </div>

            <div class="card">
              <div class="card-header">
                <h2 class="card-title">📖 Adab &amp; Tata Tertib Ujian</h2>
              </div>
              <ol style="padding-left: 18px; margin: 0 0 16px; color: var(--slate-700); display: grid; gap: 8px;">
                <li>Awali dengan membaca <strong>Bismillahirrahmanirrahim</strong> sebelum mengerjakan soal.</li>
                <li>Pastikan memilih <strong>Kelas</strong> yang sesuai dengan kelasmu.</li>
                <li>Kerjakan soal dengan <strong>jujur dan mandiri</strong>.</li>
                <li>Jawabanmu akan <strong>tersimpan otomatis</strong> saat memilih atau mengetik jawaban.</li>
                <li>Periksa kembali nomor soal di panel kanan agar tidak ada soal yang terlewat sebelum menekan tombol <strong>SELESAI UJIAN</strong>.</li>
              </ol>
              <div class="alert alert-info" style="margin-bottom: 0;">
                <strong>Catatan Guru PAI:</strong> Data siswa dan soal dikelola melalui menu <strong>Login Guru / Admin</strong> di pojok kanan atas.
              </div>
            </div>
          </div>
        </div>
      `;

      const classSelect = document.getElementById("stuClassSelect");
      const nameInput = document.getElementById("stuFullNameInput");
      const suggestionsBox = document.getElementById("stuNameSuggestions");
      const pwdInput = document.getElementById("stuPasswordInput");
      const toggleBtn = document.getElementById("toggleStuPwd");
      const alertBox = document.getElementById("studentLoginAlert");

      function updateNameSuggestions() {
        const cid = classSelect.value;
        const query = nameInput.value.trim().toLowerCase();
        if (!cid) {
          suggestionsBox.classList.add("hidden");
          suggestionsBox.innerHTML = "";
          return;
        }
        const matched = students.filter((s) => s.classId === cid && (!query || s.fullName.toLowerCase().includes(query)));
        if (matched.length === 0) {
          suggestionsBox.classList.add("hidden");
          suggestionsBox.innerHTML = "";
          return;
        }
        suggestionsBox.classList.remove("hidden");
        suggestionsBox.innerHTML = `
          <div class="name-suggestions-title">Daftar siswa di kelas ini (${matched.length} siswa — klik namamu untuk mengisi otomatis):</div>
          <div class="chip-list">
            ${matched
              .map((s) => `<button type="button" class="name-chip" data-name="${esc(s.fullName)}">${esc(s.fullName)}</button>`)
              .join("")}
          </div>
        `;
        suggestionsBox.querySelectorAll(".name-chip").forEach((btn) => {
          btn.addEventListener("click", () => {
            nameInput.value = btn.getAttribute("data-name");
            pwdInput.focus();
          });
        });
      }

      classSelect.addEventListener("change", updateNameSuggestions);
      nameInput.addEventListener("input", updateNameSuggestions);

      toggleBtn.addEventListener("click", () => {
        const isPwd = pwdInput.type === "password";
        pwdInput.type = isPwd ? "text" : "password";
        toggleBtn.textContent = isPwd ? "Sembunyi" : "Lihat";
      });

      document.getElementById("studentLoginForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        alertBox.innerHTML = "";
        const btn = document.getElementById("btnStudentLogin");
        btn.disabled = true;
        btn.textContent = "Memeriksa data...";
        try {
          const res = await global.ETestDB.studentLogin({
            fullName: nameInput.value,
            classId: classSelect.value,
            password: pwdInput.value
          });
          this.state.student = res.student;
          this.state.classInfo = res.classInfo;
          this.state.examConfig = res.examConfig;
          this.state.availableQuestionCount = res.availableQuestionCount;
          this.state.attempt = res.attempt;
          this.state.reviewQuestions = res.reviewQuestions || [];
          this.state.displayMode = (res.examConfig && res.examConfig.displayMode) || "single";
          global.App.toast(`Selamat datang, ${res.student.fullName}!`, "success");
          this.renderStudentPortal(container);
        } catch (err) {
          alertBox.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
          btn.disabled = false;
          btn.textContent = "MASUK KE UJIAN →";
        }
      });
    },

    renderStudentPortal(container) {
      this.clearTimer();
      const { student, classInfo, examConfig, attempt, availableQuestionCount } = this.state;

      if (attempt && attempt.status === "submitted") {
        this.renderResult(container);
        return;
      }

      const targetCount = examConfig ? Math.min(Number(examConfig.questionCount) || 10, availableQuestionCount) : availableQuestionCount;
      const isResume = attempt && attempt.status === "in_progress";
      const timerText = examConfig && examConfig.timerEnabled ? `${examConfig.timerMinutes} menit` : "Tanpa batas waktu";

      container.innerHTML = `
        <div class="container" style="max-width: 780px;">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="badge badge-blue" style="margin-bottom: 6px;">Identitas Siswa Terverifikasi</div>
                <h2 class="card-title" style="font-size: 1.35rem;">Assalamu'alaikum, ${esc(student.fullName)}!</h2>
              </div>
              <button type="button" class="btn btn-outline-primary btn-sm" id="btnStudentLogout">Keluar</button>
            </div>

            <div class="stats-grid" style="margin-bottom: 18px;">
              <div class="stat-card">
                <div class="stat-label">Nama Lengkap</div>
                <div class="stat-value" style="font-size: 1.12rem;">${esc(student.fullName)}</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Kelas</div>
                <div class="stat-value" style="font-size: 1.12rem;">${esc(classInfo.name)}</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Jumlah Soal</div>
                <div class="stat-value" style="font-size: 1.12rem;">${isResume ? attempt.totalQuestions : targetCount} Soal</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Waktu Ujian</div>
                <div class="stat-value" style="font-size: 1.12rem;">${esc(timerText)}</div>
              </div>
            </div>

            <div class="alert alert-info">
              <strong>Judul Ujian:</strong> ${esc(examConfig ? examConfig.title : "Penilaian PAI-BP")}<br/>
              <span style="font-size: 0.85rem;">Kamu hanya dapat mengerjakan ujian sesuai kelasmu (<strong>${esc(classInfo.name)}</strong>).</span>
            </div>

            ${
              availableQuestionCount === 0
                ? `<div class="alert alert-warning">Belum ada soal yang tersedia untuk ${esc(classInfo.name)}. Silakan hubungi Guru PAI.</div>`
                : `
                <div style="text-align: center; padding: 10px 0;">
                  <p style="color: var(--slate-600); margin-bottom: 16px;">
                    ${
                      isResume
                        ? "Kamu memiliki ujian yang sedang berlangsung. Klik tombol di bawah untuk melanjutkan."
                        : "Bacalah <strong>Bismillahirrahmanirrahim</strong> sebelum memulai ujian."
                    }
                  </p>
                  <button type="button" class="btn btn-primary btn-lg" id="btnStartExam">
                    ${isResume ? "▶ LANJUTKAN UJIAN" : "▶ MULAI KERJAKAN UJIAN"}
                  </button>
                </div>
              `
            }
          </div>
        </div>
      `;

      document.getElementById("btnStudentLogout").addEventListener("click", () => this.logout());
      const startBtn = document.getElementById("btnStartExam");
      if (startBtn) {
        startBtn.addEventListener("click", async () => {
          startBtn.disabled = true;
          startBtn.textContent = "Menyiapkan soal...";
          try {
            const res = await global.ETestDB.startExam({
              studentId: student.id,
              classId: classInfo.id
            });
            this.state.attempt = res.attempt;
            this.state.questions = res.questions || [];
            if (res.examConfig) this.state.examConfig = res.examConfig;
            this.state.currentIndex = 0;

            if (res.autoSubmitted || (res.attempt && res.attempt.status === "submitted")) {
              global.App.toast("Waktu ujian telah berakhir, jawaban otomatis dikumpulkan.", "info");
              const loginRefresh = await global.ETestDB.studentLogin({
                fullName: student.fullName,
                classId: classInfo.id,
                password: "123"
              });
              this.state.attempt = loginRefresh.attempt;
              this.state.reviewQuestions = loginRefresh.reviewQuestions || [];
              this.renderResult(container);
              return;
            }

            this.renderExamWorkspace(container);
          } catch (err) {
            global.App.toast(err.message, "error");
            startBtn.disabled = false;
            startBtn.textContent = isResume ? "▶ LANJUTKAN UJIAN" : "▶ MULAI KERJAKAN UJIAN";
          }
        });
      }
    },

    renderExamWorkspace(container) {
      this.clearTimer();
      const { student, classInfo, attempt, questions, examConfig } = this.state;
      const total = questions.length;

      const answeredCount = () =>
        questions.filter((q) => {
          const val = (attempt.answers || {})[q.id];
          return val !== undefined && val !== null && String(val).trim() !== "";
        }).length;

      const updateNavBadgesAndCounts = () => {
        const countEl = document.getElementById("answeredProgressText");
        if (countEl) countEl.textContent = `Terjawab: ${answeredCount()} / ${total} soal`;
        const saveEl = document.getElementById("autoSaveIndicator");
        if (saveEl) saveEl.textContent = this.state.saveStatus;

        document.querySelectorAll(".qnum-btn").forEach((btn) => {
          const qid = btn.getAttribute("data-qid");
          const idx = Number(btn.getAttribute("data-idx"));
          const val = (attempt.answers || {})[qid];
          const isAns = val !== undefined && val !== null && String(val).trim() !== "";
          btn.classList.toggle("answered", isAns);
          btn.classList.toggle("current", this.state.displayMode === "single" && idx === this.state.currentIndex);
        });
      };

      const renderQuestionCard = (q, idx) => {
        const currentAns = (attempt.answers || {})[q.id] || "";
        let inputHtml = "";

        if (q.type === "pg") {
          const letters = ["A", "B", "C", "D"];
          inputHtml = `
            <div class="option-list">
              ${letters
                .map((L) => {
                  const text = (q.options && q.options[L]) || "";
                  if (!text) return "";
                  const selected = String(currentAns).toUpperCase() === L ? "selected" : "";
                  return `
                    <button type="button" class="option-item ${selected}" data-qid="${esc(q.id)}" data-val="${L}">
                      <span class="option-letter">${L}</span>
                      <span>${esc(text)}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>
          `;
        } else if (q.type === "bs") {
          inputHtml = `
            <div class="bs-grid">
              ${["Benar", "Salah"]
                .map((opt) => {
                  const selected = String(currentAns).toLowerCase() === opt.toLowerCase() ? "selected" : "";
                  return `
                    <button type="button" class="option-item ${selected}" data-qid="${esc(q.id)}" data-val="${opt}">
                      <span class="option-letter">${opt === "Benar" ? "✓" : "✕"}</span>
                      <span><strong>${opt}</strong></span>
                    </button>
                  `;
                })
                .join("")}
            </div>
          `;
        } else {
          inputHtml = `
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label" for="isian-${esc(q.id)}">Tulis jawaban singkatmu di sini:</label>
              <input type="text" id="isian-${esc(q.id)}" class="form-control isian-input" data-qid="${esc(q.id)}" value="${esc(currentAns)}" placeholder="Ketik jawaban singkat..." autocomplete="off" />
            </div>
          `;
        }

        return `
          <div class="question-card" id="qcard-${esc(q.id)}">
            <div class="question-top">
              <span class="question-num-badge">Soal Nomor ${idx + 1} dari ${total}</span>
              <span class="badge badge-blue">${formatTypeLabel(q.type)}</span>
            </div>
            <div class="question-text">${esc(q.text)}</div>
            ${inputHtml}
          </div>
        `;
      };

      const renderQuestionsArea = () => {
        const area = document.getElementById("questionsArea");
        if (!area) return;

        if (this.state.displayMode === "single") {
          const idx = this.state.currentIndex;
          const q = questions[idx];
          area.innerHTML = `
            ${renderQuestionCard(q, idx)}
            <div class="exam-nav-buttons">
              <button type="button" class="btn btn-outline-primary" id="btnPrevQuestion" ${idx === 0 ? "disabled" : ""}>
                ← SEBELUMNYA
              </button>
              <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                ${
                  idx < total - 1
                    ? `<button type="button" class="btn btn-primary" id="btnNextQuestion">SELANJUTNYA →</button>`
                    : `<button type="button" class="btn btn-success" id="btnFinishExamMain">✓ SELESAI UJIAN</button>`
                }
              </div>
            </div>
          `;

          const prevBtn = document.getElementById("btnPrevQuestion");
          if (prevBtn) {
            prevBtn.addEventListener("click", () => {
              if (this.state.currentIndex > 0) {
                this.state.currentIndex -= 1;
                renderQuestionsArea();
                updateNavBadgesAndCounts();
              }
            });
          }
          const nextBtn = document.getElementById("btnNextQuestion");
          if (nextBtn) {
            nextBtn.addEventListener("click", () => {
              if (this.state.currentIndex < total - 1) {
                this.state.currentIndex += 1;
                renderQuestionsArea();
                updateNavBadgesAndCounts();
              }
            });
          }
          const finishMain = document.getElementById("btnFinishExamMain");
          if (finishMain) {
            finishMain.addEventListener("click", () => this.openSubmitConfirmation(container));
          }
        } else {
          area.innerHTML = `
            ${questions.map((q, idx) => renderQuestionCard(q, idx)).join("")}
            <div class="exam-nav-buttons" style="justify-content: flex-end;">
              <button type="button" class="btn btn-success btn-lg" id="btnFinishExamAll">✓ SELESAI UJIAN</button>
            </div>
          `;
          const finishAll = document.getElementById("btnFinishExamAll");
          if (finishAll) {
            finishAll.addEventListener("click", () => this.openSubmitConfirmation(container));
          }
        }

        // Bind Option Clicks (PG & BS)
        area.querySelectorAll(".option-item").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const qid = btn.getAttribute("data-qid");
            const val = btn.getAttribute("data-val");
            attempt.answers = attempt.answers || {};
            attempt.answers[qid] = val;

            // Update visual selection within same card
            const card = btn.closest(".question-card");
            if (card) {
              card.querySelectorAll(".option-item").forEach((b) => b.classList.remove("selected"));
            }
            btn.classList.add("selected");

            await this.persistAnswer(qid, val, updateNavBadgesAndCounts);
          });
        });

        // Bind Isian Singkat Auto-Save
        area.querySelectorAll(".isian-input").forEach((inp) => {
          inp.addEventListener("input", () => {
            const qid = inp.getAttribute("data-qid");
            const val = inp.value;
            attempt.answers = attempt.answers || {};
            attempt.answers[qid] = val;
            this.state.saveStatus = "Menyimpan...";
            updateNavBadgesAndCounts();
            if (this.state.isianDebounce) clearTimeout(this.state.isianDebounce);
            this.state.isianDebounce = setTimeout(() => {
              this.persistAnswer(qid, val, updateNavBadgesAndCounts);
            }, 350);
          });
          inp.addEventListener("blur", () => {
            const qid = inp.getAttribute("data-qid");
            const val = inp.value;
            if (this.state.isianDebounce) clearTimeout(this.state.isianDebounce);
            this.persistAnswer(qid, val, updateNavBadgesAndCounts);
          });
        });
      };

      const hasTimer = Boolean(attempt.endsAt);

      container.innerHTML = `
        <div class="container">
          <div class="exam-header-card">
            <div class="exam-student-info">
              <h2>${esc(attempt.examTitle || (examConfig && examConfig.title) || "Ujian PAI-BP")}</h2>
              <div class="exam-meta-pills">
                <span>👤 <strong>${esc(student.fullName)}</strong></span>
                <span>•</span>
                <span>🏫 <strong>${esc(classInfo.name)}</strong></span>
                <span>•</span>
                <span>📝 <strong>${total} Soal</strong></span>
                <span>•</span>
                <span id="answeredProgressText" class="badge badge-blue">Terjawab: ${answeredCount()} / ${total} soal</span>
              </div>
            </div>

            <div class="exam-controls-right">
              <span class="badge badge-green" id="autoSaveIndicator">Tersimpan otomatis</span>
              <button type="button" class="btn btn-outline-primary btn-sm" id="btnToggleDisplayMode">
                ${this.state.displayMode === "single" ? "Tampilkan Semua Soal" : "Tampilkan Satu per Satu"}
              </button>
              ${
                hasTimer
                  ? `<div class="timer-box" id="examTimerBox">⏱ <span id="examTimerText">--:--</span></div>`
                  : `<div class="timer-box">⏱ Tanpa Batas Waktu</div>`
              }
            </div>
          </div>

          <div class="exam-layout">
            <div id="questionsArea"></div>

            <aside class="nav-map-card">
              <div style="display: flex; align-items: center; justify-content: space-between;">
                <strong style="color: var(--blue-800);">Navigasi Nomor Soal</strong>
              </div>
              <div class="nav-map-grid" id="navMapGrid">
                ${questions
                  .map(
                    (q, idx) =>
                      `<button type="button" class="qnum-btn" data-qid="${esc(q.id)}" data-idx="${idx}">${idx + 1}</button>`
                  )
                  .join("")}
              </div>
              <div class="legend-row">
                <span><span class="legend-dot" style="background: var(--emerald-600);"></span>Sudah dijawab</span>
                <span><span class="legend-dot" style="background: var(--white); border: 1.5px solid var(--slate-300);"></span>Belum dijawab</span>
              </div>
              <button type="button" class="btn btn-success btn-block" id="btnSidebarFinish">
                ✓ SELESAI UJIAN
              </button>
            </aside>
          </div>
        </div>
      `;

      renderQuestionsArea();
      updateNavBadgesAndCounts();

      // Navigasi Nomor Soal clicks
      document.querySelectorAll(".qnum-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.getAttribute("data-idx"));
          const qid = btn.getAttribute("data-qid");
          if (this.state.displayMode === "single") {
            this.state.currentIndex = idx;
            renderQuestionsArea();
            updateNavBadgesAndCounts();
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else {
            const el = document.getElementById("qcard-" + qid);
            if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        });
      });

      document.getElementById("btnToggleDisplayMode").addEventListener("click", () => {
        this.state.displayMode = this.state.displayMode === "single" ? "all" : "single";
        const btn = document.getElementById("btnToggleDisplayMode");
        btn.textContent = this.state.displayMode === "single" ? "Tampilkan Semua Soal" : "Tampilkan Satu per Satu";
        renderQuestionsArea();
        updateNavBadgesAndCounts();
      });

      document.getElementById("btnSidebarFinish").addEventListener("click", () => {
        this.openSubmitConfirmation(container);
      });

      // Countdown Timer
      if (hasTimer) {
        const endTimeMs = new Date(attempt.endsAt).getTime();
        const tick = async () => {
          const remSec = Math.floor((endTimeMs - Date.now()) / 1000);
          const timerTextEl = document.getElementById("examTimerText");
          const timerBoxEl = document.getElementById("examTimerBox");
          if (timerTextEl) timerTextEl.textContent = formatDuration(remSec);
          if (timerBoxEl) timerBoxEl.classList.toggle("timer-urgent", remSec <= 300);
          if (remSec <= 0) {
            this.clearTimer();
            global.App.toast("Waktu ujian habis! Jawaban otomatis dikumpulkan.", "info");
            await this.submitNow(container);
          }
        };
        tick();
        this.state.timerInterval = setInterval(tick, 1000);
      }
    },

    async persistAnswer(questionId, answer, onDone) {
      try {
        this.state.saveStatus = "Menyimpan...";
        if (onDone) onDone();
        await global.ETestDB.saveAnswer({
          attemptId: this.state.attempt.id,
          questionId,
          answer
        });
        this.state.saveStatus = "Tersimpan otomatis ✓";
      } catch (err) {
        this.state.saveStatus = "Gagal menyimpan!";
        global.App.toast(err.message, "error");
      }
      if (onDone) onDone();
    },

    openSubmitConfirmation(container) {
      const { attempt, questions } = this.state;
      const total = questions.length;
      const unansweredNums = [];
      questions.forEach((q, idx) => {
        const val = (attempt.answers || {})[q.id];
        if (val === undefined || val === null || String(val).trim() === "") {
          unansweredNums.push(idx + 1);
        }
      });
      const answered = total - unansweredNums.length;

      global.App.showModal({
        title: "Konfirmasi Selesai Ujian",
        bodyHtml: `
          <p style="margin-top: 0;">Apakah kamu yakin ingin mengakhiri dan mengumpulkan ujian sekarang?</p>
          <div class="alert ${unansweredNums.length > 0 ? "alert-warning" : "alert-success"}">
            <strong>Ringkasan Jawaban:</strong><br/>
            • Sudah dijawab: <strong>${answered} dari ${total} soal</strong><br/>
            • Belum dijawab: <strong>${unansweredNums.length} soal</strong>
            ${
              unansweredNums.length > 0
                ? `<div style="margin-top: 6px;">Nomor yang belum dijawab: <strong>${unansweredNums.join(", ")}</strong></div>`
                : ""
            }
          </div>
          <p style="margin-bottom: 0; font-size: 0.9rem; color: var(--slate-600);">
            Setelah ujian dikumpulkan, jawaban tidak dapat diubah lagi dan nilaimu akan langsung muncul.
          </p>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-primary" id="btnCancelSubmit">Kembali Mengerjakan</button>
          <button type="button" class="btn btn-success" id="btnConfirmSubmit">✓ Ya, Kumpulkan Ujian</button>
        `,
        onMount: () => {
          document.getElementById("btnCancelSubmit").addEventListener("click", () => global.App.closeModal());
          document.getElementById("btnConfirmSubmit").addEventListener("click", async () => {
            const btn = document.getElementById("btnConfirmSubmit");
            btn.disabled = true;
            btn.textContent = "Mengumpulkan...";
            global.App.closeModal();
            await this.submitNow(container);
          });
        }
      });
    },

    async submitNow(container) {
      this.clearTimer();
      try {
        const res = await global.ETestDB.submitExam({ attemptId: this.state.attempt.id });
        this.state.attempt = res.attempt;
        this.state.reviewQuestions = res.reviewQuestions || [];
        global.App.toast("Alhamdulillah, ujian berhasil dikumpulkan!", "success");
        this.renderResult(container);
      } catch (err) {
        global.App.toast(err.message, "error");
      }
    },

    renderResult(container) {
      this.clearTimer();
      const { student, classInfo, attempt, reviewQuestions } = this.state;
      const isTuntas = String(attempt.keterangan || "").startsWith("Tuntas");

      let reviewHtml = "";
      if (reviewQuestions && reviewQuestions.length > 0) {
        reviewHtml = `
          <div class="card" style="margin-top: 20px;">
            <div class="card-header">
              <h3 class="card-title">📋 Pembahasan &amp; Kunci Jawaban (Setelah Ujian Selesai)</h3>
            </div>
            <div style="display: grid; gap: 12px;">
              ${reviewQuestions
                .map((q, idx) => {
                  const ans = (attempt.answers || {})[q.id] || "-";
                  const isOk = Boolean((attempt.autoResults || {})[q.id]);
                  const optText = q.type === "pg" && q.options && q.options[ans] ? `${ans}. ${q.options[ans]}` : ans;
                  const keyText =
                    q.type === "pg" && q.options && q.options[q.answerKey]
                      ? `${q.answerKey}. ${q.options[q.answerKey]}`
                      : q.answerKey;
                  return `
                    <div style="border: 1px solid ${isOk ? "#a7f3d0" : "#fecaca"}; background: ${isOk ? "#f0fdf4" : "#fef2f2"}; border-radius: 12px; padding: 14px;">
                      <div style="display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 6px;">
                        <strong>Soal ${idx + 1} (${formatTypeLabel(q.type)})</strong>
                        <span class="badge ${isOk ? "badge-green" : "badge-red"}">${isOk ? "✓ Benar" : "✕ Salah"}</span>
                      </div>
                      <div style="margin-bottom: 8px; font-weight: 600;">${esc(q.text)}</div>
                      <div style="font-size: 0.9rem;">
                        Jawaban Kamu: <strong>${esc(optText)}</strong><br/>
                        Kunci Jawaban: <strong style="color: var(--blue-800);">${esc(keyText)}</strong>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>
        `;
      }

      container.innerHTML = `
        <div class="container" style="max-width: 840px;">
          <div class="card">
            <div class="result-hero">
              <div class="badge ${isTuntas ? "badge-green" : "badge-amber"}" style="font-size: 0.88rem;">
                ${isTuntas ? "🌟 Alhamdulillah, Ujian Selesai!" : "📘 Ujian Telah Dikumpulkan"}
              </div>
              <h2 style="margin: 10px 0 4px; color: var(--blue-800);">${esc(student.fullName)} — ${esc(classInfo.name)}</h2>
              <p style="margin: 0; color: var(--slate-600);">${esc(attempt.examTitle)}</p>

              <div class="score-circle">
                <span class="score-circle-num">${esc(attempt.score)}</span>
                <span class="score-circle-lbl">Nilai Akhir</span>
              </div>

              <div style="font-weight: 800; font-size: 1.08rem; color: ${isTuntas ? "var(--emerald-700)" : "var(--amber-600)"};">
                ${esc(attempt.keterangan)}
              </div>
            </div>

            <div class="stats-grid">
              <div class="stat-card text-center">
                <div class="stat-label">Jumlah Soal</div>
                <div class="stat-value">${attempt.totalQuestions}</div>
              </div>
              <div class="stat-card text-center">
                <div class="stat-label">Jawaban Benar</div>
                <div class="stat-value" style="color: var(--emerald-600);">${attempt.correctCount}</div>
              </div>
              <div class="stat-card text-center">
                <div class="stat-label">Jawaban Salah</div>
                <div class="stat-value" style="color: var(--red-600);">${attempt.wrongCount}</div>
              </div>
              <div class="stat-card text-center">
                <div class="stat-label">Status</div>
                <div class="stat-value" style="font-size: 1.05rem; color: var(--blue-700);">Terkunci ✓</div>
              </div>
            </div>

            <div class="alert alert-info" style="margin-bottom: 16px;">
              Jawabanmu telah terkunci dan tersimpan di database. Jika diperlukan mengulang ujian, silakan hubungi Guru PAI.
            </div>

            <div style="text-align: center;">
              <button type="button" class="btn btn-primary" id="btnResultLogout">Kembali ke Halaman Login</button>
            </div>
          </div>

          ${reviewHtml}
        </div>
      `;

      document.getElementById("btnResultLogout").addEventListener("click", () => this.logout());
    }
  };

  global.StudentModule = StudentModule;
})(window);

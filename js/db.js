// Dual-Layer Persistent Database Engine for E-TEST PAI SD
// Menggunakan Server API + file database.json jika dijalankan lewat server lokal,
// dan otomatis beralih ke IndexedDB browser jika index.html dibuka langsung (file://).

(function (global) {
  const DB_NAME = "ETestPaiSdDB";
  const DB_VERSION = 1;
  const STORE_NAME = "appState";
  const STATE_KEY = "mainDatabase";
  const FALLBACK_LS_KEY = "etest_pai_sd_db_v1";
  const TOKEN_KEY = "etest_pai_sd_admin_token";

  let backendMode = "detecting"; // "server" | "indexeddb" | "localstorage"
  let idbInstance = null;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function normalizeTextAnswer(val) {
    if (val === null || val === undefined) return "";
    return String(val)
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[.,!?;:]+$/g, "")
      .trim();
  }

  function evaluateAnswer(question, studentAnswer, manualOverride) {
    if (typeof manualOverride === "boolean") return manualOverride;
    if (studentAnswer === null || studentAnswer === undefined || String(studentAnswer).trim() === "") {
      return false;
    }
    const type = question.type;
    const key = question.answerKey ? String(question.answerKey) : "";
    if (type === "pg") {
      return String(studentAnswer).trim().toUpperCase() === key.trim().toUpperCase();
    }
    if (type === "bs") {
      return normalizeTextAnswer(studentAnswer) === normalizeTextAnswer(key);
    }
    // isian singkat: mendukung beberapa alternatif dipisah koma
    const normAns = normalizeTextAnswer(studentAnswer);
    const accepted = key.split(",").map(normalizeTextAnswer).filter(Boolean);
    return accepted.includes(normAns);
  }

  function computeKeterangan(score, kkm) {
    const threshold = Number(kkm) || 70;
    if (score >= threshold) {
      if (score >= 90) return "Tuntas (Sangat Baik)";
      if (score >= 80) return "Tuntas (Baik)";
      return "Tuntas (Cukup)";
    }
    return "Belum Tuntas (Perlu Bimbingan)";
  }

  function recalculateAttempt(db, attempt) {
    const qMap = {};
    (db.questions || []).forEach((q) => { qMap[q.id] = q; });
    const cfg = (db.examConfigs || {})[String(attempt.grade)];
    const kkm = cfg && cfg.kkm ? Number(cfg.kkm) : 70;

    const autoResults = {};
    let correct = 0;
    const qIds = attempt.questionIds || [];
    const total = qIds.length;

    qIds.forEach((qid) => {
      const q = qMap[qid];
      const ans = (attempt.answers || {})[qid];
      const ovr = (attempt.manualOverrides || {})[qid];
      const isOk = q ? evaluateAnswer(q, ans, ovr) : Boolean(ovr);
      autoResults[qid] = isOk;
      if (isOk) correct += 1;
    });

    const wrong = total - correct;
    const score = total > 0 ? Math.round((correct / total) * 10000) / 100 : 0;

    attempt.autoResults = autoResults;
    attempt.totalQuestions = total;
    attempt.correctCount = correct;
    attempt.wrongCount = wrong;
    attempt.score = score;
    attempt.keterangan = computeKeterangan(score, kkm);
    return attempt;
  }

  function sanitizeQuestion(q) {
    return {
      id: q.id,
      grade: q.grade,
      type: q.type,
      text: q.text,
      options: q.options ? clone(q.options) : {}
    };
  }

  function uid(prefix) {
    return prefix + "-" + Math.random().toString(36).slice(2, 10);
  }

  // ---------------- IndexedDB Helpers ----------------
  function openIdb() {
    if (idbInstance) return Promise.resolve(idbInstance);
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error("IndexedDB tidak didukung"));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = (e) => {
        idbInstance = e.target.result;
        resolve(idbInstance);
      };
      req.onerror = () => reject(req.error || new Error("Gagal membuka IndexedDB"));
    });
  }

  async function idbGetState() {
    try {
      const idb = await openIdb();
      return await new Promise((resolve, reject) => {
        const tx = idb.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(STATE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      const raw = global.localStorage.getItem(FALLBACK_LS_KEY);
      return raw ? JSON.parse(raw) : null;
    }
  }

  async function idbSaveState(state) {
    try {
      const idb = await openIdb();
      await new Promise((resolve, reject) => {
        const tx = idb.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(state, STATE_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      backendMode = "indexeddb";
    } catch (_) {
      global.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(state));
      backendMode = "localstorage";
    }
  }

  async function loadLocalDb() {
    let db = await idbGetState();
    if (!db || (db.settings && db.settings.schoolName === "SD Negeri Harapan Bangsa" && (!db.attempts || db.attempts.length === 0))) {
      db = clone(global.ETEST_SEED);
      await idbSaveState(db);
    }
    return db;
  }

  // ---------------- Server API Helpers ----------------
  async function detectBackend() {
    if (backendMode !== "detecting") return backendMode;
    if (global.location.protocol.startsWith("http")) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 1200);
        const res = await fetch("/api/health", { signal: ctrl.signal, cache: "no-store" });
        clearTimeout(t);
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok) {
            backendMode = "server";
            return backendMode;
          }
        }
      } catch (_) {}
    }
    await loadLocalDb();
    if (backendMode === "detecting") backendMode = "indexeddb";
    return backendMode;
  }

  async function apiFetch(url, options = {}) {
    const token = global.sessionStorage.getItem(TOKEN_KEY) || "";
    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    if (token && url.startsWith("/api/admin/")) {
      headers["Authorization"] = "Bearer " + token;
    }
    const res = await fetch(url, Object.assign({}, options, { headers }));
    const data = await res.json();
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || "Permintaan gagal");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ---------------- Public API ----------------
  const DB = {
    async init() {
      await detectBackend();
      return backendMode;
    },

    getMode() {
      return backendMode;
    },

    getAdminToken() {
      return global.sessionStorage.getItem(TOKEN_KEY) || "";
    },

    clearAdminToken() {
      global.sessionStorage.removeItem(TOKEN_KEY);
    },

    async bootstrap() {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/bootstrap");
      }
      const db = await loadLocalDb();
      const classes = clone(db.classes).sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name));
      const students = clone(db.students)
        .map((s) => ({ id: s.id, fullName: s.fullName, classId: s.classId }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
      return {
        ok: true,
        schoolInfo: {
          schoolName: db.settings.schoolName,
          academicYear: db.settings.academicYear,
          semester: db.settings.semester,
          allowReviewAfterSubmit: Boolean(db.settings.allowReviewAfterSubmit)
        },
        classes,
        students,
        examConfigs: clone(db.examConfigs)
      };
    },

    async studentLogin({ fullName, classId, password }) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/student/login", {
          method: "POST",
          body: JSON.stringify({ fullName, classId, password })
        });
      }
      const nameTrim = String(fullName || "").trim();
      const clsId = String(classId || "").trim();
      const pass = String(password || "").trim();
      if (!nameTrim || !clsId) throw new Error("Nama lengkap dan kelas wajib diisi.");
      if (pass !== "123") throw new Error("Password salah. Password untuk semua siswa adalah 123.");

      const db = await loadLocalDb();
      const cls = db.classes.find((c) => c.id === clsId);
      if (!cls) throw new Error("Kelas tidak ditemukan.");

      const normInput = nameTrim.toLowerCase().replace(/\s+/g, " ");
      const student = db.students.find(
        (s) => s.classId === clsId && s.fullName.trim().toLowerCase().replace(/\s+/g, " ") === normInput
      );
      if (!student) {
        throw new Error(`Nama '${nameTrim}' tidak terdaftar di ${cls.name}. Periksa kembali ejaan atau kelas Anda.`);
      }

      const cfg = db.examConfigs[String(cls.grade)];
      const availCount = db.questions.filter((q) => Number(q.grade) === Number(cls.grade)).length;
      let attempt = db.attempts.find((a) => a.studentId === student.id && Number(a.grade) === Number(cls.grade)) || null;

      if (attempt && attempt.status === "in_progress" && attempt.endsAt) {
        if (Date.now() >= new Date(attempt.endsAt).getTime()) {
          recalculateAttempt(db, attempt);
          attempt.status = "submitted";
          attempt.submittedAt = new Date().toISOString();
          await idbSaveState(db);
        }
      }

      let reviewQuestions = [];
      if (attempt && attempt.status === "submitted" && db.settings.allowReviewAfterSubmit) {
        const qMap = {};
        db.questions.forEach((q) => { qMap[q.id] = q; });
        reviewQuestions = attempt.questionIds.map((id) => qMap[id]).filter(Boolean);
      }

      return {
        ok: true,
        student: clone(student),
        classInfo: clone(cls),
        examConfig: clone(cfg),
        availableQuestionCount: availCount,
        attempt: attempt ? clone(attempt) : null,
        reviewQuestions: clone(reviewQuestions)
      };
    },

    async startExam({ studentId, classId }) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/student/start", {
          method: "POST",
          body: JSON.stringify({ studentId, classId })
        });
      }
      const db = await loadLocalDb();
      const student = db.students.find((s) => s.id === studentId);
      if (!student) throw new Error("Data siswa tidak ditemukan.");
      const cls = db.classes.find((c) => c.id === student.classId);
      const grade = Number(cls.grade);
      const cfg = db.examConfigs[String(grade)];

      const existing = db.attempts.find((a) => a.studentId === student.id && Number(a.grade) === grade);
      if (existing) {
        if (existing.status === "submitted") {
          throw new Error("Ujian sudah dikumpulkan dan tidak dapat diubah lagi.");
        }
        if (existing.endsAt && Date.now() >= new Date(existing.endsAt).getTime()) {
          recalculateAttempt(db, existing);
          existing.status = "submitted";
          existing.submittedAt = new Date().toISOString();
          await idbSaveState(db);
          return { ok: true, autoSubmitted: true, attempt: clone(existing), questions: [], examConfig: clone(cfg) };
        }
        const qMap = {};
        db.questions.forEach((q) => { qMap[q.id] = q; });
        const safeQs = existing.questionIds.map((id) => qMap[id]).filter(Boolean).map(sanitizeQuestion);
        return { ok: true, autoSubmitted: false, attempt: clone(existing), questions: safeQs, examConfig: clone(cfg) };
      }

      let gradeQs = db.questions.filter((q) => Number(q.grade) === grade);
      if (gradeQs.length === 0) {
        throw new Error(`Belum ada soal ujian untuk Kelas ${grade}. Silakan hubungi Guru PAI.`);
      }
      const targetCount = cfg && Number(cfg.questionCount) > 0 ? Number(cfg.questionCount) : 10;
      if (cfg && cfg.shuffleQuestions) {
        gradeQs = clone(gradeQs).sort(() => Math.random() - 0.5).slice(0, targetCount);
      } else {
        gradeQs = gradeQs.slice(0, targetCount);
      }
      const qIds = gradeQs.map((q) => q.id);
      const now = new Date();
      const endsAt =
        cfg && cfg.timerEnabled && Number(cfg.timerMinutes) > 0
          ? new Date(now.getTime() + Number(cfg.timerMinutes) * 60000).toISOString()
          : null;

      const newAttempt = {
        id: uid("att"),
        studentId: student.id,
        studentName: student.fullName,
        classId: cls.id,
        className: cls.name,
        grade,
        examTitle: cfg ? cfg.title : `Penilaian PAI Kelas ${grade}`,
        questionIds: qIds,
        answers: {},
        manualOverrides: {},
        autoResults: {},
        status: "in_progress",
        startedAt: now.toISOString(),
        endsAt,
        submittedAt: null,
        totalQuestions: qIds.length,
        correctCount: 0,
        wrongCount: 0,
        score: 0,
        keterangan: ""
      };
      db.attempts.push(newAttempt);
      await idbSaveState(db);
      return {
        ok: true,
        autoSubmitted: false,
        attempt: clone(newAttempt),
        questions: gradeQs.map(sanitizeQuestion),
        examConfig: clone(cfg)
      };
    },

    async saveAnswer({ attemptId, questionId, answer }) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/student/save-answer", {
          method: "POST",
          body: JSON.stringify({ attemptId, questionId, answer })
        });
      }
      const db = await loadLocalDb();
      const attempt = db.attempts.find((a) => a.id === attemptId);
      if (!attempt) throw new Error("Sesi ujian tidak ditemukan.");
      if (attempt.status === "submitted") throw new Error("Ujian sudah dikumpulkan, jawaban tidak dapat diubah.");
      attempt.answers = attempt.answers || {};
      attempt.answers[questionId] = answer;
      await idbSaveState(db);
      return { ok: true, savedAt: new Date().toISOString() };
    },

    async submitExam({ attemptId }) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/student/submit", {
          method: "POST",
          body: JSON.stringify({ attemptId })
        });
      }
      const db = await loadLocalDb();
      const attempt = db.attempts.find((a) => a.id === attemptId);
      if (!attempt) throw new Error("Sesi ujian tidak ditemukan.");
      if (attempt.status !== "submitted") {
        recalculateAttempt(db, attempt);
        attempt.status = "submitted";
        attempt.submittedAt = new Date().toISOString();
        await idbSaveState(db);
      }
      let reviewQuestions = [];
      if (db.settings.allowReviewAfterSubmit) {
        const qMap = {};
        db.questions.forEach((q) => { qMap[q.id] = q; });
        reviewQuestions = attempt.questionIds.map((id) => qMap[id]).filter(Boolean);
      }
      return { ok: true, attempt: clone(attempt), reviewQuestions: clone(reviewQuestions) };
    },

    async adminLogin({ username, password }) {
      await this.init();
      if (backendMode === "server") {
        const res = await apiFetch("/api/admin/login", {
          method: "POST",
          body: JSON.stringify({ username, password })
        });
        global.sessionStorage.setItem(TOKEN_KEY, res.token);
        return res;
      }
      const db = await loadLocalDb();
      if (String(username || "").trim() === db.settings.adminUsername && String(password || "") === db.settings.adminPassword) {
        const tok = uid("localtok");
        global.sessionStorage.setItem(TOKEN_KEY, tok);
        return { ok: true, token: tok, username: db.settings.adminUsername };
      }
      throw new Error("Username atau password admin salah.");
    },

    async getAdminDashboard() {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/dashboard");
      }
      const db = await loadLocalDb();
      return {
        ok: true,
        settings: {
          schoolName: db.settings.schoolName,
          academicYear: db.settings.academicYear,
          semester: db.settings.semester,
          adminUsername: db.settings.adminUsername,
          allowReviewAfterSubmit: Boolean(db.settings.allowReviewAfterSubmit)
        },
        classes: clone(db.classes).sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name)),
        students: clone(db.students).sort((a, b) => a.classId.localeCompare(b.classId) || a.fullName.localeCompare(b.fullName)),
        examConfigs: clone(db.examConfigs),
        questions: clone(db.questions),
        attempts: clone(db.attempts)
      };
    },

    async saveClass(payload, isEdit) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/classes", {
          method: isEdit ? "PUT" : "POST",
          body: JSON.stringify(payload)
        });
      }
      const db = await loadLocalDb();
      const cid = String(payload.id || "").trim();
      const cname = String(payload.name || "").trim();
      const cgrade = Number(payload.grade);
      if (!cid || !cname || cgrade < 1 || cgrade > 6) throw new Error("Data kelas tidak valid.");
      if (isEdit) {
        const cls = db.classes.find((c) => c.id === cid);
        if (!cls) throw new Error("Kelas tidak ditemukan.");
        cls.name = cname;
        cls.grade = cgrade;
        db.attempts.forEach((a) => {
          if (a.classId === cid) a.className = cname;
        });
      } else {
        if (db.classes.some((c) => c.id === cid)) throw new Error(`Kode kelas '${cid}' sudah ada.`);
        db.classes.push({ id: cid, name: cname, grade: cgrade });
      }
      await idbSaveState(db);
      return { ok: true };
    },

    async deleteClass(id) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/classes?id=" + encodeURIComponent(id), { method: "DELETE" });
      }
      const db = await loadLocalDb();
      if (db.students.some((s) => s.classId === id)) {
        throw new Error("Tidak dapat menghapus kelas yang masih memiliki siswa.");
      }
      db.classes = db.classes.filter((c) => c.id !== id);
      await idbSaveState(db);
      return { ok: true };
    },

    async saveStudent(payload, isEdit) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/students", {
          method: isEdit ? "PUT" : "POST",
          body: JSON.stringify(payload)
        });
      }
      const db = await loadLocalDb();
      const fullName = String(payload.fullName || "").trim();
      const classId = String(payload.classId || "").trim();
      if (!fullName || !classId) throw new Error("Nama lengkap dan kelas wajib diisi.");
      if (isEdit) {
        const stu = db.students.find((s) => s.id === payload.id);
        if (!stu) throw new Error("Siswa tidak ditemukan.");
        stu.fullName = fullName;
        stu.classId = classId;
        const cls = db.classes.find((c) => c.id === classId);
        db.attempts.forEach((a) => {
          if (a.studentId === stu.id) {
            a.studentName = fullName;
            if (cls) {
              a.classId = cls.id;
              a.className = cls.name;
            }
          }
        });
      } else {
        db.students.push({ id: uid("stu"), fullName, classId });
      }
      await idbSaveState(db);
      return { ok: true };
    },

    async bulkAddStudents({ classId, names }) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/students/bulk", {
          method: "POST",
          body: JSON.stringify({ classId, names })
        });
      }
      const db = await loadLocalDb();
      let count = 0;
      names.forEach((n) => {
        const trimmed = String(n || "").trim();
        if (trimmed) {
          db.students.push({ id: uid("stu"), fullName: trimmed, classId });
          count += 1;
        }
      });
      await idbSaveState(db);
      return { ok: true, addedCount: count };
    },

    async deleteStudent(id) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/students?id=" + encodeURIComponent(id), { method: "DELETE" });
      }
      const db = await loadLocalDb();
      db.students = db.students.filter((s) => s.id !== id);
      db.attempts = db.attempts.filter((a) => a.studentId !== id);
      await idbSaveState(db);
      return { ok: true };
    },

    async saveQuestion(payload, isEdit) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/questions", {
          method: isEdit ? "PUT" : "POST",
          body: JSON.stringify(payload)
        });
      }
      const db = await loadLocalDb();
      if (isEdit) {
        const q = db.questions.find((item) => item.id === payload.id);
        if (!q) throw new Error("Soal tidak ditemukan.");
        q.grade = Number(payload.grade);
        q.type = payload.type;
        q.text = String(payload.text || "").trim();
        q.options = payload.options || {};
        q.answerKey = String(payload.answerKey || "").trim();
      } else {
        db.questions.push({
          id: uid("q-" + payload.grade),
          grade: Number(payload.grade),
          type: payload.type,
          text: String(payload.text || "").trim(),
          options: payload.options || {},
          answerKey: String(payload.answerKey || "").trim()
        });
      }
      await idbSaveState(db);
      return { ok: true };
    },

    async deleteQuestion(id) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/questions?id=" + encodeURIComponent(id), { method: "DELETE" });
      }
      const db = await loadLocalDb();
      db.questions = db.questions.filter((q) => q.id !== id);
      await idbSaveState(db);
      return { ok: true };
    },

    async bulkAddQuestions(questionsList) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/questions/bulk", {
          method: "POST",
          body: JSON.stringify({ questions: questionsList })
        });
      }
      const db = await loadLocalDb();
      let count = 0;
      (questionsList || []).forEach((q) => {
        const text = String(q.text || "").trim();
        if (text) {
          db.questions.push({
            id: uid("q-" + q.grade),
            grade: Number(q.grade),
            type: q.type,
            text,
            options: q.options || {},
            answerKey: String(q.answerKey || "").trim()
          });
          count += 1;
        }
      });
      await idbSaveState(db);
      return { ok: true, addedCount: count };
    },

    async parseDocumentOnServer(fileName, arrayBuffer) {
      await this.init();
      const bytes = new Uint8Array(arrayBuffer);
      let binary = "";
      const chunk = 8192;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      const base64Data = btoa(binary);
      const res = await apiFetch("/api/admin/parse-document", {
        method: "POST",
        body: JSON.stringify({ fileName, base64Data })
      });
      return res.text || "";
    },

    async saveExamConfig(cfg) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/exam-config", {
          method: "PUT",
          body: JSON.stringify(cfg)
        });
      }
      const db = await loadLocalDb();
      db.examConfigs[String(cfg.grade)] = {
        grade: Number(cfg.grade),
        title: String(cfg.title || "").trim(),
        questionCount: Number(cfg.questionCount) || 10,
        timerEnabled: Boolean(cfg.timerEnabled),
        timerMinutes: Number(cfg.timerMinutes) || 30,
        displayMode: cfg.displayMode || "single",
        shuffleQuestions: Boolean(cfg.shuffleQuestions),
        kkm: Number(cfg.kkm) || 70
      };
      await idbSaveState(db);
      return { ok: true };
    },

    async saveSettings(payload) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/settings", {
          method: "PUT",
          body: JSON.stringify(payload)
        });
      }
      const db = await loadLocalDb();
      db.settings.schoolName = String(payload.schoolName || "").trim();
      db.settings.academicYear = String(payload.academicYear || "").trim();
      db.settings.semester = String(payload.semester || "").trim();
      db.settings.allowReviewAfterSubmit = Boolean(payload.allowReviewAfterSubmit);
      if (payload.newAdminPassword && String(payload.newAdminPassword).trim() !== "") {
        db.settings.adminPassword = String(payload.newAdminPassword);
      }
      await idbSaveState(db);
      return { ok: true };
    },

    async manualGradeAttempt({ attemptId, questionId, isCorrect }) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/attempts/grade", {
          method: "POST",
          body: JSON.stringify({ attemptId, questionId, isCorrect })
        });
      }
      const db = await loadLocalDb();
      const att = db.attempts.find((a) => a.id === attemptId);
      if (!att) throw new Error("Data ujian tidak ditemukan.");
      att.manualOverrides = att.manualOverrides || {};
      att.manualOverrides[questionId] = Boolean(isCorrect);
      recalculateAttempt(db, att);
      await idbSaveState(db);
      return { ok: true, attempt: clone(att) };
    },

    async resetAttempt(attemptId) {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/attempts/reset", {
          method: "POST",
          body: JSON.stringify({ attemptId })
        });
      }
      const db = await loadLocalDb();
      db.attempts = db.attempts.filter((a) => a.id !== attemptId);
      await idbSaveState(db);
      return { ok: true };
    },

    async resetSeed() {
      await this.init();
      if (backendMode === "server") {
        return apiFetch("/api/admin/reset-seed", { method: "POST", body: "{}" });
      }
      const fresh = clone(global.ETEST_SEED);
      await idbSaveState(fresh);
      return { ok: true };
    }
  };

  global.ETestDB = DB;
})(window);

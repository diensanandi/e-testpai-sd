// Modul Guru / Admin: Login Admin, Dashboard, Kelola Kelas & Siswa, Bank Soal, Pengaturan Ujian, Koreksi Manual, & Rekap Nilai + Ekspor Excel

(function (global) {
  function esc(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function typeLabel(t) {
    if (t === "pg") return "Pilihan Ganda";
    if (t === "bs") return "Benar / Salah";
    return "Isian Singkat";
  }

  const AdminModule = {
    state: {
      activeTab: "overview", // "overview" | "results" | "students" | "questions" | "settings"
      data: null,
      // Filters
      resultClassFilter: "all",
      resultSearch: "",
      resultSort: "highest", // "highest" | "lowest" | "name" | "newest"
      studentClassFilter: "all",
      studentSearch: "",
      questionGradeFilter: "1",
      questionTypeFilter: "all",
      questionSearch: "",
      configGrade: "1"
    },

    renderLogin(container) {
      if (global.ETestDB.getAdminToken()) {
        this.loadAndRenderDashboard(container);
        return;
      }

      container.innerHTML = `
        <div class="container" style="max-width: 500px;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">👨‍🏫 Login Guru / Admin PAI</h2>
              <span class="badge badge-blue">Khusus Guru</span>
            </div>

            <div id="adminLoginAlert"></div>

            <form id="adminLoginForm" autocomplete="off">
              <div class="form-group">
                <label class="form-label" for="admUser">Username Admin</label>
                <input type="text" id="admUser" class="form-control" placeholder="Masukkan username (admin)" required />
              </div>

              <div class="form-group">
                <label class="form-label" for="admPass">Password Admin</label>
                <div class="password-wrap">
                  <input type="password" id="admPass" class="form-control" placeholder="Masukkan password admin" required />
                  <button type="button" class="password-toggle" id="toggleAdmPwd">Lihat</button>
                </div>
              </div>

              <div class="alert alert-info" style="font-size: 0.86rem;">
                <strong>Akun Default Guru/Admin:</strong><br/>
                Username: <code>admin</code> • Password: <code>admin123</code><br/>
                <span style="color: var(--slate-600);">Anda dapat mengganti password di menu Pengaturan setelah masuk.</span>
              </div>

              <button type="submit" class="btn btn-primary btn-lg btn-block" id="btnAdminLogin">
                MASUK DASHBOARD GURU →
              </button>
            </form>
          </div>
        </div>
      `;

      const pwdInp = document.getElementById("admPass");
      document.getElementById("toggleAdmPwd").addEventListener("click", () => {
        const isPwd = pwdInp.type === "password";
        pwdInp.type = isPwd ? "text" : "password";
        document.getElementById("toggleAdmPwd").textContent = isPwd ? "Sembunyi" : "Lihat";
      });

      document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const alertBox = document.getElementById("adminLoginAlert");
        alertBox.innerHTML = "";
        const btn = document.getElementById("btnAdminLogin");
        btn.disabled = true;
        btn.textContent = "Memverifikasi...";
        try {
          await global.ETestDB.adminLogin({
            username: document.getElementById("admUser").value,
            password: pwdInp.value
          });
          global.App.toast("Berhasil masuk ke Dashboard Guru!", "success");
          await this.loadAndRenderDashboard(container);
        } catch (err) {
          alertBox.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
          btn.disabled = false;
          btn.textContent = "MASUK DASHBOARD GURU →";
        }
      });
    },

    async loadAndRenderDashboard(container) {
      try {
        const res = await global.ETestDB.getAdminDashboard();
        this.state.data = res;
        this.renderDashboard(container);
      } catch (err) {
        if (err.status === 401) {
          global.ETestDB.clearAdminToken();
          this.renderLogin(container);
          return;
        }
        container.innerHTML = `
          <div class="container">
            <div class="alert alert-danger">${esc(err.message)}</div>
          </div>
        `;
      }
    },

    logout() {
      global.ETestDB.clearAdminToken();
      this.state.data = null;
      global.App.toast("Anda telah keluar dari Dashboard Guru.", "info");
      global.App.renderAdminLogin();
    },

    renderDashboard(container) {
      const data = this.state.data;
      if (!data) return;
      const tab = this.state.activeTab;

      container.innerHTML = `
        <div class="container">
          <div class="card card-compact" style="margin-bottom: 18px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
            <div>
              <div class="badge badge-blue" style="margin-bottom: 4px;">Panel Guru &amp; Administrator PAI</div>
              <h1 style="margin: 0; font-size: 1.32rem; color: var(--blue-800);">Dashboard E-TEST PAI SD</h1>
              <div style="font-size: 0.86rem; color: var(--slate-500);">
                ${esc(data.settings.schoolName)} • ${esc(data.settings.semester)} (${esc(data.settings.academicYear)})
              </div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button type="button" class="btn btn-outline-primary btn-sm" id="btnRefreshAdmin">↻ Muat Ulang</button>
              <button type="button" class="btn btn-outline-danger btn-sm" id="btnAdminLogout">Keluar Admin</button>
            </div>
          </div>

          <div class="admin-tabs" role="tablist">
            <button type="button" class="tab-btn ${tab === "overview" ? "active" : ""}" data-tab="overview">📊 Ringkasan &amp; Rata-rata</button>
            <button type="button" class="tab-btn ${tab === "results" ? "active" : ""}" data-tab="results">🏆 Rekapitulasi Nilai</button>
            <button type="button" class="tab-btn ${tab === "students" ? "active" : ""}" data-tab="students">👥 Kelas &amp; Siswa</button>
            <button type="button" class="tab-btn ${tab === "questions" ? "active" : ""}" data-tab="questions">📝 Bank Soal Ujian</button>
            <button type="button" class="tab-btn ${tab === "settings" ? "active" : ""}" data-tab="settings">⚙️ Pengaturan Ujian</button>
          </div>

          <div id="adminTabBody"></div>
        </div>
      `;

      document.getElementById("btnRefreshAdmin").addEventListener("click", () => this.loadAndRenderDashboard(container));
      document.getElementById("btnAdminLogout").addEventListener("click", () => this.logout());
      container.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.activeTab = btn.getAttribute("data-tab");
          this.renderDashboard(container);
        });
      });

      const bodyEl = document.getElementById("adminTabBody");
      if (tab === "overview") this.renderOverviewTab(bodyEl, container);
      else if (tab === "results") this.renderResultsTab(bodyEl, container);
      else if (tab === "students") this.renderStudentsTab(bodyEl, container);
      else if (tab === "questions") this.renderQuestionsTab(bodyEl, container);
      else if (tab === "settings") this.renderSettingsTab(bodyEl, container);
    },

    // ================= TAB 1: RINGKASAN & RATA-RATA KELAS =================
    renderOverviewTab(bodyEl, rootContainer) {
      const { classes, students, questions, attempts, examConfigs } = this.state.data;
      const submittedAttempts = attempts.filter((a) => a.status === "submitted");
      const avgAll =
        submittedAttempts.length > 0
          ? (submittedAttempts.reduce((sum, a) => sum + Number(a.score || 0), 0) / submittedAttempts.length).toFixed(2)
          : "0";

      const classRows = classes.map((cls) => {
        const clsStudents = students.filter((s) => s.classId === cls.id);
        const clsSubmitted = submittedAttempts.filter((a) => a.classId === cls.id);
        const scores = clsSubmitted.map((a) => Number(a.score || 0));
        const avg = scores.length > 0 ? (scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(2) : "-";
        const max = scores.length > 0 ? Math.max(...scores) : "-";
        const min = scores.length > 0 ? Math.min(...scores) : "-";
        return `
          <tr>
            <td><strong>${esc(cls.name)}</strong></td>
            <td class="text-center">Kelas ${cls.grade}</td>
            <td class="text-center">${clsStudents.length} siswa</td>
            <td class="text-center">${clsSubmitted.length} siswa</td>
            <td class="text-center"><strong>${avg}</strong></td>
            <td class="text-center">${max}</td>
            <td class="text-center">${min}</td>
          </tr>
        `;
      }).join("");

      const gradeReadiness = [1, 2, 3, 4, 5, 6].map((g) => {
        const cfg = examConfigs[String(g)] || { questionCount: 10, timerEnabled: true, timerMinutes: 30 };
        const bankCount = questions.filter((q) => Number(q.grade) === g).length;
        const ok = bankCount >= Number(cfg.questionCount || 10);
        return `
          <tr>
            <td><strong>Kelas ${g}</strong></td>
            <td>${esc(cfg.title || `Ujian Kelas ${g}`)}</td>
            <td class="text-center">${bankCount} soal</td>
            <td class="text-center">${cfg.questionCount} soal</td>
            <td class="text-center">${cfg.timerEnabled ? `${cfg.timerMinutes} menit` : "Nonaktif"}</td>
            <td class="text-center">
              <span class="badge ${ok ? "badge-green" : "badge-amber"}">
                ${ok ? "✓ Siap" : `Kurang ${Number(cfg.questionCount) - bankCount} soal`}
              </span>
            </td>
          </tr>
        `;
      }).join("");

      bodyEl.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-label">Total Kelas</div>
            <div class="stat-value">${classes.length}</div>
            <div class="stat-sub">Kelas 1A, 1B – Kelas 6</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Total Siswa Terdaftar</div>
            <div class="stat-value">${students.length}</div>
            <div class="stat-sub">Password siswa: 123</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Total Bank Soal</div>
            <div class="stat-value">${questions.length}</div>
            <div class="stat-sub">PG, Isian, Benar/Salah</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Ujian Selesai</div>
            <div class="stat-value">${submittedAttempts.length}</div>
            <div class="stat-sub">Rata-rata nilai: <strong>${avgAll}</strong></div>
          </div>
        </div>

        <div class="card" style="margin-bottom: 20px;">
          <div class="card-header">
            <h3 class="card-title">📈 Rata-rata Nilai Per Kelas</h3>
            <button type="button" class="btn btn-outline-primary btn-sm" id="btnGoResults">Lihat Rekap Lengkap →</button>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Kelas</th>
                  <th class="text-center">Jenjang</th>
                  <th class="text-center">Jumlah Siswa</th>
                  <th class="text-center">Sudah Selesai</th>
                  <th class="text-center">Rata-rata Nilai</th>
                  <th class="text-center">Nilai Tertinggi</th>
                  <th class="text-center">Nilai Terendah</th>
                </tr>
              </thead>
              <tbody>${classRows}</tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📚 Kesiapan Soal &amp; Pengaturan Per Jenjang</h3>
            <button type="button" class="btn btn-outline-primary btn-sm" id="btnGoConfig">Atur Soal &amp; Waktu →</button>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Jenjang</th>
                  <th>Judul Ujian</th>
                  <th class="text-center">Bank Soal</th>
                  <th class="text-center">Target Soal Ujian</th>
                  <th class="text-center">Waktu Ujian</th>
                  <th class="text-center">Status</th>
                </tr>
              </thead>
              <tbody>${gradeReadiness}</tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById("btnGoResults").addEventListener("click", () => {
        this.state.activeTab = "results";
        this.renderDashboard(rootContainer);
      });
      document.getElementById("btnGoConfig").addEventListener("click", () => {
        this.state.activeTab = "settings";
        this.renderDashboard(rootContainer);
      });
    },

    // ================= TAB 2: REKAPITULASI HASIL NILAI =================
    renderResultsTab(bodyEl, rootContainer) {
      const { classes, attempts, settings } = this.state.data;
      const submittedOnly = attempts.filter((a) => a.status === "submitted");

      const getFiltered = () => {
        const clsFilter = this.state.resultClassFilter;
        const search = this.state.resultSearch.trim().toLowerCase();
        const sort = this.state.resultSort;

        let list = submittedOnly.filter((a) => {
          if (clsFilter !== "all" && a.classId !== clsFilter) return false;
          if (search && !String(a.studentName || "").toLowerCase().includes(search)) return false;
          return true;
        });

        list = list.slice().sort((a, b) => {
          if (sort === "highest") return Number(b.score) - Number(a.score) || a.studentName.localeCompare(b.studentName);
          if (sort === "lowest") return Number(a.score) - Number(b.score) || a.studentName.localeCompare(b.studentName);
          if (sort === "name") return a.studentName.localeCompare(b.studentName);
          return new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0);
        });
        return list;
      };

      const classOpts = classes
        .map((c) => `<option value="${esc(c.id)}" ${this.state.resultClassFilter === c.id ? "selected" : ""}>${esc(c.name)}</option>`)
        .join("");

      bodyEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">🏆 Rekapitulasi Hasil Nilai Siswa</h3>
            <button type="button" class="btn btn-success btn-sm" id="btnExportExcel">
              📥 Unduh Format Excel (.xlsx)
            </button>
          </div>

          <div class="toolbar">
            <div class="toolbar-group">
              <select id="resClassFilter" class="form-select" style="width: auto; min-width: 150px;">
                <option value="all" ${this.state.resultClassFilter === "all" ? "selected" : ""}>Semua Kelas</option>
                ${classOpts}
              </select>

              <select id="resSortSelect" class="form-select" style="width: auto; min-width: 185px;">
                <option value="highest" ${this.state.resultSort === "highest" ? "selected" : ""}>Urut: Nilai Tertinggi</option>
                <option value="lowest" ${this.state.resultSort === "lowest" ? "selected" : ""}>Urut: Nilai Terendah</option>
                <option value="name" ${this.state.resultSort === "name" ? "selected" : ""}>Urut: Nama A-Z</option>
                <option value="newest" ${this.state.resultSort === "newest" ? "selected" : ""}>Urut: Terbaru Selesai</option>
              </select>
            </div>

            <div class="toolbar-group" style="flex: 1; max-width: 300px;">
              <input type="text" id="resSearchInput" class="form-control" placeholder="Cari nama siswa..." value="${esc(this.state.resultSearch)}" />
            </div>
          </div>

          <div id="resultsSummaryBar" class="alert alert-info" style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;"></div>

          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="text-center">Nomor</th>
                  <th>Nama siswa</th>
                  <th class="text-center">Kelas</th>
                  <th class="text-center">Jumlah soal</th>
                  <th class="text-center">Jawaban benar</th>
                  <th class="text-center">Jawaban salah</th>
                  <th class="text-center">Nilai akhir</th>
                  <th>Keterangan</th>
                  <th class="text-center">Aksi</th>
                </tr>
              </thead>
              <tbody id="resultsTbody"></tbody>
            </table>
          </div>
        </div>
      `;

      const renderRows = () => {
        const rows = getFiltered();
        const tbody = document.getElementById("resultsTbody");
        const sumBar = document.getElementById("resultsSummaryBar");
        const avg =
          rows.length > 0
            ? (rows.reduce((s, r) => s + Number(r.score || 0), 0) / rows.length).toFixed(2)
            : "0";

        sumBar.innerHTML = `
          <span>Menampilkan <strong>${rows.length}</strong> hasil ujian siswa</span>
          <span>Rata-rata kelas terfilter: <strong>${avg}</strong></span>
        `;

        if (rows.length === 0) {
          tbody.innerHTML = `
            <tr>
              <td colspan="9" class="text-center" style="padding: 28px; color: var(--slate-500);">
                Belum ada siswa yang menyelesaikan ujian pada filter ini.
              </td>
            </tr>
          `;
          return;
        }

        tbody.innerHTML = rows
          .map((r, idx) => {
            const isTuntas = String(r.keterangan || "").startsWith("Tuntas");
            return `
              <tr>
                <td class="text-center">${idx + 1}</td>
                <td><strong>${esc(r.studentName)}</strong></td>
                <td class="text-center"><span class="badge badge-blue">${esc(r.className)}</span></td>
                <td class="text-center">${r.totalQuestions}</td>
                <td class="text-center" style="color: var(--emerald-700); font-weight: 700;">${r.correctCount}</td>
                <td class="text-center" style="color: var(--red-600); font-weight: 700;">${r.wrongCount}</td>
                <td class="text-center"><strong style="font-size: 1.05rem; color: var(--blue-800);">${r.score}</strong></td>
                <td>
                  <span class="badge ${isTuntas ? "badge-green" : "badge-amber"}">${esc(r.keterangan)}</span>
                </td>
                <td class="text-center" style="white-space: nowrap;">
                  <button type="button" class="btn btn-outline-primary btn-sm btn-inspect-att" data-id="${esc(r.id)}">Periksa</button>
                  <button type="button" class="btn btn-outline-danger btn-sm btn-reset-att" data-id="${esc(r.id)}" data-name="${esc(r.studentName)}">Ulangi</button>
                </td>
              </tr>
            `;
          })
          .join("");

        tbody.querySelectorAll(".btn-inspect-att").forEach((btn) => {
          btn.addEventListener("click", () => {
            const attId = btn.getAttribute("data-id");
            this.openAttemptDetailModal(attId, rootContainer);
          });
        });

        tbody.querySelectorAll(".btn-reset-att").forEach((btn) => {
          btn.addEventListener("click", () => {
            const attId = btn.getAttribute("data-id");
            const sname = btn.getAttribute("data-name");
            this.openResetAttemptConfirm(attId, sname, rootContainer);
          });
        });
      };

      renderRows();

      document.getElementById("resClassFilter").addEventListener("change", (e) => {
        this.state.resultClassFilter = e.target.value;
        renderRows();
      });
      document.getElementById("resSortSelect").addEventListener("change", (e) => {
        this.state.resultSort = e.target.value;
        renderRows();
      });
      document.getElementById("resSearchInput").addEventListener("input", (e) => {
        this.state.resultSearch = e.target.value;
        renderRows();
      });

      document.getElementById("btnExportExcel").addEventListener("click", () => {
        const rows = getFiltered();
        if (rows.length === 0) {
          global.App.toast("Tidak ada data hasil ujian untuk diunduh.", "error");
          return;
        }
        const avg = (rows.reduce((s, r) => s + Number(r.score || 0), 0) / rows.length).toFixed(2);
        const clsObj = classes.find((c) => c.id === this.state.resultClassFilter);
        const filterLabel = clsObj ? clsObj.name : "Semua Kelas";
        global.ETestXlsx.exportResultsToXlsx({
          rowsData: rows,
          schoolInfo: settings,
          filterLabel,
          averageScore: avg
        });
        global.App.toast("Berkas Excel (.xlsx) berhasil diunduh!", "success");
      });
    },

    openAttemptDetailModal(attemptId, rootContainer) {
      const { attempts, questions } = this.state.data;
      const att = attempts.find((a) => a.id === attemptId);
      if (!att) return;
      const qMap = {};
      questions.forEach((q) => { qMap[q.id] = q; });

      const buildModalBody = (currentAtt) => {
        const itemsHtml = (currentAtt.questionIds || [])
          .map((qid, idx) => {
            const q = qMap[qid];
            if (!q) return "";
            const ans = (currentAtt.answers || {})[qid] || "-";
            const isOk = Boolean((currentAtt.autoResults || {})[qid]);
            const hasManual = typeof (currentAtt.manualOverrides || {})[qid] === "boolean";
            return `
              <div style="border: 1px solid ${isOk ? "#a7f3d0" : "#fecaca"}; background: ${isOk ? "#f0fdf4" : "#fef2f2"}; border-radius: 10px; padding: 12px; margin-bottom: 10px;">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 6px;">
                  <strong>No. ${idx + 1} • ${typeLabel(q.type)}</strong>
                  <div style="display: flex; gap: 6px; align-items: center;">
                    ${hasManual ? `<span class="badge badge-blue">Koreksi Manual</span>` : ""}
                    <span class="badge ${isOk ? "badge-green" : "badge-red"}">${isOk ? "✓ Benar" : "✕ Salah"}</span>
                  </div>
                </div>
                <div style="font-size: 0.92rem; margin-bottom: 6px;">${esc(q.text)}</div>
                <div style="font-size: 0.86rem; color: var(--slate-700); margin-bottom: 8px;">
                  Jawaban Siswa: <strong>${esc(ans)}</strong> &nbsp;|&nbsp; Kunci: <strong>${esc(q.answerKey)}</strong>
                </div>
                <div style="display: flex; gap: 6px;">
                  <button type="button" class="btn btn-sm ${isOk ? "btn-success" : "btn-outline-primary"} btn-grade-manual" data-qid="${esc(qid)}" data-val="true">✓ Tandai Benar</button>
                  <button type="button" class="btn btn-sm ${!isOk ? "btn-danger" : "btn-outline-danger"} btn-grade-manual" data-qid="${esc(qid)}" data-val="false">✕ Tandai Salah</button>
                </div>
              </div>
            `;
          })
          .join("");

        return `
          <div class="alert alert-info" style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
            <div>
              <strong>${esc(currentAtt.studentName)}</strong> (${esc(currentAtt.className)})
            </div>
            <div>
              Benar: <strong>${currentAtt.correctCount}</strong> / ${currentAtt.totalQuestions} • Nilai: <strong style="font-size: 1.05rem;">${currentAtt.score}</strong>
            </div>
          </div>
          <p style="font-size: 0.84rem; color: var(--slate-600); margin-top: 0;">
            Gunakan tombol <strong>Tandai Benar / Tandai Salah</strong> bila diperlukan pemeriksaan manual (misalnya untuk soal isian singkat). Nilai akan dihitung ulang otomatis.
          </p>
          ${itemsHtml}
        `;
      };

      const show = (currentAtt) => {
        global.App.showModal({
          title: "Pemeriksaan Jawaban Siswa",
          bodyHtml: buildModalBody(currentAtt),
          footerHtml: `<button type="button" class="btn btn-primary" id="btnCloseInspect">Selesai &amp; Tutup</button>`,
          onMount: () => {
            document.getElementById("btnCloseInspect").addEventListener("click", () => {
              global.App.closeModal();
              this.renderDashboard(rootContainer);
            });
            document.querySelectorAll(".btn-grade-manual").forEach((btn) => {
              btn.addEventListener("click", async () => {
                const qid = btn.getAttribute("data-qid");
                const isCorrect = btn.getAttribute("data-val") === "true";
                try {
                  const res = await global.ETestDB.manualGradeAttempt({
                    attemptId: currentAtt.id,
                    questionId: qid,
                    isCorrect
                  });
                  const idx = this.state.data.attempts.findIndex((a) => a.id === currentAtt.id);
                  if (idx >= 0) this.state.data.attempts[idx] = res.attempt;
                  global.App.toast("Penilaian manual disimpan & nilai diperbarui!", "success");
                  show(res.attempt);
                } catch (err) {
                  global.App.toast(err.message, "error");
                }
              });
            });
          }
        });
      };

      show(att);
    },

    openResetAttemptConfirm(attemptId, studentName, rootContainer) {
      global.App.showModal({
        title: "Konfirmasi Ulangi Ujian",
        bodyHtml: `
          <p>Apakah Anda yakin ingin mengizinkan siswa <strong>${esc(studentName)}</strong> untuk mengulang ujian?</p>
          <p style="color: var(--red-600); font-size: 0.9rem; margin-bottom: 0;">
            Data jawaban dan nilai ujian sebelumnya milik siswa ini akan dihapus agar siswa dapat mengerjakan tes kembali.
          </p>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-primary" id="btnCancelResetAtt">Batal</button>
          <button type="button" class="btn btn-danger" id="btnConfirmResetAtt">Ya, Reset &amp; Ulangi Ujian</button>
        `,
        onMount: () => {
          document.getElementById("btnCancelResetAtt").addEventListener("click", () => global.App.closeModal());
          document.getElementById("btnConfirmResetAtt").addEventListener("click", async () => {
            try {
              await global.ETestDB.resetAttempt(attemptId);
              global.App.closeModal();
              global.App.toast(`Ujian ${studentName} berhasil direset.`, "success");
              await this.loadAndRenderDashboard(rootContainer);
            } catch (err) {
              global.App.toast(err.message, "error");
            }
          });
        }
      });
    },

    // ================= TAB 3: DATA KELAS & SISWA =================
    renderStudentsTab(bodyEl, rootContainer) {
      const { classes, students } = this.state.data;
      const classMap = {};
      classes.forEach((c) => { classMap[c.id] = c; });

      const classOpts = classes
        .map((c) => `<option value="${esc(c.id)}" ${this.state.studentClassFilter === c.id ? "selected" : ""}>${esc(c.name)}</option>`)
        .join("");

      bodyEl.innerHTML = `
        <div class="card" style="margin-bottom: 20px;">
          <div class="card-header">
            <h3 class="card-title">🏫 Kelola Data Kelas</h3>
            <button type="button" class="btn btn-primary btn-sm" id="btnAddClass">+ Tambah Kelas</button>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Kode Kelas</th>
                  <th>Nama Kelas</th>
                  <th class="text-center">Tingkat / Soal</th>
                  <th class="text-center">Jumlah Siswa</th>
                  <th class="text-center">Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${classes
                  .map((c) => {
                    const cnt = students.filter((s) => s.classId === c.id).length;
                    return `
                      <tr>
                        <td><strong>${esc(c.id)}</strong></td>
                        <td>${esc(c.name)}</td>
                        <td class="text-center"><span class="badge badge-blue">Kelas ${c.grade}</span></td>
                        <td class="text-center">${cnt} siswa</td>
                        <td class="text-center" style="white-space: nowrap;">
                          <button type="button" class="btn btn-outline-primary btn-sm btn-edit-cls" data-id="${esc(c.id)}">Edit</button>
                          <button type="button" class="btn btn-outline-danger btn-sm btn-del-cls" data-id="${esc(c.id)}">Hapus</button>
                        </td>
                      </tr>
                    `;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">🎒 Kelola Data Siswa</h3>
              <div style="font-size: 0.84rem; color: var(--slate-500);">Password login standar untuk semua siswa adalah <strong>123</strong>.</div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button type="button" class="btn btn-outline-primary btn-sm" id="btnBulkStudents">+ Tambah Banyak Siswa</button>
              <button type="button" class="btn btn-primary btn-sm" id="btnAddStudent">+ Tambah Siswa</button>
            </div>
          </div>

          <div class="toolbar">
            <div class="toolbar-group">
              <select id="stuFilterClass" class="form-select" style="width: auto; min-width: 160px;">
                <option value="all" ${this.state.studentClassFilter === "all" ? "selected" : ""}>Semua Kelas</option>
                ${classOpts}
              </select>
            </div>
            <div class="toolbar-group" style="flex: 1; max-width: 300px;">
              <input type="text" id="stuFilterSearch" class="form-control" placeholder="Cari nama siswa..." value="${esc(this.state.studentSearch)}" />
            </div>
          </div>

          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="text-center">No</th>
                  <th>Nama Lengkap Siswa</th>
                  <th class="text-center">Kelas</th>
                  <th class="text-center">Password</th>
                  <th class="text-center">Aksi</th>
                </tr>
              </thead>
              <tbody id="studentsTbody"></tbody>
            </table>
          </div>
        </div>
      `;

      const renderStudentRows = () => {
        const cf = this.state.studentClassFilter;
        const q = this.state.studentSearch.trim().toLowerCase();
        const filtered = students.filter((s) => {
          if (cf !== "all" && s.classId !== cf) return false;
          if (q && !s.fullName.toLowerCase().includes(q)) return false;
          return true;
        });

        const tbody = document.getElementById("studentsTbody");
        if (filtered.length === 0) {
          tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="padding: 24px; color: var(--slate-500);">Belum ada data siswa.</td></tr>`;
          return;
        }
        tbody.innerHTML = filtered
          .map((s, idx) => {
            const cls = classMap[s.classId];
            return `
              <tr>
                <td class="text-center">${idx + 1}</td>
                <td><strong>${esc(s.fullName)}</strong></td>
                <td class="text-center"><span class="badge badge-blue">${esc(cls ? cls.name : s.classId)}</span></td>
                <td class="text-center"><code>123</code></td>
                <td class="text-center" style="white-space: nowrap;">
                  <button type="button" class="btn btn-outline-primary btn-sm btn-edit-stu" data-id="${esc(s.id)}">Edit</button>
                  <button type="button" class="btn btn-outline-danger btn-sm btn-del-stu" data-id="${esc(s.id)}" data-name="${esc(s.fullName)}">Hapus</button>
                </td>
              </tr>
            `;
          })
          .join("");

        tbody.querySelectorAll(".btn-edit-stu").forEach((btn) => {
          btn.addEventListener("click", () => {
            const stu = students.find((x) => x.id === btn.getAttribute("data-id"));
            if (stu) this.openStudentModal(stu, rootContainer);
          });
        });
        tbody.querySelectorAll(".btn-del-stu").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const sid = btn.getAttribute("data-id");
            const sname = btn.getAttribute("data-name");
            if (!confirm(`Hapus siswa "${sname}" beserta riwayat ujiannya?`)) return;
            try {
              await global.ETestDB.deleteStudent(sid);
              global.App.toast("Siswa berhasil dihapus.", "success");
              await this.loadAndRenderDashboard(rootContainer);
            } catch (err) {
              global.App.toast(err.message, "error");
            }
          });
        });
      };

      renderStudentRows();

      document.getElementById("stuFilterClass").addEventListener("change", (e) => {
        this.state.studentClassFilter = e.target.value;
        renderStudentRows();
      });
      document.getElementById("stuFilterSearch").addEventListener("input", (e) => {
        this.state.studentSearch = e.target.value;
        renderStudentRows();
      });

      document.getElementById("btnAddClass").addEventListener("click", () => this.openClassModal(null, rootContainer));
      bodyEl.querySelectorAll(".btn-edit-cls").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cls = classes.find((x) => x.id === btn.getAttribute("data-id"));
          if (cls) this.openClassModal(cls, rootContainer);
        });
      });
      bodyEl.querySelectorAll(".btn-del-cls").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const cid = btn.getAttribute("data-id");
          if (!confirm(`Hapus kelas "${cid}"?`)) return;
          try {
            await global.ETestDB.deleteClass(cid);
            global.App.toast("Kelas berhasil dihapus.", "success");
            await this.loadAndRenderDashboard(rootContainer);
          } catch (err) {
            global.App.toast(err.message, "error");
          }
        });
      });

      document.getElementById("btnAddStudent").addEventListener("click", () => this.openStudentModal(null, rootContainer));
      document.getElementById("btnBulkStudents").addEventListener("click", () => this.openBulkStudentsModal(rootContainer));
    },

    openClassModal(cls, rootContainer) {
      const isEdit = Boolean(cls);
      global.App.showModal({
        title: isEdit ? "Edit Data Kelas" : "Tambah Kelas Baru",
        bodyHtml: `
          <form id="clsForm">
            <div class="form-group">
              <label class="form-label">Kode Kelas</label>
              <input type="text" id="clsIdInp" class="form-control" value="${esc(isEdit ? cls.id : "")}" ${isEdit ? "readonly" : ""} placeholder="Contoh: 2A" required />
            </div>
            <div class="form-group">
              <label class="form-label">Nama Kelas</label>
              <input type="text" id="clsNameInp" class="form-control" value="${esc(isEdit ? cls.name : "")}" placeholder="Contoh: Kelas 2A" required />
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label">Tingkat Kelas (Menentukan Soal Ujian)</label>
              <select id="clsGradeInp" class="form-select">
                ${[1, 2, 3, 4, 5, 6]
                  .map((g) => `<option value="${g}" ${isEdit && Number(cls.grade) === g ? "selected" : ""}>Kelas ${g}</option>`)
                  .join("")}
              </select>
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-primary" id="btnCancelCls">Batal</button>
          <button type="button" class="btn btn-primary" id="btnSaveCls">Simpan Kelas</button>
        `,
        onMount: () => {
          document.getElementById("btnCancelCls").addEventListener("click", () => global.App.closeModal());
          document.getElementById("btnSaveCls").addEventListener("click", async () => {
            try {
              await global.ETestDB.saveClass(
                {
                  id: document.getElementById("clsIdInp").value.trim(),
                  name: document.getElementById("clsNameInp").value.trim(),
                  grade: Number(document.getElementById("clsGradeInp").value)
                },
                isEdit
              );
              global.App.closeModal();
              global.App.toast("Data kelas berhasil disimpan.", "success");
              await this.loadAndRenderDashboard(rootContainer);
            } catch (err) {
              global.App.toast(err.message, "error");
            }
          });
        }
      });
    },

    openStudentModal(stu, rootContainer) {
      const isEdit = Boolean(stu);
      const classes = this.state.data.classes;
      const defaultCls = isEdit ? stu.classId : (this.state.studentClassFilter !== "all" ? this.state.studentClassFilter : (classes[0] ? classes[0].id : ""));

      global.App.showModal({
        title: isEdit ? "Edit Data Siswa" : "Tambah Siswa Baru",
        bodyHtml: `
          <form id="stuModalForm">
            <div class="form-group">
              <label class="form-label">Nama Lengkap Siswa</label>
              <input type="text" id="stuModalName" class="form-control" value="${esc(isEdit ? stu.fullName : "")}" placeholder="Contoh: Muhammad Ali" required />
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label">Kelas</label>
              <select id="stuModalClass" class="form-select">
                ${classes.map((c) => `<option value="${esc(c.id)}" ${defaultCls === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
              </select>
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-primary" id="btnCancelStu">Batal</button>
          <button type="button" class="btn btn-primary" id="btnSaveStu">Simpan Siswa</button>
        `,
        onMount: () => {
          document.getElementById("btnCancelStu").addEventListener("click", () => global.App.closeModal());
          document.getElementById("btnSaveStu").addEventListener("click", async () => {
            try {
              await global.ETestDB.saveStudent(
                {
                  id: isEdit ? stu.id : undefined,
                  fullName: document.getElementById("stuModalName").value.trim(),
                  classId: document.getElementById("stuModalClass").value
                },
                isEdit
              );
              global.App.closeModal();
              global.App.toast("Data siswa berhasil disimpan.", "success");
              await this.loadAndRenderDashboard(rootContainer);
            } catch (err) {
              global.App.toast(err.message, "error");
            }
          });
        }
      });
    },

    openBulkStudentsModal(rootContainer) {
      const classes = this.state.data.classes;
      const defaultCls = this.state.studentClassFilter !== "all" ? this.state.studentClassFilter : (classes[0] ? classes[0].id : "");

      global.App.showModal({
        title: "Tambah Banyak Siswa Sekaligus",
        bodyHtml: `
          <div class="form-group">
            <label class="form-label">Pilih Kelas Tujuan</label>
            <select id="bulkClsSelect" class="form-select">
              ${classes.map((c) => `<option value="${esc(c.id)}" ${defaultCls === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label">Daftar Nama Siswa (Satu Nama Per Baris)</label>
            <textarea id="bulkNamesArea" class="form-textarea" style="min-height: 160px;" placeholder="Ahmad Fauzan&#10;Aisyah Putri&#10;Zaidan Maulana"></textarea>
            <div class="form-hint">Anda bisa menyalin langsung daftar nama siswa dari Excel atau Word lalu tempel di sini.</div>
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-primary" id="btnCancelBulk">Batal</button>
          <button type="button" class="btn btn-primary" id="btnSaveBulk">Tambahkan Semua</button>
        `,
        onMount: () => {
          document.getElementById("btnCancelBulk").addEventListener("click", () => global.App.closeModal());
          document.getElementById("btnSaveBulk").addEventListener("click", async () => {
            const names = document
              .getElementById("bulkNamesArea")
              .value.split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean);
            if (names.length === 0) {
              global.App.toast("Masukkan minimal satu nama siswa.", "error");
              return;
            }
            try {
              const res = await global.ETestDB.bulkAddStudents({
                classId: document.getElementById("bulkClsSelect").value,
                names
              });
              global.App.closeModal();
              global.App.toast(`Berhasil menambahkan ${res.addedCount} siswa!`, "success");
              await this.loadAndRenderDashboard(rootContainer);
            } catch (err) {
              global.App.toast(err.message, "error");
            }
          });
        }
      });
    },

    // ================= TAB 4: BANK SOAL UJIAN =================
    renderQuestionsTab(bodyEl, rootContainer) {
      const { questions } = this.state.data;

      bodyEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">📝 Bank Soal Ujian PAI-BP SD</h3>
              <div style="font-size: 0.84rem; color: var(--slate-500);">Mendukung Pilihan Ganda (A-D), Isian Singkat, dan Benar / Salah untuk Kelas 1–6.</div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button type="button" class="btn btn-outline-primary btn-sm" id="btnImportWordPdf">📄 Impor Soal dari Word / PDF</button>
              <button type="button" class="btn btn-primary btn-sm" id="btnAddQuestion">+ Buat Soal Baru</button>
            </div>
          </div>

          <div class="toolbar">
            <div class="toolbar-group">
              <select id="qGradeFilter" class="form-select" style="width: auto; min-width: 145px;">
                <option value="all" ${this.state.questionGradeFilter === "all" ? "selected" : ""}>Semua Kelas (1–6)</option>
                ${[1, 2, 3, 4, 5, 6]
                  .map((g) => `<option value="${g}" ${this.state.questionGradeFilter === String(g) ? "selected" : ""}>Kelas ${g}</option>`)
                  .join("")}
              </select>

              <select id="qTypeFilter" class="form-select" style="width: auto; min-width: 165px;">
                <option value="all" ${this.state.questionTypeFilter === "all" ? "selected" : ""}>Semua Jenis Soal</option>
                <option value="pg" ${this.state.questionTypeFilter === "pg" ? "selected" : ""}>Pilihan Ganda</option>
                <option value="bs" ${this.state.questionTypeFilter === "bs" ? "selected" : ""}>Benar / Salah</option>
                <option value="isian" ${this.state.questionTypeFilter === "isian" ? "selected" : ""}>Isian Singkat</option>
              </select>
            </div>
            <div class="toolbar-group" style="flex: 1; max-width: 300px;">
              <input type="text" id="qSearchInput" class="form-control" placeholder="Cari teks soal..." value="${esc(this.state.questionSearch)}" />
            </div>
          </div>

          <div id="questionsCountInfo" class="alert alert-info"></div>

          <div id="questionsListWrap" style="display: grid; gap: 12px;"></div>
        </div>
      `;

      const renderList = () => {
        const gf = this.state.questionGradeFilter;
        const tf = this.state.questionTypeFilter;
        const s = this.state.questionSearch.trim().toLowerCase();

        const filtered = questions.filter((q) => {
          if (gf !== "all" && String(q.grade) !== gf) return false;
          if (tf !== "all" && q.type !== tf) return false;
          if (s && !q.text.toLowerCase().includes(s)) return false;
          return true;
        });

        document.getElementById("questionsCountInfo").innerHTML = `Menampilkan <strong>${filtered.length}</strong> soal dari total <strong>${questions.length}</strong> soal di bank soal.`;

        const wrap = document.getElementById("questionsListWrap");
        if (filtered.length === 0) {
          wrap.innerHTML = `<div style="text-align: center; padding: 28px; color: var(--slate-500);">Belum ada soal yang cocok dengan filter ini. Klik <strong>+ Buat Soal Baru</strong> untuk menambahkan.</div>`;
          return;
        }

        wrap.innerHTML = filtered
          .map((q, idx) => {
            let optSummary = "";
            if (q.type === "pg" && q.options) {
              optSummary = `
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 6px; margin-top: 8px; font-size: 0.88rem;">
                  ${["A", "B", "C", "D"]
                    .map((L) => {
                      const isKey = String(q.answerKey).toUpperCase() === L;
                      return `<div style="padding: 5px 9px; border-radius: 7px; border: 1px solid ${isKey ? "#86efac" : "var(--slate-200)"}; background: ${isKey ? "#f0fdf4" : "var(--slate-50)"};">
                        <strong>${L}.</strong> ${esc(q.options[L] || "")} ${isKey ? "✓" : ""}
                      </div>`;
                    })
                    .join("")}
                </div>
              `;
            } else {
              optSummary = `<div style="margin-top: 8px; font-size: 0.88rem;">Kunci Jawaban: <span class="badge badge-green">${esc(q.answerKey)}</span></div>`;
            }

            return `
              <div style="border: 1px solid var(--blue-100); border-radius: 12px; padding: 15px; background: var(--white);">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;">
                  <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                    <span class="badge badge-blue">Soal #${idx + 1}</span>
                    <span class="badge badge-slate">Kelas ${q.grade}</span>
                    <span class="badge badge-amber">${typeLabel(q.type)}</span>
                  </div>
                  <div style="display: flex; gap: 6px;">
                    <button type="button" class="btn btn-outline-primary btn-sm btn-edit-q" data-id="${esc(q.id)}">Edit</button>
                    <button type="button" class="btn btn-outline-danger btn-sm btn-del-q" data-id="${esc(q.id)}">Hapus</button>
                  </div>
                </div>
                <div style="font-weight: 600; color: var(--slate-900);">${esc(q.text)}</div>
                ${optSummary}
              </div>
            `;
          })
          .join("");

        wrap.querySelectorAll(".btn-edit-q").forEach((btn) => {
          btn.addEventListener("click", () => {
            const q = questions.find((x) => x.id === btn.getAttribute("data-id"));
            if (q) this.openQuestionModal(q, rootContainer);
          });
        });
        wrap.querySelectorAll(".btn-del-q").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const qid = btn.getAttribute("data-id");
            if (!confirm("Hapus soal ini dari bank soal?")) return;
            try {
              await global.ETestDB.deleteQuestion(qid);
              global.App.toast("Soal berhasil dihapus.", "success");
              await this.loadAndRenderDashboard(rootContainer);
            } catch (err) {
              global.App.toast(err.message, "error");
            }
          });
        });
      };

      renderList();

      document.getElementById("qGradeFilter").addEventListener("change", (e) => {
        this.state.questionGradeFilter = e.target.value;
        renderList();
      });
      document.getElementById("qTypeFilter").addEventListener("change", (e) => {
        this.state.questionTypeFilter = e.target.value;
        renderList();
      });
      document.getElementById("qSearchInput").addEventListener("input", (e) => {
        this.state.questionSearch = e.target.value;
        renderList();
      });
      document.getElementById("btnAddQuestion").addEventListener("click", () => this.openQuestionModal(null, rootContainer));
      document.getElementById("btnImportWordPdf").addEventListener("click", () => this.openImportQuestionsModal(rootContainer));
    },

    openImportQuestionsModal(rootContainer) {
      const defGrade = this.state.questionGradeFilter !== "all" ? Number(this.state.questionGradeFilter) : 1;
      let parsedQuestions = [];

      global.App.showModal({
        title: "📄 Impor Soal dari File Word / PDF",
        wide: true,
        bodyHtml: `
          <div class="alert alert-info" style="font-size: 0.88rem; margin-bottom: 14px;">
            <strong>Cara Mudah Impor Banyak Soal Sekaligus:</strong>
            <ol style="padding-left: 18px; margin: 6px 0 0;">
              <li>Pilih <strong>Kelas Tujuan</strong> (Kelas 1–6), lalu unggah file <strong>Word (.docx/.doc)</strong>, <strong>PDF (.pdf)</strong>, atau <strong>Teks (.txt)</strong>.</li>
              <li>Format yang dikenali otomatis: soal bernomor (<code>1. ...</code>), opsi <code>A. B. C. D.</code>, dan baris <code>Kunci: B</code> atau bagian <code>KUNCI JAWABAN</code> di akhir dokumen.</li>
              <li>Periksa hasil deteksi di pratinjau bawah, lalu klik <strong>Simpan Soal Terpilih</strong>.</li>
            </ol>
          </div>

          <div class="form-row" style="align-items: end; margin-bottom: 14px;">
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label">Kelas Tujuan Soal</label>
              <select id="impGradeSelect" class="form-select">
                ${[1, 2, 3, 4, 5, 6]
                  .map((g) => `<option value="${g}" ${defGrade === g ? "selected" : ""}>Kelas ${g}</option>`)
                  .join("")}
              </select>
            </div>
            <div class="form-group" style="margin-bottom: 0; text-align: right;">
              <button type="button" class="btn btn-outline-primary btn-sm" id="btnDownloadWordTemplate">
                ⬇ Unduh Contoh Template Word
              </button>
            </div>
          </div>

          <label class="dropzone-box" for="impFileInput" style="display: block; margin-bottom: 14px;">
            <input type="file" id="impFileInput" accept=".docx,.doc,.pdf,.txt" style="display: none;" />
            <div style="font-size: 1.05rem; font-weight: 800; color: var(--blue-800); margin-bottom: 4px;">
              📂 Klik untuk Memilih File Word (.docx / .doc) atau PDF (.pdf)
            </div>
            <div id="impFileStatus" style="font-size: 0.86rem; color: var(--slate-600);">
              Belum ada file dipilih. Anda juga dapat langsung menempel teks soal di kotak teks di bawah.
            </div>
          </label>

          <details id="impRawDetails" style="margin-bottom: 14px;">
            <summary style="cursor: pointer; font-weight: 700; color: var(--blue-700); font-size: 0.9rem;">
              ✏️ Lihat / Tempel / Edit Teks Soal Mentah (Opsional)
            </summary>
            <div style="margin-top: 8px;">
              <textarea id="impRawTextarea" class="form-textarea" style="min-height: 140px; font-size: 0.86rem;" placeholder="Tempel teks soal dari Word/PDF di sini jika ingin edit manual, lalu klik Deteksi Ulang Soal..."></textarea>
              <div style="margin-top: 8px; display: flex; justify-content: flex-end;">
                <button type="button" class="btn btn-outline-primary btn-sm" id="btnReparseRaw">↻ Deteksi Ulang Soal</button>
              </div>
            </div>
          </details>

          <div id="impPreviewWrap"></div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-primary" id="btnCancelImport">Batal</button>
          <button type="button" class="btn btn-success" id="btnCommitImport" disabled>✓ Simpan Soal Terpilih (0)</button>
        `,
        onMount: () => {
          const gradeSel = document.getElementById("impGradeSelect");
          const fileInp = document.getElementById("impFileInput");
          const fileStatus = document.getElementById("impFileStatus");
          const rawArea = document.getElementById("impRawTextarea");
          const rawDetails = document.getElementById("impRawDetails");
          const previewWrap = document.getElementById("impPreviewWrap");
          const commitBtn = document.getElementById("btnCommitImport");

          const updateCommitCount = () => {
            const selectedCount = parsedQuestions.filter((q) => q.selected).length;
            commitBtn.disabled = selectedCount === 0;
            commitBtn.textContent = `✓ Simpan Soal Terpilih (${selectedCount})`;
          };

          const renderPreview = () => {
            if (parsedQuestions.length === 0) {
              previewWrap.innerHTML = `<div class="alert alert-warning" style="margin-bottom: 0;">Belum ada soal terdeteksi. Unggah file Word/PDF atau tempel teks soal bernomor (<code>1. ...</code>).</div>`;
              updateCommitCount();
              return;
            }

            const missingKeyCount = parsedQuestions.filter((q) => q.selected && !String(q.answerKey || "").trim()).length;

            previewWrap.innerHTML = `
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px;">
                <strong style="color: var(--blue-800);">Pratinjau Soal Terdeteksi (${parsedQuestions.length} soal)</strong>
                ${
                  missingKeyCount > 0
                    ? `<span class="badge badge-amber">⚠ ${missingKeyCount} soal belum memiliki kunci jawaban (lengkapi di bawah)</span>`
                    : `<span class="badge badge-green">✓ Semua soal memiliki kunci jawaban</span>`
                }
              </div>
              <div style="display: grid; gap: 10px; max-height: 360px; overflow-y: auto; padding-right: 4px;">
                ${parsedQuestions
                  .map((q, idx) => {
                    let keyEditor = "";
                    if (q.type === "pg") {
                      keyEditor = `
                        <select class="form-select imp-key-sel" data-idx="${idx}" style="min-height: 34px; width: auto;">
                          <option value="">-- Pilih Kunci --</option>
                          ${["A", "B", "C", "D"].map((L) => `<option value="${L}" ${q.answerKey === L ? "selected" : ""}>Kunci: ${L}</option>`).join("")}
                        </select>
                      `;
                    } else if (q.type === "bs") {
                      keyEditor = `
                        <select class="form-select imp-key-sel" data-idx="${idx}" style="min-height: 34px; width: auto;">
                          <option value="">-- Pilih Kunci --</option>
                          <option value="Benar" ${q.answerKey === "Benar" ? "selected" : ""}>Benar</option>
                          <option value="Salah" ${q.answerKey === "Salah" ? "selected" : ""}>Salah</option>
                        </select>
                      `;
                    } else {
                      keyEditor = `<input type="text" class="form-control imp-key-inp" data-idx="${idx}" value="${esc(q.answerKey)}" placeholder="Isi kunci jawaban..." style="min-height: 34px; max-width: 260px;" />`;
                    }

                    const optsPreview =
                      q.type === "pg"
                        ? `<div style="font-size: 0.82rem; color: var(--slate-600); margin: 4px 0 6px;">
                            A. ${esc(q.options.A)} &nbsp;|&nbsp; B. ${esc(q.options.B)} &nbsp;|&nbsp; C. ${esc(q.options.C)} &nbsp;|&nbsp; D. ${esc(q.options.D)}
                           </div>`
                        : "";

                    return `
                      <div style="border: 1px solid ${q.selected ? "var(--blue-200)" : "var(--slate-200)"}; border-radius: 10px; padding: 10px 12px; background: ${q.selected ? "var(--white)" : "var(--slate-50)"}; opacity: ${q.selected ? "1" : "0.65"};">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 6px;">
                          <label style="display: flex; align-items: center; gap: 6px; font-weight: 700; cursor: pointer;">
                            <input type="checkbox" class="imp-chk" data-idx="${idx}" ${q.selected ? "checked" : ""} />
                            Soal #${idx + 1}
                          </label>
                          <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                            <select class="form-select imp-type-sel" data-idx="${idx}" style="min-height: 34px; width: auto; font-size: 0.84rem;">
                              <option value="pg" ${q.type === "pg" ? "selected" : ""}>Pilihan Ganda</option>
                              <option value="bs" ${q.type === "bs" ? "selected" : ""}>Benar / Salah</option>
                              <option value="isian" ${q.type === "isian" ? "selected" : ""}>Isian Singkat</option>
                            </select>
                            ${keyEditor}
                          </div>
                        </div>
                        <div style="font-size: 0.92rem; font-weight: 600;">${esc(q.text)}</div>
                        ${optsPreview}
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            `;

            previewWrap.querySelectorAll(".imp-chk").forEach((chk) => {
              chk.addEventListener("change", () => {
                parsedQuestions[Number(chk.getAttribute("data-idx"))].selected = chk.checked;
                renderPreview();
              });
            });
            previewWrap.querySelectorAll(".imp-type-sel").forEach((sel) => {
              sel.addEventListener("change", () => {
                const q = parsedQuestions[Number(sel.getAttribute("data-idx"))];
                q.type = sel.value;
                if (q.type === "bs") {
                  q.options = { B: "Benar", S: "Salah" };
                  if (q.answerKey !== "Benar" && q.answerKey !== "Salah") q.answerKey = "Benar";
                } else if (q.type === "pg") {
                  q.options = q.options && q.options.A !== undefined ? q.options : { A: "", B: "", C: "", D: "" };
                  if (!["A", "B", "C", "D"].includes(q.answerKey)) q.answerKey = "";
                } else {
                  q.options = {};
                }
                renderPreview();
              });
            });
            previewWrap.querySelectorAll(".imp-key-sel").forEach((sel) => {
              sel.addEventListener("change", () => {
                parsedQuestions[Number(sel.getAttribute("data-idx"))].answerKey = sel.value;
                updateCommitCount();
              });
            });
            previewWrap.querySelectorAll(".imp-key-inp").forEach((inp) => {
              inp.addEventListener("input", () => {
                parsedQuestions[Number(inp.getAttribute("data-idx"))].answerKey = inp.value;
              });
            });

            updateCommitCount();
          };

          const runParse = () => {
            const targetGrade = Number(gradeSel.value) || 1;
            parsedQuestions = global.ETestImporter.parseQuestionsFromText(rawArea.value, targetGrade);
            renderPreview();
          };

          gradeSel.addEventListener("change", () => {
            const g = Number(gradeSel.value) || 1;
            parsedQuestions.forEach((q) => { q.grade = g; });
          });

          document.getElementById("btnDownloadWordTemplate").addEventListener("click", () => {
            global.ETestImporter.downloadSampleWordTemplate();
            global.App.toast("Contoh template soal Word berhasil diunduh!", "success");
          });

          fileInp.addEventListener("change", async () => {
            const file = fileInp.files && fileInp.files[0];
            if (!file) return;
            fileStatus.textContent = `Membaca "${file.name}"...`;
            try {
              const text = await global.ETestImporter.extractDocumentText(file);
              rawArea.value = text;
              if (!text || text.trim().length === 0) {
                fileStatus.innerHTML = `<span style="color: var(--red-600);">Teks tidak terbaca dari "${esc(file.name)}" (kemungkinan PDF hasil scan gambar). Silakan tempel teks soal secara manual di bawah.</span>`;
                rawDetails.open = true;
              } else {
                runParse();
                fileStatus.innerHTML = `<span style="color: var(--emerald-700); font-weight: 700;">✓ File "${esc(file.name)}" berhasil dibaca (${parsedQuestions.length} soal terdeteksi).</span>`;
                if (parsedQuestions.length === 0) rawDetails.open = true;
              }
            } catch (err) {
              fileStatus.innerHTML = `<span style="color: var(--red-600);">Gagal membaca file: ${esc(err.message)}</span>`;
              rawDetails.open = true;
            }
          });

          document.getElementById("btnReparseRaw").addEventListener("click", () => {
            runParse();
            global.App.toast(`Terdeteksi ${parsedQuestions.length} soal dari teks.`, "info");
          });

          document.getElementById("btnCancelImport").addEventListener("click", () => global.App.closeModal());
          commitBtn.addEventListener("click", async () => {
            const toSave = parsedQuestions.filter((q) => q.selected);
            const noKey = toSave.filter((q) => !String(q.answerKey || "").trim());
            if (noKey.length > 0) {
              global.App.toast(`Masih ada ${noKey.length} soal yang belum memiliki kunci jawaban. Lengkapi terlebih dahulu.`, "error");
              return;
            }
            commitBtn.disabled = true;
            commitBtn.textContent = "Menyimpan...";
            try {
              const res = await global.ETestDB.bulkAddQuestions(toSave);
              global.App.closeModal();
              global.App.toast(`Berhasil mengimpor ${res.addedCount} soal ke Kelas ${gradeSel.value}!`, "success");
              this.state.questionGradeFilter = String(gradeSel.value);
              await this.loadAndRenderDashboard(rootContainer);
            } catch (err) {
              global.App.toast(err.message, "error");
              updateCommitCount();
            }
          });
        }
      });
    },

    openQuestionModal(question, rootContainer) {
      const isEdit = Boolean(question);
      const defGrade = isEdit ? String(question.grade) : (this.state.questionGradeFilter !== "all" ? this.state.questionGradeFilter : "1");
      const defType = isEdit ? question.type : "pg";
      const opts = (isEdit && question.options) || {};

      global.App.showModal({
        title: isEdit ? "Edit Soal Ujian" : "Buat Soal Ujian Baru",
        bodyHtml: `
          <form id="qModalForm">
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Kelompok Kelas</label>
                <select id="qmGrade" class="form-select">
                  ${[1, 2, 3, 4, 5, 6]
                    .map((g) => `<option value="${g}" ${Number(defGrade) === g ? "selected" : ""}>Kelas ${g}</option>`)
                    .join("")}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Jenis Soal</label>
                <select id="qmType" class="form-select">
                  <option value="pg" ${defType === "pg" ? "selected" : ""}>Pilihan Ganda (A, B, C, D)</option>
                  <option value="bs" ${defType === "bs" ? "selected" : ""}>Benar atau Salah</option>
                  <option value="isian" ${defType === "isian" ? "selected" : ""}>Isian Singkat</option>
                </select>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">Pertanyaan / Soal</label>
              <textarea id="qmText" class="form-textarea" placeholder="Tulis pertanyaan soal di sini..." required>${esc(isEdit ? question.text : "")}</textarea>
            </div>

            <div id="qmDynamicFields"></div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-primary" id="btnCancelQ">Batal</button>
          <button type="button" class="btn btn-primary" id="btnSaveQ">Simpan Soal</button>
        `,
        onMount: () => {
          const typeSel = document.getElementById("qmType");
          const dyn = document.getElementById("qmDynamicFields");

          const renderDynamic = () => {
            const t = typeSel.value;
            if (t === "pg") {
              const curKey = isEdit && question.type === "pg" ? question.answerKey : "A";
              dyn.innerHTML = `
                <div class="form-row">
                  <div class="form-group">
                    <label class="form-label">Opsi A</label>
                    <input type="text" id="qmOptA" class="form-control" value="${esc(opts.A || "")}" required />
                  </div>
                  <div class="form-group">
                    <label class="form-label">Opsi B</label>
                    <input type="text" id="qmOptB" class="form-control" value="${esc(opts.B || "")}" required />
                  </div>
                </div>
                <div class="form-row">
                  <div class="form-group">
                    <label class="form-label">Opsi C</label>
                    <input type="text" id="qmOptC" class="form-control" value="${esc(opts.C || "")}" required />
                  </div>
                  <div class="form-group">
                    <label class="form-label">Opsi D</label>
                    <input type="text" id="qmOptD" class="form-control" value="${esc(opts.D || "")}" required />
                  </div>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                  <label class="form-label">Kunci Jawaban Benar</label>
                  <select id="qmKeyPg" class="form-select">
                    ${["A", "B", "C", "D"].map((L) => `<option value="${L}" ${curKey === L ? "selected" : ""}>Opsi ${L}</option>`).join("")}
                  </select>
                </div>
              `;
            } else if (t === "bs") {
              const curKey = isEdit && question.type === "bs" ? question.answerKey : "Benar";
              dyn.innerHTML = `
                <div class="form-group" style="margin-bottom: 0;">
                  <label class="form-label">Kunci Jawaban Benar / Salah</label>
                  <select id="qmKeyBs" class="form-select">
                    <option value="Benar" ${curKey === "Benar" ? "selected" : ""}>Benar</option>
                    <option value="Salah" ${curKey === "Salah" ? "selected" : ""}>Salah</option>
                  </select>
                </div>
              `;
            } else {
              const curKey = isEdit && question.type === "isian" ? question.answerKey : "";
              dyn.innerHTML = `
                <div class="form-group" style="margin-bottom: 0;">
                  <label class="form-label">Kunci Jawaban Isian Singkat</label>
                  <input type="text" id="qmKeyIsian" class="form-control" value="${esc(curKey)}" placeholder="Contoh: Wudhu, Berwudhu" required />
                  <div class="form-hint">Jika ada beberapa variasi jawaban benar, pisahkan dengan tanda koma (contoh: <em>Muhammad, Nabi Muhammad</em>).</div>
                </div>
              `;
            }
          };

          renderDynamic();
          typeSel.addEventListener("change", renderDynamic);

          document.getElementById("btnCancelQ").addEventListener("click", () => global.App.closeModal());
          document.getElementById("btnSaveQ").addEventListener("click", async () => {
            const t = typeSel.value;
            const text = document.getElementById("qmText").value.trim();
            if (!text) {
              global.App.toast("Pertanyaan soal wajib diisi.", "error");
              return;
            }
            let options = {};
            let answerKey = "";
            if (t === "pg") {
              options = {
                A: document.getElementById("qmOptA").value.trim(),
                B: document.getElementById("qmOptB").value.trim(),
                C: document.getElementById("qmOptC").value.trim(),
                D: document.getElementById("qmOptD").value.trim()
              };
              if (!options.A || !options.B || !options.C || !options.D) {
                global.App.toast("Semua opsi A, B, C, dan D wajib diisi.", "error");
                return;
              }
              answerKey = document.getElementById("qmKeyPg").value;
            } else if (t === "bs") {
              options = { B: "Benar", S: "Salah" };
              answerKey = document.getElementById("qmKeyBs").value;
            } else {
              answerKey = document.getElementById("qmKeyIsian").value.trim();
              if (!answerKey) {
                global.App.toast("Kunci jawaban isian singkat wajib diisi.", "error");
                return;
              }
            }

            try {
              await global.ETestDB.saveQuestion(
                {
                  id: isEdit ? question.id : undefined,
                  grade: Number(document.getElementById("qmGrade").value),
                  type: t,
                  text,
                  options,
                  answerKey
                },
                isEdit
              );
              global.App.closeModal();
              global.App.toast("Soal berhasil disimpan!", "success");
              await this.loadAndRenderDashboard(rootContainer);
            } catch (err) {
              global.App.toast(err.message, "error");
            }
          });
        }
      });
    },

    // ================= TAB 5: PENGATURAN UJIAN & AKUN =================
    renderSettingsTab(bodyEl, rootContainer) {
      const { examConfigs, settings, questions } = this.state.data;
      const g = this.state.configGrade;
      const cfg = examConfigs[g] || {
        grade: Number(g),
        title: `Penilaian PAI & Budi Pekerti Kelas ${g}`,
        questionCount: 10,
        timerEnabled: true,
        timerMinutes: 30,
        displayMode: "single",
        shuffleQuestions: false,
        kkm: 70
      };
      const availBank = questions.filter((q) => String(q.grade) === g).length;

      bodyEl.innerHTML = `
        <div class="login-grid">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">⏱ Pengaturan Ujian Per Kelas</h3>
              <select id="cfgGradeSelect" class="form-select" style="width: auto;">
                ${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${g === String(n) ? "selected" : ""}>Kelas ${n}</option>`).join("")}
              </select>
            </div>

            <form id="examConfigForm">
              <div class="form-group">
                <label class="form-label">Judul Ujian Kelas ${g}</label>
                <input type="text" id="cfgTitle" class="form-control" value="${esc(cfg.title)}" required />
              </div>

              <div class="form-group">
                <label class="form-label">Jumlah Soal Ujian (Bebas Ditentukan Guru)</label>
                <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px;">
                  ${[10, 20, 25, 30, 40]
                    .map((n) => `<button type="button" class="btn btn-sm ${Number(cfg.questionCount) === n ? "btn-primary" : "btn-outline-primary"} btn-preset-qcount" data-n="${n}">${n} Soal</button>`)
                    .join("")}
                </div>
                <input type="number" id="cfgQCount" class="form-control" min="1" max="200" value="${Number(cfg.questionCount)}" required />
                <div class="form-hint">
                  Bank soal Kelas ${g} saat ini memiliki <strong>${availBank} soal</strong>.
                  ${availBank < Number(cfg.questionCount) ? `<span style="color: var(--amber-600); font-weight: 700;">Tambahkan ${Number(cfg.questionCount) - availBank} soal lagi agar memenuhi kuota.</span>` : ""}
                </div>
              </div>

              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">Penghitung Waktu (Timer)</label>
                  <select id="cfgTimerEnabled" class="form-select">
                    <option value="true" ${cfg.timerEnabled ? "selected" : ""}>Aktif (Gunakan Timer)</option>
                    <option value="false" ${!cfg.timerEnabled ? "selected" : ""}>Nonaktif (Tanpa Batas Waktu)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Durasi Waktu (Menit)</label>
                  <input type="number" id="cfgTimerMinutes" class="form-control" min="5" max="180" value="${Number(cfg.timerMinutes || 30)}" />
                </div>
              </div>

              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">Tampilan Soal Default</label>
                  <select id="cfgDisplayMode" class="form-select">
                    <option value="single" ${cfg.displayMode === "single" ? "selected" : ""}>Satu per Satu</option>
                    <option value="all" ${cfg.displayMode === "all" ? "selected" : ""}>Seluruhnya dalam Satu Halaman</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">KKM (Nilai Ketuntasan)</label>
                  <input type="number" id="cfgKkm" class="form-control" min="1" max="100" value="${Number(cfg.kkm || 70)}" />
                </div>
              </div>

              <div class="form-group">
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600;">
                  <input type="checkbox" id="cfgShuffle" ${cfg.shuffleQuestions ? "checked" : ""} />
                  Acak urutan soal untuk setiap siswa
                </label>
              </div>

              <button type="submit" class="btn btn-primary btn-block">Simpan Pengaturan Ujian Kelas ${g}</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">🏫 Identitas Sekolah &amp; Akun Admin</h3>
            </div>
            <form id="schoolSettingsForm">
              <div class="form-group">
                <label class="form-label">Nama Sekolah (SD)</label>
                <input type="text" id="setSchoolName" class="form-control" value="${esc(settings.schoolName)}" required />
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">Semester</label>
                  <input type="text" id="setSemester" class="form-control" value="${esc(settings.semester)}" />
                </div>
                <div class="form-group">
                  <label class="form-label">Tahun Ajaran</label>
                  <input type="text" id="setYear" class="form-control" value="${esc(settings.academicYear)}" />
                </div>
              </div>
              <div class="form-group">
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600;">
                  <input type="checkbox" id="setAllowReview" ${settings.allowReviewAfterSubmit ? "checked" : ""} />
                  Tampilkan pembahasan &amp; kunci jawaban ke siswa <strong>setelah</strong> ujian selesai
                </label>
              </div>
              <div class="form-group">
                <label class="form-label">Ganti Password Admin (Opsional)</label>
                <input type="password" id="setNewAdminPass" class="form-control" placeholder="Kosongkan jika tidak ingin mengganti" />
              </div>
              <button type="submit" class="btn btn-primary btn-block">Simpan Pengaturan Sekolah</button>
            </form>

            <hr style="border: none; border-top: 1px solid var(--slate-200); margin: 20px 0;" />

            <div>
              <div style="font-weight: 700; color: var(--slate-700); margin-bottom: 6px;">Reset Data Demo Awal</div>
              <p style="font-size: 0.85rem; color: var(--slate-500); margin-top: 0;">
                Mengembalikan seluruh kelas, siswa, soal, dan nilai ke data contoh awal bawaan aplikasi.
              </p>
              <button type="button" class="btn btn-outline-danger btn-sm" id="btnResetSeedAll">Reset Ke Data Awal</button>
            </div>
          </div>
        </div>
      `;

      document.getElementById("cfgGradeSelect").addEventListener("change", (e) => {
        this.state.configGrade = e.target.value;
        this.renderSettingsTab(bodyEl, rootContainer);
      });

      bodyEl.querySelectorAll(".btn-preset-qcount").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.getElementById("cfgQCount").value = btn.getAttribute("data-n");
          bodyEl.querySelectorAll(".btn-preset-qcount").forEach((b) => {
            b.className = "btn btn-sm " + (b === btn ? "btn-primary" : "btn-outline-primary") + " btn-preset-qcount";
          });
        });
      });

      document.getElementById("examConfigForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await global.ETestDB.saveExamConfig({
            grade: Number(g),
            title: document.getElementById("cfgTitle").value.trim(),
            questionCount: Number(document.getElementById("cfgQCount").value) || 10,
            timerEnabled: document.getElementById("cfgTimerEnabled").value === "true",
            timerMinutes: Number(document.getElementById("cfgTimerMinutes").value) || 30,
            displayMode: document.getElementById("cfgDisplayMode").value,
            shuffleQuestions: document.getElementById("cfgShuffle").checked,
            kkm: Number(document.getElementById("cfgKkm").value) || 70
          });
          global.App.toast(`Pengaturan ujian Kelas ${g} disimpan!`, "success");
          await this.loadAndRenderDashboard(rootContainer);
        } catch (err) {
          global.App.toast(err.message, "error");
        }
      });

      document.getElementById("schoolSettingsForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await global.ETestDB.saveSettings({
            schoolName: document.getElementById("setSchoolName").value.trim(),
            semester: document.getElementById("setSemester").value.trim(),
            academicYear: document.getElementById("setYear").value.trim(),
            allowReviewAfterSubmit: document.getElementById("setAllowReview").checked,
            newAdminPassword: document.getElementById("setNewAdminPass").value
          });
          global.App.toast("Pengaturan sekolah & akun berhasil disimpan!", "success");
          await this.loadAndRenderDashboard(rootContainer);
          global.App.refreshHeaderSchoolName();
        } catch (err) {
          global.App.toast(err.message, "error");
        }
      });

      document.getElementById("btnResetSeedAll").addEventListener("click", async () => {
        if (!confirm("Yakin ingin mereset seluruh database ke data awal? Semua nilai dan soal tambahan akan terhapus.")) return;
        try {
          await global.ETestDB.resetSeed();
          global.App.toast("Database dikembalikan ke data awal.", "success");
          await this.loadAndRenderDashboard(rootContainer);
        } catch (err) {
          global.App.toast(err.message, "error");
        }
      });
    }
  };

  global.AdminModule = AdminModule;
})(window);

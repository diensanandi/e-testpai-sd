// Main Application Controller for E-TEST PAI SD

(function (global) {
  const mainEl = document.getElementById("mainContent");
  const modalBackdrop = document.getElementById("modalBackdrop");
  const modalTitle = document.getElementById("modalTitle");
  const modalBody = document.getElementById("modalBody");
  const modalFooter = document.getElementById("modalFooter");
  const toastContainer = document.getElementById("toastContainer");

  const App = {
    bootstrapData: null,

    async init() {
      this.bindGlobalEvents();
      await this.loadBootstrap();
      this.updateDbBadge();
      this.renderStudentLogin();
    },

    bindGlobalEvents() {
      document.getElementById("brandLogoBtn").addEventListener("click", () => {
        global.StudentModule.clearTimer();
        this.renderStudentLogin();
      });

      document.getElementById("btnNavStudent").addEventListener("click", () => {
        global.StudentModule.clearTimer();
        this.renderStudentLogin();
      });

      document.getElementById("btnNavAdmin").addEventListener("click", () => {
        global.StudentModule.clearTimer();
        this.renderAdminLogin();
      });

      document.getElementById("btnNavGuide").addEventListener("click", () => {
        this.showGuideModal();
      });

      document.getElementById("modalCloseBtn").addEventListener("click", () => this.closeModal());
      modalBackdrop.addEventListener("click", (e) => {
        if (e.target === modalBackdrop) this.closeModal();
      });
    },

    async loadBootstrap() {
      this.bootstrapData = await global.ETestDB.bootstrap();
      this.refreshHeaderSchoolName();
    },

    async refreshHeaderSchoolName() {
      try {
        this.bootstrapData = await global.ETestDB.bootstrap();
        const el = document.getElementById("headerSchoolName");
        if (el && this.bootstrapData.schoolInfo) {
          el.textContent = `${this.bootstrapData.schoolInfo.schoolName} • Penilaian PAI-BP`;
        }
      } catch (_) {}
    },

    updateDbBadge() {
      const badge = document.getElementById("dbModeBadge");
      if (!badge) return;
      const mode = global.ETestDB.getMode();
      if (mode === "server") {
        badge.textContent = "Database Lokal Server Aktif (data/database.json)";
      } else {
        badge.textContent = "Database Browser Aktif (Offline IndexedDB)";
      }
    },

    async renderStudentLogin() {
      await this.loadBootstrap();
      this.setActiveNav("student");
      global.StudentModule.renderLogin(mainEl, this.bootstrapData);
    },

    renderAdminLogin() {
      this.setActiveNav("admin");
      global.AdminModule.renderLogin(mainEl);
    },

    setActiveNav(which) {
      const btnStu = document.getElementById("btnNavStudent");
      const btnAdm = document.getElementById("btnNavAdmin");
      if (which === "student") {
        btnStu.className = "btn btn-primary btn-sm";
        btnAdm.className = "btn btn-outline-primary btn-sm";
      } else {
        btnStu.className = "btn btn-outline-primary btn-sm";
        btnAdm.className = "btn btn-primary btn-sm";
      }
    },

    showModal({ title, bodyHtml, footerHtml, wide, onMount }) {
      const card = document.getElementById("modalCard");
      if (card) card.classList.toggle("modal-wide", Boolean(wide));
      modalTitle.textContent = title || "Informasi";
      modalBody.innerHTML = bodyHtml || "";
      modalFooter.innerHTML = footerHtml || "";
      modalBackdrop.classList.remove("hidden");
      if (typeof onMount === "function") onMount();
    },

    closeModal() {
      const card = document.getElementById("modalCard");
      if (card) card.classList.remove("modal-wide");
      modalBackdrop.classList.add("hidden");
      modalBody.innerHTML = "";
      modalFooter.innerHTML = "";
    },

    toast(message, type = "info") {
      const el = document.createElement("div");
      el.className = `toast toast-${type}`;
      el.textContent = message;
      toastContainer.appendChild(el);
      setTimeout(() => {
        el.remove();
      }, 3200);
    },

    showGuideModal() {
      this.showModal({
        title: "📘 Petunjuk Singkat Penggunaan E-TEST PAI SD",
        bodyHtml: `
          <div style="display: grid; gap: 14px;">
            <div class="alert alert-info" style="margin-bottom: 0;">
              <strong>A. Untuk Siswa SD</strong>
              <ol style="padding-left: 18px; margin: 6px 0 0;">
                <li>Pilih <strong>Kelas</strong> kamu terlebih dahulu (Kelas 1A, 1B, 2, 3, 4, 5, atau 6).</li>
                <li>Ketik atau klik <strong>Nama Lengkap</strong> kamu, lalu masukkan password <strong>123</strong> dan tekan <strong>MASUK</strong>.</li>
                <li>Periksa identitas dan jumlah soal, lalu tekan <strong>MULAI KERJAKAN UJIAN</strong>.</li>
                <li>Jawab soal satu per satu atau tampilkan semua soal. Jawaban otomatis tersimpan.</li>
                <li>Gunakan tombol <strong>SEBELUMNYA</strong> / <strong>SELANJUTNYA</strong> atau klik nomor soal di sebelah kanan.</li>
                <li>Setelah selesai, tekan <strong>SELESAI UJIAN</strong> dan konfirmasi. Nilai akan langsung tampil otomatis.</li>
              </ol>
            </div>

            <div class="alert alert-success" style="margin-bottom: 0;">
              <strong>B. Untuk Guru / Admin PAI</strong>
              <ol style="padding-left: 18px; margin: 6px 0 0;">
                <li>Klik tombol <strong>Login Guru / Admin</strong> di kanan atas (Default: username <code>admin</code>, password <code>admin123</code>).</li>
                <li>Kelola <strong>Kelas &amp; Siswa</strong> (tambah satu per satu atau tempel banyak nama sekaligus).</li>
                <li>Kelola <strong>Bank Soal Ujian</strong> (Pilihan Ganda A–D, Isian Singkat, Benar/Salah) untuk Kelas 1 sampai 6.</li>
                <li>Atur <strong>Jumlah Soal</strong> (misal 10, 20, 25, 30, 40) dan <strong>Waktu Ujian</strong> di tab <em>Pengaturan Ujian</em>.</li>
                <li>Pantau nilai siswa, lakukan koreksi manual jika perlu, reset ujian siswa untuk mengulang, dan unduh laporan ke <strong>Excel (.xlsx)</strong> di tab <em>Rekapitulasi Nilai</em>.</li>
              </ol>
            </div>
          </div>
        `,
        footerHtml: `<button type="button" class="btn btn-primary" id="btnCloseGuide">Mengerti, Tutup</button>`,
        onMount: () => {
          document.getElementById("btnCloseGuide").addEventListener("click", () => this.closeModal());
        }
      });
    }
  };

  global.App = App;
  document.addEventListener("DOMContentLoaded", () => App.init());
})(window);

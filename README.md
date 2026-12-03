# E-TEST PAI SD
**Aplikasi Tes Penilaian Mata Pelajaran Pendidikan Agama Islam dan Budi Pekerti (PAI-BP) Jenjang Sekolah Dasar (SD)**

---

## Cara Menjalankan Aplikasi

1. Buka folder `C:\Users\asus0\.gemini\antigravity\scratch\e-test-pai-sd`.
2. Klik dua kali berkas **`Jalankan-ETEST-PAI-SD.bat`**.
3. Server lokal akan aktif dan peramban (browser) akan terbuka otomatis di `http://localhost:3080/`.
   - Semua data siswa, kelas, soal, jawaban, dan hasil ujian tersimpan permanen di berkas `data/database.json`.
   - *(Opsional)* Jika berkas `index.html` dibuka langsung tanpa server, aplikasi tetap berfungsi penuh menggunakan database browser (**IndexedDB**).

---

## Akun Default

- **Siswa**: Pilih kelas, masukkan/klik nama lengkap siswa, password semua siswa: **`123`**
- **Guru / Admin**: Klik **Login Guru / Admin**, username: **`admin`**, password: **`admin123`** *(dapat diganti di menu Pengaturan Ujian)*

---

## Fitur Utama

1. **Login Siswa & Keamanan Kelas**: Siswa hanya dapat mengerjakan ujian sesuai kelasnya (`1A`, `1B`, `2`, `3`, `4`, `5`, `6`).
2. **Manajemen Kelas & Siswa**: Tambah, edit, hapus kelas dan siswa (mendukung tambah banyak siswa sekaligus).
3. **Bank Soal PAI-BP Lengkap (Kelas 1–6)**:
   - Pilihan Ganda (A, B, C, D)
   - Isian Singkat (penilaian otomatis + opsi pemeriksaan manual guru)
   - Benar atau Salah
4. **Halaman Pengerjaan Tes Ramah SD**:
   - Mode tampilan **Satu per Satu** atau **Semua Soal dalam Satu Halaman**
   - Peta nomor soal yang sudah dijawab & belum dijawab
   - Penghitung waktu (opsional sesuai pengaturan guru)
   - **Auto-save** jawaban otomatis dan konfirmasi sebelum mengumpulkan ujian
   - Kunci jawaban tidak ditampilkan sebelum ujian selesai, dan jawaban terkunci setelah dikumpulkan
5. **Perhitungan Nilai Otomatis**:
   $$\text{Nilai} = \frac{\text{Jumlah Jawaban Benar}}{\text{Jumlah Seluruh Soal}} \times 100$$
6. **Rekapitulasi & Ekspor Excel (`.xlsx`)**: Filter per kelas, cari nama, urutkan nilai tertinggi/terendah, rata-rata kelas, pemeriksaan manual, ulangi ujian siswa, dan unduh laporan Excel `.xlsx`.

@echo off
title E-TEST PAI SD - Server Aplikasi Penilaian PAI-BP
echo ==========================================================
echo   E-TEST PAI SD
echo   Aplikasi Penilaian Pendidikan Agama Islam ^& Budi Pekerti
echo   Jenjang Sekolah Dasar (SD)
echo ==========================================================
echo.
echo Menjalankan server lokal dan database...
echo Jangan tutup jendela ini selama aplikasi digunakan.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause

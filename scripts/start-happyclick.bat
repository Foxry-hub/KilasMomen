@echo off
title Happy Click - Launcher Acara
cd /d "%~dp0.."

echo ========================================================
echo    MEMULAI SISTEM HAPPY CLICK PHOTOBOOTH (MODE ACARA)
echo ========================================================
echo.

:: 1. Jalankan Server Next.js Production di jendela terpisah
echo [1/4] Menyalakan Server Happy Click (Port 3000)...
start "Happy Click - Server (Port 3000)" cmd /k "npm run start"

:: Tunggu 4 detik agar server siap menerima koneksi
timeout /t 4 /nobreak >nul

:: 2. Jalankan Cloudflare Tunnel (Untuk QR Code Unduh Foto Pengunjung)
echo [2/4] Menyalakan Cloudflare Tunnel (QR Code User)...
start "Happy Click - Cloudflare Tunnel" cmd /k "cloudflared tunnel --url http://localhost:3000"

:: 3. Jalankan ngrok (Untuk Koneksi Real-Time ke Laptop Kiosk)
echo [3/4] Menyalakan ngrok (Koneksi Laptop Kiosk)...
start "Happy Click - ngrok Tunnel" cmd /k "ngrok http 3000"

:: Tunggu 3 detik lalu buka Operator Panel di browser
timeout /t 3 /nobreak >nul
echo [4/4] Membuka Panel Operator...
start "" "http://localhost:3000/operator"

echo.
echo ========================================================
echo  SEMUA LAYANAN BERJALAN!
echo  - Salin link https://...trycloudflare.com ke menu Pengaturan
echo  - Salin link https://...ngrok-free.dev ke Laptop Kiosk
echo  - JANGAN tutup 3 jendela hitam yang terbuka selama acara!
echo ========================================================
pause
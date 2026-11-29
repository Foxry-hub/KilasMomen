@echo off
title Happy Click - Matikan Semua Layanan
echo Menghentikan Server, Cloudflare Tunnel, dan ngrok...
taskkill /FI "WINDOWTITLE eq Happy Click - Server*" /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Happy Click - Cloudflare*" /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Happy Click - ngrok*" /F >nul 2>&1
taskkill /IM cloudflared.exe /F >nul 2>&1
taskkill /IM ngrok.exe /F >nul 2>&1
echo Semua layanan Happy Click berhasil dimatikan.
pause
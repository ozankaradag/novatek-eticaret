@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ========================================================
echo   NOVATEK Teknoloji E-Ticaret Platformu Baslatiliyor
echo ========================================================
echo.
echo   Adres         : http://127.0.0.1:5000
echo   Demo Musteri  : musteri@novatek.com / Musteri123!
echo   Demo Admin    : admin@novatek.com   / Admin123!
echo.
echo   Durdurmak icin bu pencerede Ctrl+C tuslarina basin.
echo ========================================================
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:5000"
python app.py

if errorlevel 1 (
    echo.
    echo [HATA] Sunucu baslatilirken bir sorun olustu.
    echo Python 3 ve Flask/Werkzeug bagimliliklarinin kurulu oldugundan emin olun:
    echo   pip install -r requirements.txt
    pause
)

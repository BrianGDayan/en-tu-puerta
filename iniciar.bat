@echo off
rem Doble clic para abrir En Tu Puerta en Windows (necesita Node.js 22 o mas nuevo).
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto sinnode
start "" /min cmd /c "timeout /t 4 /nobreak >nul & start http://localhost:3000"
node --disable-warning=ExperimentalWarning server.js
pause
exit /b 0
:sinnode
echo No encontramos Node.js. Instalalo desde https://nodejs.org (version LTS) y volve a abrir este archivo.
pause
exit /b 1

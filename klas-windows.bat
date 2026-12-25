@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Потрібен Node.js. Завантаж його з https://nodejs.org ^(версія LTS^), встанови й запусти цей файл ще раз.
  echo.
  pause
  exit /b
)
start "" http://localhost:8080
node server/server.mjs
pause

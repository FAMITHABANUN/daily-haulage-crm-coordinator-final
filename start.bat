@echo off
cd /d "%~dp0"
if not exist node_modules (echo Installing... & call npm install)
echo Open http://localhost:3000 in your browser
node server.js
pause

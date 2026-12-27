@echo off
cd /d "%~dp0server"
if not exist node_modules (
  echo Installing server dependencies...
  npm install
)
echo Starting PulseChat server...
npm start
pause

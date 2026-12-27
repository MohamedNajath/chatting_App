@echo off
cd /d "%~dp0mobile"
if not exist node_modules (
  echo Installing mobile dependencies...
  npm install
)
echo Starting Expo dev server...
npx expo start
pause

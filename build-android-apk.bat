@echo off
cd /d "%~dp0mobile"
echo ============================================
echo   PulseChat Android APK Builder (EAS Cloud)
echo ============================================
echo.
if not exist node_modules (
  echo Installing mobile dependencies...
  call npm install
)
echo Make sure you ran "eas login" once before building.
echo Starting cloud Android APK build (preview profile)...
call eas build -p android --profile preview
pause

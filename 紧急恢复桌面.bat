@echo off
setlocal
cd /d "%~dp0"

if exist "desktop-bridge\bin\Release\net6.0-windows\DesktopBridge.exe" (
  "desktop-bridge\bin\Release\net6.0-windows\DesktopBridge.exe" --force-restore
  echo Desktop icons and taskbar restored.
) else (
  echo DesktopBridge.exe not found.
)
timeout /t 2 >nul
endlocal

@echo off
setlocal
cd /d "%~dp0"

if not exist "desktop-bridge\bin\Release\net6.0-windows\DesktopBridge.exe" (
  echo Building DesktopBridge...
  dotnet build desktop-bridge\DesktopBridge.csproj -c Release
  if errorlevel 1 (
    echo Build failed. Please ensure .NET 6 SDK is installed.
    pause
    exit /b 1
  )
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo Installing Electron...
  set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
  call npm install
  if not exist "node_modules\electron\dist\electron.exe" (
    node node_modules\electron\install.js
  )
  if errorlevel 1 (
    echo Electron install failed.
    pause
    exit /b 1
  )
)

start "" /D "%~dp0" "%~dp0node_modules\electron\dist\electron.exe" . %*
endlocal

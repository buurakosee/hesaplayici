@echo off
setlocal enabledelayedexpansion
echo === AI Pulse Installer ===
where node >nul 2>nul
if errorlevel 1 (
  echo Error: Node.js 20+ is required.
  pause
  exit /b 1
)

set "LANG_CHOICE=en"
set /p "CHOICE=Language / Dil [1=English, 2=Turkce] (default 1): "
if "%CHOICE%"=="2" set "LANG_CHOICE=tr"

set "TARGET=%USERPROFILE%\.gemini\config\plugins\ai-pulse"
if not exist "%TARGET%" mkdir "%TARGET%"

xcopy /E /I /Y "%~dp0bin" "%TARGET%\bin" >nul
xcopy /E /I /Y "%~dp0src" "%TARGET%\src" >nul
xcopy /E /I /Y "%~dp0scripts" "%TARGET%\scripts" >nul
copy /Y "%~dp0plugin.json" "%TARGET%\" >nul
copy /Y "%~dp0mcp_config.json" "%TARGET%\" >nul
copy /Y "%~dp0package.json" "%TARGET%\" >nul

pushd "%TARGET%"
call npm install --no-audit --no-fund
call npm run build
popd

echo Installed to %TARGET% (lang=%LANG_CHOICE%). Restart Antigravity to load AI Pulse.
pause

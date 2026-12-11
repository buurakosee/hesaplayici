@echo off
set "TARGET=%USERPROFILE%\.gemini\config\plugins\ai-pulse"
if exist "%TARGET%" (
  rmdir /S /Q "%TARGET%"
  echo AI Pulse removed from %TARGET%.
) else (
  echo AI Pulse is not installed.
)
pause

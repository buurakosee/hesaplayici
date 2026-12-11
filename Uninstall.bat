@echo off
set "TARGET=%USERPROFILE%\.gemini\config\plugins\hesaplayici"
if exist "%TARGET%" (
  rmdir /S /Q "%TARGET%"
  echo Hesaplayici kaldirildi: %TARGET%
) else (
  echo Hesaplayici kurulu degil.
)
pause

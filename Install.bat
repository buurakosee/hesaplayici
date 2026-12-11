@echo off
setlocal enabledelayedexpansion
echo.
echo ============================================================
echo   Hesaplayici - Antigravity Coklu AI Kota Takibi
echo   Burak Kose tarafindan hazirlanmistir. (https://koseburak.com)
echo ============================================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo Hata: Node.js 20+ gereklidir.
  pause
  exit /b 1
)

set /p "CONFIRM=Kuruluma devam edilsin mi? [E/h]: "
if /i "%CONFIRM%"=="h" exit /b 0
if /i "%CONFIRM%"=="n" exit /b 0

set "LANG_CHOICE=tr"
set /p "CHOICE=Dil secin / Select language [1=Turkce, 2=English] (varsayilan 1): "
if "%CHOICE%"=="2" set "LANG_CHOICE=en"

set "TARGET=%USERPROFILE%\.gemini\config\plugins\hesaplayici"
if not exist "%TARGET%" mkdir "%TARGET%"

xcopy /E /I /Y "%~dp0assets" "%TARGET%\assets" >nul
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

echo.
echo Kurulum tamamlandi! (%TARGET%, dil=%LANG_CHOICE%)
echo Sol menude 'Hesaplayici' eklentisini gormek icin Antigravity'yi yeniden baslatin.
pause

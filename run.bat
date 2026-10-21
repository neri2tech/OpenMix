@echo off
setlocal
title OpenMix Broadcast Switcher
cd /d "%~dp0"

if "%OPENMIX_BUILD_DIR%"=="" (
  set "OPENMIX_BUILD_DIR=%USERPROFILE%\openmix-build"
)
set "BUILD_DIR=%OPENMIX_BUILD_DIR%"
set "ENTRY=%BUILD_DIR%\main\index.js"
set "OLD_COUNT=0"

echo ========================================================
echo   OpenMix Broadcast Production Switcher
echo   Rebuilding from source, then launching the fresh build
echo ========================================================
echo.

if not exist "node_modules\.bin\electron.cmd" (
  echo [ERROR] node_modules is missing. Run "npm install" in this folder once, then retry.
  echo.
  pause
  exit /b 1
)

rem ---------------------------------------------------------------- rebuild
rem Every launch rebuilds main, preload and renderer from src\. Launching an
rem already-built bundle is exactly how this window ended up showing an older
rem version than the code on disk, so the rebuild is not optional.
echo [1/4] Building main process (esbuild) ...
call npm run build:main
if errorlevel 1 goto build_failed

echo [2/4] Building preload bridge (esbuild) ...
call npm run build:preload
if errorlevel 1 goto build_failed

echo [3/4] Building renderer (vite) ...
call npm run build:renderer
if errorlevel 1 goto build_failed

echo [4/4] Writing the build stamp ...
call node tools\write-build-stamp.mjs "%BUILD_DIR%"
if errorlevel 1 goto build_failed

if not exist "%ENTRY%" goto build_failed

echo.
echo [OK] Latest code built and stamped. The app shows that stamp in its title
echo      bar and at the right of the bottom status strip, so a window from an
echo      earlier launch can never be mistaken for this one.
echo.

rem ---------------------------------------------------- stale instance check
rem A window that is already open keeps running the code it was started with.
rem Offer to close it - a second window running old code next to the new one is
rem exactly the "I still see the old version" report. The default is No,
rem because closing also stops any recording or stream running in that window.
for /f %%c in ('powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\openmix-instances.ps1"') do set "OLD_COUNT=%%c"

if "%OLD_COUNT%"=="0" goto launch

echo [NOTE] %OLD_COUNT% OpenMix window^(s^) from an earlier launch are still running.
echo        They keep the old code; only the new window has this build.
choice /C YN /N /T 20 /D N /M "Close the old OpenMix window(s) first? (Y/N) "
if errorlevel 2 goto launch_alongside

echo Closing the old instance^(s^) ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\openmix-instances.ps1" -Close >nul
echo Old instance closed.
echo.
goto launch

:launch_alongside
echo        Left open. The new window opens next to it - compare the build
echo        stamps in the title bars to see which one is the new one.
echo.

:launch
if "%OPENMIX_NO_LAUNCH%"=="1" (
  echo.
  echo [SKIP] OPENMIX_NO_LAUNCH=1 - the build is ready; not launching the app.
  exit /b 0
)

echo Launching %ENTRY%
call node_modules\.bin\electron.cmd "%ENTRY%"
pause
exit /b 0

:build_failed
echo.
echo [ERROR] Build FAILED - the previous build was deliberately NOT launched.
echo         Nothing was started, so you never end up looking at an outdated
echo         window. Fix the errors printed above, then run run.bat again.
echo.
pause
exit /b 1

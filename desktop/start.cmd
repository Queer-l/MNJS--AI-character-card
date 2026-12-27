@echo off
setlocal
pushd "%~dp0" || exit /b 1

rem Electron-based terminals may export this; it would make Electron run as plain Node.
set "ELECTRON_RUN_AS_NODE="

set "program="
set "project="
set "result=1"
if exist "MNJS.exe" (
  set "program=%CD%\MNJS.exe"
) else if exist "node_modules\electron\dist\electron.exe" (
  set "program=%CD%\node_modules\electron\dist\electron.exe"
  set "project=."
)
if not defined program (
  echo MNJS.exe or the local Electron runtime is missing. Extract the whole package, or run npm ci in desktop first.
  goto failed
)

"%program%" %project%
set "result=%errorlevel%"
if "%result%"=="0" goto finish
if "%result%"=="-2147483645" goto restricted
if "%result%"=="2147483651" goto restricted
echo MNJS failed to start. Exit code: %result%.
goto failed

:restricted
echo MNJS could not start in this environment ^(0x80000003^).
echo Electron needs a normal Windows desktop session. Restricted terminals, automation sandboxes,
echo and low-integrity shells can block its process communication and cache files.
echo Open this file from File Explorer, or run npm start in a normal terminal from the desktop folder.
echo Your saved workspace was not changed.

:failed
pause

:finish
popd
exit /b %result%

@echo off
setlocal
cd /d "%~dp0.."
if errorlevel 1 goto fail
if defined AUTOVISA_PUBLIC_ORIGIN goto hosted
if defined AUTOVISA_DATABASE_URL goto hosted
if not defined AUTOVISA_INPUT_PYTHON set "AUTOVISA_INPUT_PYTHON=python"
"%AUTOVISA_INPUT_PYTHON%" -I -B -c "import sqlite3,sys;sys.exit(0 if sys.version_info >= (3,10) and sqlite3.sqlite_version_info >= (3,37) else 1)"
if errorlevel 1 goto missing
echo Open the local address printed below after startup. Keep this window open.
echo Press Ctrl+C to stop AutoVISA.
node tools/serve-prototype.cjs --port 8769 --input-admin-port 8770
if errorlevel 1 goto fail
exit /b 0
:hosted
echo The local launcher cannot use a hosted workspace configuration.
goto fail
:missing
echo Check Python 3.10+ with SQLite 3.37+ or set AUTOVISA_INPUT_PYTHON.
:fail
echo Startup failed. Check Node 22.13+ and the local ports. Do not start both shortcuts at once.
pause
exit /b 1

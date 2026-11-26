@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [voluma] Node.js ^>= 24 is required but was not found on PATH.
  echo [voluma] Install Node.js LTS from https://nodejs.org/ and run run.bat again.
  pause
  exit /b 1
)

node -e "const major = Number(process.versions.node.split('.')[0]); process.exit(major >= 24 ? 0 : 1)"
if errorlevel 1 (
  for /f "delims=" %%v in ('node -v') do echo [voluma] Found Node %%v, but Node.js ^>= 24 is required.
  echo [voluma] Update Node.js from https://nodejs.org/ and run run.bat again.
  pause
  exit /b 1
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [voluma] pnpm not found; trying corepack enable...
  call corepack enable >nul 2>nul
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [voluma] Installing pnpm via npm...
  call npm install -g pnpm@10.34.3
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [voluma] Could not locate or install pnpm. Install it with: npm install -g pnpm@10.34.3
  pause
  exit /b 1
)

if not exist "node_modules\.pnpm" (
  echo [voluma] Installing workspace dependencies ^(first run^)...
  call pnpm install
  if errorlevel 1 (
    echo [voluma] pnpm install failed.
    pause
    exit /b 1
  )
) else if not exist "apps\api\node_modules" (
  echo [voluma] Completing workspace dependencies...
  call pnpm install
  if errorlevel 1 (
    echo [voluma] pnpm install failed.
    pause
    exit /b 1
  )
)

node tools\local-run.mjs %*
set "EXIT_CODE=%ERRORLEVEL%"
if /I "%~1"=="--smoke-test" exit /b %EXIT_CODE%
if not "%EXIT_CODE%"=="0" (
  echo.
  echo [voluma] Launcher exited with code %EXIT_CODE%.
  pause
)
exit /b %EXIT_CODE%

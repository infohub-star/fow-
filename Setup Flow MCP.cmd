@echo off
rem One-click setup for flow-mcp on Windows 10/11. Double-click it.
rem It installs flow-mcp into %USERPROFILE%\flow-mcp, connects it to Claude Code and the Claude app, opens the
rem Flow sign-in window, and can then start Claude Code on the "Think with Claude" storyboard images
rem (stills only, 0 credits). It never asks for or types your Google password.
setlocal EnableExtensions EnableDelayedExpansion
set "REPO=https://github.com/infohub-star/fow-"
set "DIR=%USERPROFILE%\flow-mcp"
set "CH1=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "CH2=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
set "CH3=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"

echo.
echo === Checking what's installed
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is missing. Install it with:  winget install OpenJS.NodeJS.LTS
  echo then close this window and run this file again.
  goto :fail
)
for /f %%v in ('node -p "process.versions.node.split('.')[0]"') do set "NODEMAJOR=%%v"
if !NODEMAJOR! LSS 22 (
  echo Node.js !NODEMAJOR! is too old: flow-mcp needs 22 or newer. Run:  winget install OpenJS.NodeJS.LTS
  goto :fail
)
where git >nul 2>&1
if errorlevel 1 (
  echo git is missing. Install it with:  winget install Git.Git
  echo then close this window and run this file again.
  goto :fail
)
set "CHROME="
if exist "!CH1!" set "CHROME=1"
if exist "!CH2!" set "CHROME=1"
if exist "!CH3!" set "CHROME=1"
if not defined CHROME (
  echo Google Chrome is missing. Install it with:  winget install Google.Chrome
  goto :fail
)
where ffmpeg >nul 2>&1
if errorlevel 1 echo   FFmpeg not found: joining clips and narration need it later ^(winget install Gyan.FFmpeg^).
echo   Node, git, Chrome: OK

echo.
echo === Getting flow-mcp into %DIR%
if exist "%DIR%\.git" (
  set "CURRENT="
  for /f "delims=" %%u in ('git -C "%DIR%" remote get-url origin 2^>nul') do set "CURRENT=%%u"
  if /i "!CURRENT!"=="%REPO%" (
    git -C "%DIR%" pull --ff-only
    if errorlevel 1 ( echo Could not update %DIR% ^(local changes there?^). & goto :fail )
  ) else if /i "!CURRENT!"=="%REPO%.git" (
    git -C "%DIR%" pull --ff-only
    if errorlevel 1 ( echo Could not update %DIR% ^(local changes there?^). & goto :fail )
  ) else (
    call :moveold
    if errorlevel 1 goto :fail
    git clone "%REPO%" "%DIR%"
    if errorlevel 1 ( echo Could not download flow-mcp. & goto :fail )
  )
) else (
  if exist "%DIR%" (
    call :moveold
    if errorlevel 1 goto :fail
  )
  git clone "%REPO%" "%DIR%"
  if errorlevel 1 ( echo Could not download flow-mcp. & goto :fail )
)
cd /d "%DIR%" || goto :fail

echo.
echo === Installing and building ^(a minute or two^)
call npm install --no-fund --no-audit
if errorlevel 1 ( echo npm install failed. Scroll up for the reason. & goto :fail )
call npm run build
if errorlevel 1 ( echo The build failed. Scroll up for the reason. & goto :fail )

echo.
echo === Connecting flow-mcp to Claude
set "HASCLAUDE="
where claude >nul 2>&1 && set "HASCLAUDE=1"
if defined HASCLAUDE (
  call claude mcp remove --scope user flow >nul 2>&1
  call claude mcp add --scope user flow -- node "%DIR%\dist\index.js"
  echo   Claude Code: connected ^(as "flow"^)
) else (
  echo   Claude Code ^(the claude command^) not found: skipped. The Claude app is set up below.
)
node scripts\connect-claude-app.mjs

echo.
echo === Opening the Flow window
call npm run login --silent
if errorlevel 1 ( echo Chrome could not be opened. & goto :fail )
echo.
echo   In that Chrome window: sign in to Google YOURSELF, then open ^(or create^) a Flow project.
echo   Leave the window open.
pause

if defined HASCLAUDE (
  echo.
  set /p GO="Make the 11 'Think with Claude' storyboard images in Flow now? Stills only, 0 credits. [y/N] "
  if /i "!GO!"=="y" (
    echo === Starting Claude Code in %DIR%
    call claude "Read storyboards/RUN-IN-FLOW.md and carry out the instructions below its --- line, using only the flow-mcp tools."
    goto :eof
  )
)

echo.
echo === All set
echo   flow-mcp is in %DIR% and connected.
echo   To make the storyboard images later: open Claude Code in %DIR% and paste storyboards\RUN-IN-FLOW.md ^(below the line^).
echo   To use the cloud chat with this PC instead: Claude app - Settings - Claude Code - Remote Control - add %DIR%.
pause
goto :eof

:moveold
set "OLD=%DIR%-old-%RANDOM%%RANDOM%"
echo   %DIR% holds a different copy. Keeping it as %OLD%.
move "%DIR%" "%OLD%" >nul
if errorlevel 1 ( echo Could not move the old folder out of the way. & exit /b 1 )
exit /b 0

:fail
echo.
echo Setup stopped. Fix the problem above, then double-click this file again.
pause
exit /b 1

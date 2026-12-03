@echo off
rem Saves your work to GitHub. Double-click this file.
cd /d "%~dp0"
git add -A
git commit -m "StateSync Studio: accounts, six stages, data paste, safe sharing" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_016NqJH9N2fYfAS7VJiAZHV2"
git push
echo.
echo Done. Check github.com/kotri8867/statesync-snh26
pause

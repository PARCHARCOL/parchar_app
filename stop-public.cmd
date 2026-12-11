@echo off
REM Copyright (c) JOSIDA. Parchar source attribution.
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File ".\stop-public.ps1"
pause

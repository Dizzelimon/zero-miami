@echo off
cd /d "%~dp0"
ZeroMiami.exe --lan
if errorlevel 1 pause

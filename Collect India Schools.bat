@echo off
title DigitalSynk - All India schools data
cd /d "%~dp0"
echo Collecting all-India schools (state/district wise). Can take many hours. Safe to close and run again - it resumes.
python -u collect_india.py
echo.
echo Pushing to dashboard...
python mongo_sync.py
pause

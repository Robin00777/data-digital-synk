@echo off
title DigitalSynk - Sending mails
cd /d "%~dp0"
echo Sending today's mails (30/day, 3-7 min gap). Keep this window open. Close it to stop.
python -u send_emails.py --send
pause

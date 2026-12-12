@echo off
title DigitalSynk - Business WhatsApp mails
cd /d "%~dp0"
echo WhatsApp-automation mails to clinics, real estate, salons, gyms, hotels, restaurants, shops.
echo BUSINESS_DAILY_LIMIT per day, 2-4 min gap. Keep this window open. Close it to stop.
python -u send_emails.py --send --business
pause

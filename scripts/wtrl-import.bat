@echo off
rem WTRL-import met een dubbelklik: de snelkoppeling op het bureaublad wijst
rem hierheen. Draait scripts\wtrl-sync.mjs (zelfde als npm run wtrl) in de
rem projectmap, waar .env.local staat.
title ZWB WTRL-import
cd /d "%~dp0.."
node scripts\wtrl-sync.mjs
if errorlevel 2 goto sessie
echo.
pause
exit /b

:sessie
echo.
echo Log in op wtrl.racing, kopieer in Chrome (F12, Application, Cookies) de waarde
echo van wtrl_sid en zet die achter WTRL_SID= in .env.local. Sla op en start opnieuw.
echo.
echo Druk op een toets om wtrl.racing en .env.local te openen.
pause >nul
start "" "https://www.wtrl.racing/zrl/myteams/"
start "" notepad ".env.local"

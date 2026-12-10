@echo off
setlocal
title ShadeRoute presentation
where.exe node.exe >nul 2>&1
if errorlevel 1 (
    echo ShadeRoute needs Node.js 22.12 or newer. Install it from https://nodejs.org/ and open this file again.
    pause
    exit /b 1
)

node.exe "%~dp0tools\present.mjs" %*
if errorlevel 1 (
    echo.
    pause
    exit /b 1
)

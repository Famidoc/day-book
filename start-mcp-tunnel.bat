@echo off
title Day-Book MCP Tunnel (HTTPS)
cd /d "%~dp0"
echo ===================================================
echo 🔐 正在為 day-book MCP 產生無密碼頁面的 HTTPS 加密隧道...
echo ===================================================
ssh -o StrictHostKeyChecking=no -R 80:localhost:3000 nokey@localhost.run
pause

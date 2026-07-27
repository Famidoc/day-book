@echo off
title Day-Book MCP Server for Gemini Spark
cd /d "%~dp0"
echo ===================================================
echo 🚀 正在啟動 day-book MCP Server (HTTP/SSE 模式)...
echo ===================================================
node mcp-server.mjs --sse
pause

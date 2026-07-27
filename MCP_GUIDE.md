# 📖 day-book MCP Server 操作與設定全攻略

本指南說明如何將 `day-book`（私有雲端日記帳）與 **Gemini Spark**、**Antigravity** 或 **Claude Desktop** 等 AI 工具透過 **MCP (Model Context Protocol)** 進行連線與語音/文字互動。

---

## ✨ 提供給 AI 的工具 (Tools)

安裝並連線本 MCP Server 後，AI 會自動獲得以下三大記帳技能：

| 工具名稱 | 用途說明 | 範例對話指令 |
| :--- | :--- | :--- |
| `add_transaction` | **新增收支** | 「Spark，幫我上記錄：今天喝咖啡花了 60 元（悠遊卡）」 |
| `get_transactions` | **查詢帳務** | 「Spark，幫我查一下我最近在餐飲分類花了哪些錢？」 |
| `get_financial_summary` | **財務統計分析** | 「Spark，分析一下我這個月的總支出與各分類花費比例」 |

---

## ⚙️ 安裝與連線步驟 (Setup Guide)

### 1. 安裝 Node.js 依賴套件

在 `D:\antigravity\day-book\` 目錄下開啟終端機執行：

```bash
npm install
```

### 2. 測試 MCP Server 運作

您可以透過命令列驗證 MCP Server 是否能正常啟動：

```bash
node mcp-server.mjs
```
*(啟動成功會看到 `🚀 Day-Book MCP Server 已成功啟動` 的提示)*

---

## 🔗 如何在 AI 客戶端設定連線？

在您的 AI 用戶端（例如 Antigravity 配置、Claude Desktop 設定檔、或支援 MCP 的 Gemini 平台）中，加入以下配置：

```json
{
  "mcpServers": {
    "day-book": {
      "command": "node",
      "args": [
        "D:/antigravity/day-book/mcp-server.mjs"
      ],
      "env": {
        "GAS_WEB_APP_URL": "您的_Google_Apps_Script_網址(選填)"
      }
    }
  }
}
```

> 💡 **資料庫模式說明**：
> * **開箱即用模式 (預設)**：若 `GAS_WEB_APP_URL` 留空，MCP Server 會自動建立並存取本機檔 `D:\antigravity\day-book\day-book-local.json`，方便您立即進行無縫測試！
> * **雲端同步模式**：貼上您 `day-book` 的 Google Apps Script 網頁應用程式網址，AI 記帳的每一筆資料都會實時同步寫入您的 **Google 雲端硬碟試算表**！

---

## 💬 測試對話範例 (Commands to Try)

1. **對話記帳**：
   * `Spark，我剛剛搭計程車花了 250 元，用信用卡付的，幫我記下來。`
   * `Spark，今天收到專案獎金 5000 元，類別選薪資收入。`

2. **帳務檢索**：
   * `Spark，幫我列出最近 5 筆記帳紀錄。`
   * `Spark，查一下我上週有沒有交通費支出？`

3. **智慧財務分析**：
   * `Spark，幫我算一下這個月的總結餘是多少？`
   * `Spark，我這個月花最多錢的類別是哪一個？`

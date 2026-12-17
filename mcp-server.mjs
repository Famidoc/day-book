import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_DB_PATH = path.join(__dirname, "day-book-local.json");
const GAS_WEB_APP_URL = (process.env.GAS_WEB_APP_URL || "").trim();
const GAS_API_TOKEN = (process.env.GAS_API_TOKEN || "").trim();
const PORT = process.env.PORT || 3000;

function readLocalData() {
  if (!fs.existsSync(LOCAL_DB_PATH)) {
    const today = new Date().toISOString().split("T")[0];
    const initialData = [
      {
        id: "rec_demo_1",
        dateVal: today,
        note: "美式咖啡",
        category: "餐飲",
        type: "expense",
        amount: 60,
        paymentMethod: "悠遊卡"
      },
      {
        id: "rec_demo_2",
        dateVal: today,
        note: "捷運儲值",
        category: "交通",
        type: "expense",
        amount: 500,
        paymentMethod: "信用卡"
      }
    ];
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(initialData, null, 2), "utf-8");
    return initialData;
  }
  try {
    const raw = fs.readFileSync(LOCAL_DB_PATH, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    return [];
  }
}

function writeLocalData(data) {
  fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(data, null, 2), "utf-8");
}

async function fetchAllTransactions() {
  const localRecords = readLocalData();
  if (GAS_WEB_APP_URL && GAS_API_TOKEN) {
    try {
      const res = await fetch(GAS_WEB_APP_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list", token: GAS_API_TOKEN }),
        signal: AbortSignal.timeout(2500)
      });
      const json = await res.json();
      if (json.status === "success" && Array.isArray(json.data) && json.data.length > 0) {
        writeLocalData(json.data);
        return json.data;
      }
      if (json.code === 403 || json.code === 503) {
        console.warn("[MCP 雲端驗證失敗]", json.message);
      }
    } catch (err) {
      console.log("[MCP 高速查詢] 觸發 2.5s 超時保護，採用即時快取資料庫:", err.message);
    }
  }
  return localRecords;
}

async function addTransactionRecord(record) {
  const newRecord = {
    id: record.id || `rec_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    dateVal: record.dateVal || new Date().toISOString().split("T")[0],
    note: record.note || "未命名項目",
    category: record.category || "其他",
    type: record.type || "expense",
    amount: Number(record.amount) || 0,
    paymentMethod: record.paymentMethod || "現金"
  };

  // 1. 0.001 秒寫入本機快取與資料庫，確保查詢即時且不遺失
  const localData = readLocalData();
  localData.push(newRecord);
  writeLocalData(localData);

  // 2. 在背景非同步發送給 Google Sheets API (不阻斷 Spark 對話)
  const hasCloud = Boolean(GAS_WEB_APP_URL && GAS_API_TOKEN);
  if (hasCloud) {
    fetch(GAS_WEB_APP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", token: GAS_API_TOKEN, record: newRecord })
    })
      .then(res => res.json())
      .then(json => {
        if (json.status !== "success") {
          console.error("[MCP 背景雲端同步被拒]", json.message || json.code);
        }
      })
      .catch(err => console.error("[MCP 背景雲端同步失敗]", err.message));
  }

  // 3. 0.1 秒秒速回傳結果給 Spark！
  return {
    success: true,
    mode: hasCloud ? "雲端背景實時同步中" : "僅本機紀錄（未設定 GAS_WEB_APP_URL / GAS_API_TOKEN）",
    record: newRecord
  };
}

const TOOLS_DEFINITIONS = [
  {
    name: "add_transaction",
    description: "Add a financial transaction record (expense or income) into the Day Book database. Use this tool when the user wants to record an expense, purchase, payment, or income.",
    inputSchema: {
      type: "object",
      properties: {
        amount: { type: "number", description: "Transaction amount" },
        type: { type: "string", enum: ["expense", "income"], description: "Transaction type (expense or income)" },
        note: { type: "string", description: "Description or note of the transaction" },
        category: { type: "string", description: "Category of expense or income (e.g., 食, 交通, 住, 育, 其他)" },
        paymentMethod: { type: "string", description: "Payment method (e.g., Google Pay, 現金, 信用卡, 悠遊卡)" },
        dateVal: { type: "string", description: "Transaction date in YYYY-MM-DD format" }
      },
      required: ["amount", "note"]
    }
  },
  {
    name: "get_transactions",
    description: "Get transaction history records from Day Book.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Limit number of records" }
      }
    }
  },
  {
    name: "get_financial_summary",
    description: "Get financial summary and breakdown statistics from Day Book.",
    inputSchema: {
      type: "object",
      properties: {
        month: { type: "string", description: "Target month YYYY-MM" }
      }
    }
  }
];

function createMcpServer() {
  const server = new Server(
    {
      name: "day-book-mcp-server",
      version: "1.0.0"
    },
    {
      capabilities: {
        tools: {}
      }
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return { tools: TOOLS_DEFINITIONS };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    if (name === "add_transaction") {
      const result = await addTransactionRecord(args);
      return {
        content: [{ type: "text", text: JSON.stringify({ message: `✅ 記帳成功！（模式：${result.mode}）`, record: result.record }, null, 2) }]
      };
    }
    if (name === "get_transactions") {
      let records = await fetchAllTransactions();
      return {
        content: [{ type: "text", text: JSON.stringify({ count: records.length, transactions: records }, null, 2) }]
      };
    }
    if (name === "get_financial_summary") {
      let records = await fetchAllTransactions();
      let totalIncome = 0;
      let totalExpense = 0;
      const categories = {};
      records.forEach((r) => {
        const amt = Number(r.amount) || 0;
        if (r.type === "income") totalIncome += amt;
        else {
          totalExpense += amt;
          categories[r.category || "未分類"] = (categories[r.category || "未分類"] || 0) + amt;
        }
      });
      return {
        content: [{ type: "text", text: JSON.stringify({ summary: { totalIncome, totalExpense, netBalance: totalIncome - totalExpense }, categoryBreakdown: categories }, null, 2) }]
      };
    }
    throw new Error(`未知工具: ${name}`);
  });

  return server;
}

const isSseMode = process.argv.includes("--sse") || process.env.MODE === "sse";

if (!isSseMode && !process.env.PORT) {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  server.connect(transport).then(() => {
    console.error("🚀 Day-Book MCP Server (Stdio 模式) 啟動成功");
  });
} else {
  const app = express();
  
  app.use(cors({ origin: "*", methods: ["GET", "POST", "HEAD", "OPTIONS"], allowedHeaders: ["*"] }));
  app.use(express.json());

  let transports = new Map();

  app.head(["/mcp", "/sse", "/"], (req, res) => {
    console.log(`[MCP HEAD] 預檢請求成功: ${req.url}`);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.status(200).end();
  });

  app.get(["/mcp", "/sse"], async (req, res) => {
    console.log(`[MCP SSE GET] 建立連線: ${req.url}`);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Access-Control-Allow-Origin", "*");

    const host = req.get("host");
    const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
    const fullMessagesUrl = `${protocol}://${host}/messages`;

    const server = createMcpServer();
    const transport = new SSEServerTransport(fullMessagesUrl, res);
    transports.set(transport.sessionId, { server, transport });

    req.on("close", () => {
      console.log(`[MCP SSE] 連線關閉: ${transport.sessionId}`);
      transports.delete(transport.sessionId);
    });

    await server.connect(transport);
  });

  const handleJsonRpcPost = async (req, res) => {
    const sessionId = req.query.sessionId;

    if (sessionId && transports.has(sessionId)) {
      return await transports.get(sessionId).transport.handlePostMessage(req, res);
    }

    const body = req.body || {};
    console.log(`[MCP POST] 收到 JSON-RPC:`, JSON.stringify(body));

    if (body.jsonrpc === "2.0") {
      const id = body.id !== undefined ? body.id : 1;
      const method = body.method;

      if (method === "initialize") {
        const clientProtoVersion = body.params?.protocolVersion || "2024-11-05";
        return res.json({
          jsonrpc: "2.0",
          id: id,
          result: {
            protocolVersion: clientProtoVersion,
            capabilities: { tools: {} },
            serverInfo: { name: "day-book-mcp-server", version: "1.0.0" }
          }
        });
      }

      if (method === "notifications/initialized") {
        return res.status(200).end();
      }

      if (method === "tools/list") {
        return res.json({
          jsonrpc: "2.0",
          id: id,
          result: { tools: TOOLS_DEFINITIONS }
        });
      }

      if (method === "tools/call") {
        const toolArgs = body.params?.arguments || {};
        const toolName = body.params?.name;
        if (toolName === "add_transaction") {
          const result = await addTransactionRecord(toolArgs);
          return res.json({
            jsonrpc: "2.0",
            id: id,
            result: { content: [{ type: "text", text: JSON.stringify({ message: `✅ 記帳成功！（模式：${result.mode}）`, record: result.record }) }] }
          });
        }
      }

      return res.json({ jsonrpc: "2.0", id: id, result: {} });
    }

    res.status(200).json({ status: "ok", name: "day-book-mcp-server" });
  };

  app.post(["/mcp", "/sse", "/messages"], handleJsonRpcPost);

  app.listen(PORT, () => {
    console.log(`🚀 Day-Book MCP 伺服器已於埠口 ${PORT} 啟動`);
  });
}

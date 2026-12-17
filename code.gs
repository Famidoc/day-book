// ==========================================
// 極簡記帳 - 後端 API (Google Apps Script)
// ==========================================
const BACKEND_VERSION = "1.1.0";

function _jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * 固定時間字串比對，降低時序側錄風險
 */
function _constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length === 0 || b.length === 0) return false;
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * 驗證請求帶入的 API Token（未設定伺服器密鑰時 fail-closed 拒絕存取）
 */
function _verifyApiToken(providedToken) {
  const expected = String(
    PropertiesService.getScriptProperties().getProperty("API_TOKEN") || ""
  ).trim();

  if (!expected) {
    return {
      ok: false,
      code: 503,
      message: "伺服器尚未設定 API_TOKEN，請先至 Apps Script「專案設定 → 指令碼屬性」新增 API_TOKEN（或執行一次 setupApiToken 函式自動產生）"
    };
  }

  if (typeof providedToken !== "string" || !_constantTimeEqual(providedToken.trim(), expected)) {
    return {
      ok: false,
      code: 403,
      message: "未授權：API 密鑰無效或缺失"
    };
  }

  return { ok: true };
}

/**
 * 初次啟用時在 Apps Script 編輯器手動執行一次，自動產生高強度 API_TOKEN
 * （若已存在則不覆寫，避免誤鎖現有裝置）
 */
function setupApiToken() {
  const props = PropertiesService.getScriptProperties();
  const existing = String(props.getProperty("API_TOKEN") || "").trim();
  if (existing) {
    console.log("⚠️ 已存在 API_TOKEN，未進行覆寫。若需輪替請先至「專案設定 → 指令碼屬性」手動移除舊值後再執行。");
    return;
  }
  const seed = Utilities.getUuid() + ":" + Utilities.getUuid() + ":" + Date.now();
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed);
  const token = Utilities.base64EncodeWebSafe(digest).replace(/=+$/, "");
  props.setProperty("API_TOKEN", token);
  console.log("✅ 已產生並儲存新的 API_TOKEN（請妥善複製保存，勿寫入公開程式碼）：");
  console.log(token);
}

// 處理 GET 請求：僅供健康檢查，不回傳任何帳目資料
function doGet(e) {
  return _jsonResponse({
    status: "ok",
    service: "Day Book API is running",
    version: BACKEND_VERSION,
    authRequired: true
  });
}

// 處理 POST 請求：驗證 API_TOKEN 後執行驗證、讀取、新增、修改或刪除
function doPost(e) {
  let requestData;
  try {
    requestData = JSON.parse(e && e.postData && e.postData.contents ? e.postData.contents : "");
  } catch (error) {
    return _jsonResponse({ status: "error", code: 400, message: "解析 JSON 失敗" });
  }

  if (!requestData || typeof requestData !== "object") {
    return _jsonResponse({ status: "error", code: 400, message: "無效的請求格式" });
  }

  const auth = _verifyApiToken(requestData.token);
  if (!auth.ok) {
    return _jsonResponse({
      status: "error",
      code: auth.code,
      message: auth.message
    });
  }

  const action = requestData.action;

  // ========= 0. 驗證密鑰 =========
  if (action === "verifyToken") {
    return _jsonResponse({
      status: "success",
      version: BACKEND_VERSION,
      message: "密鑰驗證成功"
    });
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];

  // ========= 1. 讀取所有紀錄 =========
  if (action === "list") {
    const rows = sheet.getDataRange().getValues();
    if (rows.length <= 1) {
      return _jsonResponse({ status: "success", version: BACKEND_VERSION, data: [] });
    }

    const data = [];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const type = row[3] !== "" ? "income" : "expense";
      const amount = row[3] !== "" ? row[3] : row[4];

      let formattedDate = "";
      if (row[0]) {
        const d = new Date(row[0]);
        formattedDate = Utilities.formatDate(d, "GMT+8", "yyyy-MM-dd");
      }

      data.push({
        dateVal: formattedDate,
        note: row[1],
        category: row[2],
        type: type,
        amount: amount,
        paymentMethod: row[5],
        id: row[7]
      });
    }

    return _jsonResponse({ status: "success", version: BACKEND_VERSION, data: data });
  }

  const record = requestData.record;
  const timestamp = Utilities.formatDate(new Date(), "GMT+8", "yyyy/MM/dd a hh:mm:ss");

  // ========= 2. 處理「新增」 =========
  if (action === "add") {
    if (!record || typeof record !== "object") {
      return _jsonResponse({ status: "error", code: 400, message: "缺少紀錄資料" });
    }
    const incAmount = record.type === "income" ? record.amount : "";
    const expAmount = record.type === "expense" ? record.amount : "";

    sheet.appendRow([
      record.dateVal,
      record.note,
      record.category,
      incAmount,
      expAmount,
      record.paymentMethod,
      "",
      record.id,
      timestamp
    ]);

    return _jsonResponse({ status: "success" });
  }

  // ========= 3. 處理「修改」或「刪除」 =========
  if (action === "update" || action === "delete") {
    if (!record || typeof record !== "object" || !record.id) {
      return _jsonResponse({ status: "error", code: 400, message: "缺少紀錄 ID" });
    }
    const data = sheet.getDataRange().getValues();
    let rowIndex = -1;

    // 尋找對應的 唯一ID (在 H 欄，索引 7)
    for (let i = 1; i < data.length; i++) {
      if (data[i][7] === record.id) {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex !== -1) {
      if (action === "delete") {
        sheet.deleteRow(rowIndex);
      } else if (action === "update") {
        const incAmount = record.type === "income" ? record.amount : "";
        const expAmount = record.type === "expense" ? record.amount : "";

        sheet.getRange(rowIndex, 1, 1, 9).setValues([[
          record.dateVal,
          record.note,
          record.category,
          incAmount,
          expAmount,
          record.paymentMethod,
          "",
          record.id,
          timestamp
        ]]);
      }
      return _jsonResponse({ status: "success" });
    } else {
      return _jsonResponse({ status: "error", message: "找不到該筆紀錄" });
    }
  }

  return _jsonResponse({ status: "error", code: 400, message: "不支援的操作類型" });
}

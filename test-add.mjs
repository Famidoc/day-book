import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, 'day-book-local.json');

let data = [];
if (fs.existsSync(dbPath)) {
  try {
    data = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
  } catch (e) {
    data = [];
  }
}

const newRec = {
  id: 'rec_' + Date.now(),
  dateVal: '2026-07-25',
  note: '大車加油',
  category: '交通',
  type: 'expense',
  amount: 935,
  paymentMethod: 'Google Pay'
};

data.push(newRec);
fs.writeFileSync(dbPath, JSON.stringify(data, null, 2), 'utf-8');

console.log(JSON.stringify({
  status: "success",
  message: "✅ 記帳成功！（模式：本機沙盒測試模式）",
  record: newRec,
  totalRecordsInLocalDb: data.length
}, null, 2));

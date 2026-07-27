import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, 'day-book-local.json');

let records = [];
if (fs.existsSync(dbPath)) {
  records = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
}

let totalIncome = 0;
let totalExpense = 0;
const categories = {};

records.forEach(r => {
  const amt = Number(r.amount) || 0;
  if (r.type === 'income') {
    totalIncome += amt;
  } else {
    totalExpense += amt;
    categories[r.category] = (categories[r.category] || 0) + amt;
  }
});

console.log(JSON.stringify({
  status: "success",
  summary: {
    totalRecords: records.length,
    totalIncome: totalIncome,
    totalExpense: totalExpense,
    netBalance: totalIncome - totalExpense,
    categoryBreakdown: categories
  },
  latestRecord: records[records.length - 1]
}, null, 2));

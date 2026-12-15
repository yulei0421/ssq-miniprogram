/**
 * 一键调用官方接口同步双色球（福彩）与超级大乐透（体彩）历史开奖数据
 * 运行方式：node server/sync-data.js
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SSQ_FILE = path.join(DATA_DIR, 'ssq-history.js');
const DLT_FILE = path.join(DATA_DIR, 'dlt-history.js');

const SSQ_URL = 'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice';
const DLT_URL = 'https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

function padBall(n) {
  return String(n).padStart(2, '0');
}

function cleanDate(str) {
  return String(str || '').replace(/\([^)]*\)/g, '').trim();
}

function loadExistingMap(filePath) {
  const map = new Map();
  if (!fs.existsSync(filePath)) return map;
  const rows = require(filePath);
  for (const row of rows) {
    map.set(String(row[0]), row);
  }
  return map;
}

function saveCompactFile(filePath, comment, map) {
  const merged = Array.from(map.values()).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  const content = `// ${comment}\nmodule.exports = ${JSON.stringify(merged)};\n`;
  fs.writeFileSync(filePath, content, 'utf8');
  return merged;
}

async function syncSSQ() {
  const map = loadExistingMap(SSQ_FILE);
  const before = map.size;
  const params = new URLSearchParams({
    name: 'ssq',
    issueCount: '',
    issueStart: '',
    issueEnd: '',
    dayStart: '',
    dayEnd: '',
    pageNo: '1',
    pageSize: '200',
    week: '',
    systemType: 'PC'
  });

  const res = await fetch(`${SSQ_URL}?${params.toString()}`, {
    headers: {
      Accept: 'application/json, text/javascript, */*; q=0.01',
      Referer: 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/',
      'X-Requested-With': 'XMLHttpRequest',
      'User-Agent': UA
    }
  });
  const body = await res.json();
  if (body.state !== 0 || !Array.isArray(body.result)) {
    throw new Error(`双色球接口异常：${body.message || res.status}`);
  }

  for (const item of body.result) {
    const issue = String(item.code || '').trim();
    if (!issue) continue;
    const reds = String(item.red || '')
      .split(',')
      .filter(Boolean)
      .map(padBall)
      .sort((a, b) => Number(a) - Number(b))
      .join(',');
    const blue = padBall(item.blue || '01');
    map.set(issue, [issue, cleanDate(item.date), reds, blue]);
  }

  const merged = saveCompactFile(SSQ_FILE, '内置双色球历史开奖数据（紧凑格式：[期号, 日期, 前区逗号分隔, 后区逗号分隔]）', map);
  console.log(`[双色球] 总期数：${merged.length}（新增 ${merged.length - before} 期），最新：${merged[0][0]} (${merged[0][1]})`);
}

async function syncDLT(maxPages = 10, pageSize = 100) {
  const map = loadExistingMap(DLT_FILE);
  const before = map.size;
  // 若已有历史数据则仅拉最新 2 页增量，否则拉取最近 maxPages 页（1000 期）
  const pagesToFetch = before > 200 ? 2 : maxPages;

  for (let pageNo = 1; pageNo <= pagesToFetch; pageNo++) {
    const params = new URLSearchParams({
      gameNo: '85',
      provinceId: '0',
      pageSize: String(pageSize),
      isVerify: '1',
      pageNo: String(pageNo)
    });

    const res = await fetch(`${DLT_URL}?${params.toString()}`, {
      headers: {
        Accept: 'application/json, text/plain, */*',
        Referer: 'https://www.lottery.gov.cn/',
        'User-Agent': UA
      }
    });
    const body = await res.json();
    if (!body.success || body.errorCode !== '0' || !Array.isArray(body.value?.list)) {
      throw new Error(`大乐透接口第 ${pageNo} 页异常：${body.errorMessage || res.status}`);
    }

    for (const item of body.value.list) {
      const issue = String(item.lotteryDrawNum || '').trim();
      const parts = String(item.lotteryDrawResult || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (!issue || parts.length < 7) continue;

      const front = parts
        .slice(0, 5)
        .map(padBall)
        .sort((a, b) => Number(a) - Number(b))
        .join(',');
      const back = parts
        .slice(5, 7)
        .map(padBall)
        .sort((a, b) => Number(a) - Number(b))
        .join(',');

      map.set(issue, [issue, cleanDate(item.lotteryDrawTime), front, back]);
    }
  }

  const merged = saveCompactFile(DLT_FILE, '内置超级大乐透历史开奖数据（紧凑格式：[期号, 日期, 前区5球逗号分隔, 后区2球逗号分隔]）', map);
  console.log(`[大乐透] 总期数：${merged.length}（新增 ${merged.length - before} 期），最新：${merged[0][0]} (${merged[0][1]}) | ${merged[0][2]} + ${merged[0][3]}`);
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  await syncSSQ();
  await syncDLT();
}

main().catch((err) => {
  console.error('同步失败：', err.message);
  process.exit(1);
});

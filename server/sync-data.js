/**
 * 一键调用福彩双色球官方接口拉取最新开奖数据，并合并更新 data/ssq-history.js
 * 运行方式：node server/sync-data.js
 */

const fs = require('fs');
const path = require('path');

const CWL_URL = 'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice';
const HISTORY_FILE = path.join(__dirname, '..', 'data', 'ssq-history.js');

const HEADERS = {
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  Referer: 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/',
  'X-Requested-With': 'XMLHttpRequest',
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
};

function padBall(n) {
  return String(n).padStart(2, '0');
}

function cleanDate(str) {
  return String(str || '').replace(/\([^)]*\)/g, '').trim();
}

async function fetchLatest(pageNo = 1, pageSize = 200) {
  const params = new URLSearchParams({
    name: 'ssq',
    issueCount: '',
    issueStart: '',
    issueEnd: '',
    dayStart: '',
    dayEnd: '',
    pageNo: String(pageNo),
    pageSize: String(pageSize),
    week: '',
    systemType: 'PC'
  });

  const res = await fetch(`${CWL_URL}?${params.toString()}`, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const body = await res.json();
  if (body.state !== 0 || !Array.isArray(body.result)) {
    throw new Error(body.message || '接口返回异常');
  }
  return body.result;
}

async function main() {
  const existing = require(HISTORY_FILE);
  const map = new Map();
  for (const row of existing) {
    map.set(String(row[0]), row);
  }
  const beforeCount = map.size;

  const latestItems = await fetchLatest(1, 200);
  for (const item of latestItems) {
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

  const merged = Array.from(map.values()).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  const content =
    '// 内置双色球历史开奖数据（紧凑格式：[期号, 日期, 红球逗号分隔, 蓝球]）\nmodule.exports = ' +
    JSON.stringify(merged) +
    ';\n';
  fs.writeFileSync(HISTORY_FILE, content, 'utf8');

  const added = merged.length - beforeCount;
  const newest = merged[0];
  console.log(`同步完成！总期数：${merged.length}（新增 ${added} 期）`);
  console.log(`最新期号：${newest[0]} | 开奖日期：${newest[1]} | 红球：${newest[2]} | 蓝球：${newest[3]}`);
}

main().catch((err) => {
  console.error('同步失败：', err.message);
  process.exit(1);
});

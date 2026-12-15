/**
 * 零依赖 Node.js 彩票接口代理服务（Node 18+）
 * 同时支持：
 *   GET http://localhost:3100/api/ssq?pageNo=1&pageSize=100  （双色球）
 *   GET http://localhost:3100/api/dlt?pageNo=1&pageSize=100  （超级大乐透）
 */

const http = require('http');

const PORT = process.env.PORT || 3100;
const SSQ_URL = 'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice';
const DLT_URL = 'https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

async function proxyUpstream(res, targetUrl, referer) {
  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        Referer: referer,
        'X-Requested-With': 'XMLHttpRequest',
        'User-Agent': UA
      }
    });
    const text = await upstream.text();
    res.writeHead(upstream.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(text);
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ state: -1, message: err.message }));
  }
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);
  const pageNo = reqUrl.searchParams.get('pageNo') || '1';
  const pageSize = reqUrl.searchParams.get('pageSize') || '100';

  if (reqUrl.pathname === '/api/ssq') {
    const target = `${SSQ_URL}?name=ssq&issueCount=&issueStart=&issueEnd=&dayStart=&dayEnd=&pageNo=${pageNo}&pageSize=${pageSize}&week=&systemType=PC`;
    return proxyUpstream(res, target, 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/');
  }

  if (reqUrl.pathname === '/api/dlt') {
    const target = `${DLT_URL}?gameNo=85&provinceId=0&pageSize=${pageSize}&isVerify=1&pageNo=${pageNo}`;
    return proxyUpstream(res, target, 'https://www.lottery.gov.cn/');
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ state: -1, message: 'Not Found' }));
});

server.listen(PORT, () => {
  console.log(`彩票代理服务已启动：`);
  console.log(`  双色球：http://localhost:${PORT}/api/ssq?pageNo=1&pageSize=30`);
  console.log(`  大乐透：http://localhost:${PORT}/api/dlt?pageNo=1&pageSize=30`);
});

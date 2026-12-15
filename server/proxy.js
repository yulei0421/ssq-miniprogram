/**
 * 零依赖 Node.js 双色球接口代理服务（Node 18+）
 * 用途：
 *   微信小程序正式上线要求 HTTPS 合法域名，而中国福利彩票官网接口有 Referer/防盗链限制。
 *   运行本脚本可在本地或服务器提供一个干净的中转接口：
 *   GET http://localhost:3100/api/ssq?pageNo=1&pageSize=100
 */

const http = require('http');

const PORT = process.env.PORT || 3100;
const CWL_URL = 'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice';

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);

  if (reqUrl.pathname === '/api/ssq') {
    const pageNo = reqUrl.searchParams.get('pageNo') || '1';
    const pageSize = reqUrl.searchParams.get('pageSize') || '100';
    const target = `${CWL_URL}?name=ssq&issueCount=&issueStart=&issueEnd=&dayStart=&dayEnd=&pageNo=${pageNo}&pageSize=${pageSize}&week=&systemType=PC`;

    try {
      const upstream = await fetch(target, {
        headers: {
          Accept: 'application/json, text/javascript, */*; q=0.01',
          'Accept-Language': 'zh-CN,zh;q=0.9',
          Referer: 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/',
          'X-Requested-With': 'XMLHttpRequest',
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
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
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ state: -1, message: 'Not Found' }));
});

server.listen(PORT, () => {
  console.log(`双色球代理服务已启动：http://localhost:${PORT}/api/ssq?pageNo=1&pageSize=30`);
});

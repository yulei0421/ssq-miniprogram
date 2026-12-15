/**
 * 微信云开发云函数：fetchLottery
 * 功能：代理请求中国福利彩票（双色球）与中国体育彩票（超级大乐透）官方开奖接口
 * 特点：纯 Node.js 原生 https 模块实现，零第三方依赖，兼容云开发 Node 12/16/18+，无需 npm install
 *
 * 入参：
 *   { lotteryType: 'ssq' | 'dlt', pageNo?: number, pageSize?: number }
 */

const https = require('https');

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

function padBall(num) {
  return String(num).padStart(2, '0');
}

function cleanDate(dateStr) {
  return String(dateStr || '').replace(/\([^)]*\)/g, '').trim();
}

/**
 * 原生 https GET 请求 JSON（兼容所有云函数 Node 版本，无需任何 npm 包）
 */
function requestJson(url, headers = {}, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'Accept-Language': 'zh-CN,zh;q=0.9',
          'User-Agent': UA,
          ...headers
        },
        timeout: timeoutMs
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            return reject(new Error(`上游接口状态异常(${res.statusCode})`));
          }
          try {
            resolve(JSON.parse(raw));
          } catch (err) {
            reject(new Error(`JSON 解析失败: ${err.message}`));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('请求官方接口超时'));
    });
    req.on('error', (err) => {
      reject(err);
    });
  });
}

async function fetchSSQ(pageNo, pageSize) {
  const url =
    `https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice` +
    `?name=ssq&issueCount=&issueStart=&issueEnd=&dayStart=&dayEnd=` +
    `&pageNo=${pageNo}&pageSize=${pageSize}&week=&systemType=PC`;

  const body = await requestJson(url, {
    Accept: 'application/json, text/javascript, */*; q=0.01',
    Referer: 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/',
    'X-Requested-With': 'XMLHttpRequest'
  });

  if (body.state !== 0 || !Array.isArray(body.result)) {
    throw new Error(body.message || '双色球官方接口返回异常');
  }

  const list = body.result
    .map((item) => {
      const front = String(item.red || '')
        .split(',')
        .filter(Boolean)
        .map(padBall)
        .sort((a, b) => Number(a) - Number(b));
      if (!item.code || front.length !== 6) return null;
      return {
        issue: String(item.code),
        date: cleanDate(item.date),
        front,
        back: [padBall(item.blue || '01')]
      };
    })
    .filter(Boolean);

  return {
    total: Number(body.total) || list.length,
    list
  };
}

async function fetchDLT(pageNo, pageSize) {
  const url =
    `https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry` +
    `?gameNo=85&provinceId=0&pageSize=${pageSize}&isVerify=1&pageNo=${pageNo}`;

  const body = await requestJson(url, {
    Accept: 'application/json, text/plain, */*',
    Referer: 'https://www.lottery.gov.cn/'
  });

  if (!body.success || body.errorCode !== '0' || !Array.isArray(body.value && body.value.list)) {
    throw new Error(body.errorMessage || '大乐透官方接口返回异常');
  }

  const list = body.value.list
    .map((item) => {
      const parts = String(item.lotteryDrawResult || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (!item.lotteryDrawNum || parts.length < 7) return null;
      return {
        issue: String(item.lotteryDrawNum),
        date: cleanDate(item.lotteryDrawTime),
        front: parts
          .slice(0, 5)
          .map(padBall)
          .sort((a, b) => Number(a) - Number(b)),
        back: parts
          .slice(5, 7)
          .map(padBall)
          .sort((a, b) => Number(a) - Number(b))
      };
    })
    .filter(Boolean);

  return {
    total: Number(body.value.total) || list.length,
    list
  };
}

exports.main = async (event = {}) => {
  const lotteryType = event.lotteryType === 'dlt' ? 'dlt' : 'ssq';
  const pageNo = Math.max(1, Number(event.pageNo) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(event.pageSize) || 100));

  try {
    const data =
      lotteryType === 'dlt'
        ? await fetchDLT(pageNo, pageSize)
        : await fetchSSQ(pageNo, pageSize);

    return {
      success: true,
      lotteryType,
      total: data.total,
      list: data.list
    };
  } catch (err) {
    return {
      success: false,
      lotteryType,
      message: err.message || '云函数请求官方接口失败',
      list: []
    };
  }
};

const { getLotteryConfig, normalizeBackList } = require('./common');

/**
 * 原生 Canvas 2D 双轴折线走势图绘制器（适配双色球 6+1 与超级大乐透 5+2）
 */

const FRONT_COLORS = ['#e11d48', '#f43f5e', '#fb7185', '#f97316', '#ea580c', '#be123c'];
const BACK_COLORS = ['#2563eb', '#0ea5e9'];

/**
 * 绘制最近 N 期前区与后球双轴走势图
 * @param {Object} canvas 小程序 Canvas 2D 节点
 * @param {Array} historyList 按期号降序的历史数组
 * @param {Object} options { width, height, dpr, mode: 'all'|'red'|'blue', count: 20, lotteryType: 'ssq'|'dlt' }
 */
function drawTrendChart(canvas, historyList, options = {}) {
  if (!canvas || !historyList || historyList.length === 0) return;

  const cfg = getLotteryConfig(options.lotteryType || 'ssq');
  const width = options.width || 330;
  const height = options.height || 230;
  const dpr = options.dpr || 2;
  const mode = options.mode || 'all';
  const count = Math.min(options.count || 20, historyList.length);

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const recent = historyList.slice(0, count).reverse();
  const pad = { top: 24, right: 34, bottom: 32, left: 32 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const getX = (idx) => {
    if (recent.length <= 1) return pad.left + plotW / 2;
    return pad.left + (idx / (recent.length - 1)) * plotW;
  };
  const getFrontY = (val) => pad.top + ((cfg.frontMax - val) / (cfg.frontMax - 1)) * plotH;
  const getBackY = (val) => pad.top + ((cfg.backMax - val) / (cfg.backMax - 1)) * plotH;

  // 1. 绘制横向网格与左右 Y 轴刻度
  ctx.lineWidth = 1;
  ctx.font = '10px sans-serif';

  const frontTicks = [
    1,
    Math.round(1 + (cfg.frontMax - 1) * 0.25),
    Math.round(1 + (cfg.frontMax - 1) * 0.5),
    Math.round(1 + (cfg.frontMax - 1) * 0.75),
    cfg.frontMax
  ];
  const backTicks = [
    1,
    Math.round(1 + (cfg.backMax - 1) * 0.25),
    Math.round(1 + (cfg.backMax - 1) * 0.5),
    Math.round(1 + (cfg.backMax - 1) * 0.75),
    cfg.backMax
  ];

  for (let i = 0; i < 5; i++) {
    const ratio = i / 4;
    const y = pad.top + (1 - ratio) * plotH;

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();

    if (mode !== 'blue') {
      ctx.fillStyle = '#e11d48';
      ctx.textAlign = 'right';
      ctx.fillText(String(frontTicks[i]), pad.left - 6, y + 3);
    }

    if (mode !== 'red') {
      ctx.fillStyle = '#2563eb';
      ctx.textAlign = 'left';
      ctx.fillText(String(backTicks[i]), width - pad.right + 6, y + 3);
    }
  }

  // 2. 顶部轴说明
  ctx.font = '10px sans-serif';
  if (mode !== 'blue') {
    ctx.fillStyle = '#e11d48';
    ctx.textAlign = 'left';
    ctx.fillText(`${cfg.frontLabel}(1-${cfg.frontMax})`, pad.left, 13);
  }
  if (mode !== 'red') {
    ctx.fillStyle = '#2563eb';
    ctx.textAlign = 'right';
    ctx.fillText(`${cfg.backLabel}(1-${cfg.backMax})`, width - pad.right, 13);
  }

  // 3. 绘制 X 轴期号
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  const step = Math.max(1, Math.ceil(recent.length / 5));
  recent.forEach((item, idx) => {
    if (idx % step === 0 || idx === recent.length - 1) {
      const label = `${String(item.issue).slice(-3)}期`;
      ctx.fillText(label, getX(idx), height - 10);
    }
  });

  // 4. 绘制前区折线
  if (mode !== 'blue') {
    for (let pos = 0; pos < cfg.frontCount; pos++) {
      ctx.save();
      ctx.strokeStyle = FRONT_COLORS[pos % FRONT_COLORS.length];
      ctx.lineWidth = mode === 'red' ? 1.8 : 1.25;
      ctx.beginPath();
      recent.forEach((item, idx) => {
        const x = getX(idx);
        const y = getFrontY(Number(item.front[pos]));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.fillStyle = FRONT_COLORS[pos % FRONT_COLORS.length];
      recent.forEach((item, idx) => {
        const x = getX(idx);
        const y = getFrontY(Number(item.front[pos]));
        ctx.beginPath();
        ctx.arc(x, y, mode === 'red' ? 2.4 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }
  }

  // 5. 绘制后区虚线 + 菱形点（双色球 1 条，大乐透 2 条）
  if (mode !== 'red') {
    for (let bPos = 0; bPos < cfg.backCount; bPos++) {
      const color = BACK_COLORS[bPos % BACK_COLORS.length];
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.setLineDash(bPos === 0 ? [5, 4] : [2, 3]);
      ctx.beginPath();
      recent.forEach((item, idx) => {
        const backs = normalizeBackList(item.back);
        const x = getX(idx);
        const y = getBackY(Number(backs[bPos] || backs[0]));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = color;
      recent.forEach((item, idx) => {
        const backs = normalizeBackList(item.back);
        const x = getX(idx);
        const y = getBackY(Number(backs[bPos] || backs[0]));
        const r = 3.5;
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r, y);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();
    }
  }
}

module.exports = {
  drawTrendChart
};

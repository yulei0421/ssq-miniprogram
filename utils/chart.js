/**
 * 原生 Canvas 2D 双轴折线走势图绘制器（零第三方依赖，支持高清屏 DPR 适配）
 * 展示最近 20 期红球（1-33，左轴）与蓝球（1-16，右轴）走势
 */

const RED_COLORS = ['#ef4444', '#f87171', '#fb923c', '#f59e0b', '#dc2626', '#fb7185'];
const BLUE_COLOR = '#3b82f6';

/**
 * 绘制最近 N 期红蓝球走势图
 * @param {Object} canvas 小程序 Canvas 2D 节点
 * @param {Array} historyList 按期号降序的历史数组
 * @param {Object} options { width, height, dpr, mode: 'all'|'red'|'blue', count: 20 }
 */
function drawTrendChart(canvas, historyList, options = {}) {
  if (!canvas || !historyList || historyList.length === 0) return;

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
  const getRedY = (val) => pad.top + ((33 - val) / 32) * plotH;
  const getBlueY = (val) => pad.top + ((16 - val) / 15) * plotH;

  // 1. 绘制横向网格与左右 Y 轴刻度
  ctx.lineWidth = 1;
  ctx.font = '10px sans-serif';

  const redTicks = [1, 9, 17, 25, 33];
  const blueTicks = [1, 5, 9, 13, 16];

  for (let i = 0; i < 5; i++) {
    const ratio = i / 4;
    const y = pad.top + (1 - ratio) * plotH;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();

    if (mode !== 'blue') {
      ctx.fillStyle = '#f87171';
      ctx.textAlign = 'right';
      ctx.fillText(String(redTicks[i]), pad.left - 6, y + 3);
    }

    if (mode !== 'red') {
      ctx.fillStyle = '#60a5fa';
      ctx.textAlign = 'left';
      ctx.fillText(String(blueTicks[i]), width - pad.right + 6, y + 3);
    }
  }

  // 2. 顶部轴说明
  ctx.font = '10px sans-serif';
  if (mode !== 'blue') {
    ctx.fillStyle = '#f87171';
    ctx.textAlign = 'left';
    ctx.fillText('红球(1-33)', pad.left, 13);
  }
  if (mode !== 'red') {
    ctx.fillStyle = '#60a5fa';
    ctx.textAlign = 'right';
    ctx.fillText('蓝球(1-16)', width - pad.right, 13);
  }

  // 3. 绘制 X 轴期号（每隔几期显示一个标签避免拥挤）
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  const step = Math.max(1, Math.ceil(recent.length / 5));
  recent.forEach((item, idx) => {
    if (idx % step === 0 || idx === recent.length - 1) {
      const label = `${String(item.issue).slice(-3)}期`;
      ctx.fillText(label, getX(idx), height - 10);
    }
  });

  // 4. 绘制 6 条红球折线
  if (mode !== 'blue') {
    for (let pos = 0; pos < 6; pos++) {
      ctx.save();
      ctx.strokeStyle = RED_COLORS[pos];
      ctx.lineWidth = mode === 'red' ? 1.8 : 1.25;
      ctx.beginPath();
      recent.forEach((item, idx) => {
        const x = getX(idx);
        const y = getRedY(Number(item.front[pos]));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // 节点小圆点
      ctx.fillStyle = RED_COLORS[pos];
      recent.forEach((item, idx) => {
        const x = getX(idx);
        const y = getRedY(Number(item.front[pos]));
        ctx.beginPath();
        ctx.arc(x, y, mode === 'red' ? 2.4 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }
  }

  // 5. 绘制蓝球虚线 + 菱形点
  if (mode !== 'red') {
    ctx.save();
    ctx.strokeStyle = BLUE_COLOR;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    recent.forEach((item, idx) => {
      const x = getX(idx);
      const y = getBlueY(Number(item.back));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // 菱形节点
    ctx.fillStyle = '#60a5fa';
    recent.forEach((item, idx) => {
      const x = getX(idx);
      const y = getBlueY(Number(item.back));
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

module.exports = {
  drawTrendChart
};

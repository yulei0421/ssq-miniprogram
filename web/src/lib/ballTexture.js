import * as THREE from 'three';

const textureCache = new Map();
let sharedShadowTexture = null;

function createEnamelTexture({ number, mainColor, deepColor, glowColor }) {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 球体釉面基底渐变：由赤道上方的高光色过渡到底部深邃釉色
  const bgGradient = ctx.createLinearGradient(0, 0, 0, height);
  bgGradient.addColorStop(0, glowColor);
  bgGradient.addColorStop(0.24, mainColor);
  bgGradient.addColorStop(0.76, mainColor);
  bgGradient.addColorStop(1, deepColor);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);

  // 赤道柔和丝带光泽，增强实体摇奖球质感
  const sheen = ctx.createRadialGradient(width * 0.25, height * 0.34, 18, width * 0.25, height * 0.5, 290);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.04)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);

  // 在正面 u=0.25 (x=256) 与背面 u=0.75 (x=768) 绘制经典白底圆徽与锐利居中数字
  const badgeCenters = [width * 0.25, width * 0.75];
  const centerY = height * 0.5;
  const outerRadius = 114;
  const innerRadius = 99;

  for (const cx of badgeCenters) {
    // 外圈微暗金属压环
    ctx.beginPath();
    ctx.arc(cx, centerY, outerRadius + 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 15, 25, 0.22)';
    ctx.fill();

    // 亮白外边
    ctx.beginPath();
    ctx.arc(cx, centerY, outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // 内细色环
    ctx.beginPath();
    ctx.arc(cx, centerY, innerRadius + 3, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = mainColor;
    ctx.stroke();

    // 内圆微暖象牙白底，减少刺眼反光
    const discGrad = ctx.createRadialGradient(cx - 20, centerY - 26, 12, cx, centerY, innerRadius);
    discGrad.addColorStop(0, '#FFFFFF');
    discGrad.addColorStop(1, '#F2F4F8');
    ctx.beginPath();
    ctx.arc(cx, centerY, innerRadius, 0, Math.PI * 2);
    ctx.fillStyle = discGrad;
    ctx.fill();

    // 锐利居中号码（等宽无衬线粗体，光学垂直居中）
    ctx.fillStyle = '#121826';
    ctx.font = '800 106px "SF Pro Display", "DIN Alternate", "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), cx, centerY + 2);

    // 底部防倒置细下划线
    ctx.beginPath();
    ctx.roundRect(cx - 24, centerY + 56, 48, 6, 3);
    ctx.fillStyle = mainColor;
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function getBallTexture({ number, mainColor, deepColor, glowColor }) {
  const key = `${mainColor}|${deepColor}|${number}`;
  if (textureCache.has(key)) {
    return textureCache.get(key);
  }
  const texture = createEnamelTexture({ number, mainColor, deepColor, glowColor });
  textureCache.set(key, texture);
  return texture;
}

export function getSoftShadowTexture() {
  if (sharedShadowTexture) return sharedShadowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(3, 7, 15, 0.72)');
  grad.addColorStop(0.55, 'rgba(3, 7, 15, 0.28)');
  grad.addColorStop(1, 'rgba(3, 7, 15, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  sharedShadowTexture = texture;
  return texture;
}

export function disposeBallTextureCache() {
  for (const texture of textureCache.values()) {
    texture.dispose();
  }
  textureCache.clear();
  if (sharedShadowTexture) {
    sharedShadowTexture.dispose();
    sharedShadowTexture = null;
  }
}

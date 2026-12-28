import React from 'react';
import { getLotteryMeta, isSameSelectedBall } from '../lib/lottery.js';

export default function LotteryStage2D({
  draw,
  type,
  selectedBall,
  overlapNumbers,
  reducedMotion,
  onSelectBall
}) {
  if (!draw) return null;
  const meta = getLotteryMeta(type);
  const allBalls = [
    ...(draw.front || []).map((number) => ({ zone: 'front', number, label: meta.front.label })),
    ...(draw.back || []).map((number) => ({ zone: 'back', number, label: meta.back.label }))
  ];
  const hasMatchInDraw = Boolean(
    selectedBall && allBalls.some((item) => isSameSelectedBall(item, selectedBall))
  );

  const renderSphere = (item, idx) => {
    const isSelected = isSameSelectedBall(item, selectedBall);
    const isDimmed = hasMatchInDraw && !isSelected;
    const overlapSet = item.zone === 'back' ? overlapNumbers?.back : overlapNumbers?.front;
    const isOverlap = Boolean(overlapSet && overlapSet.has(item.number));

    return (
      <button
        key={`${draw.issue}-${item.zone}-${item.number}`}
        type="button"
        className={[
          'stage-2d-ball',
          `stage-2d-ball--${type}-${item.zone}`,
          isSelected ? 'is-selected' : '',
          isDimmed ? 'is-dimmed' : '',
          isOverlap ? 'is-overlap' : '',
          reducedMotion ? 'is-reduced' : ''
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ '--ball-index': idx }}
        aria-pressed={isSelected}
        aria-label={draw.isPreview ? `模拟${item.label} ${item.number}` : `${item.label} ${item.number}，${isSelected ? '再次点击取消联动' : '点击联动同区频次与历史记录'}`}
        onClick={() => onSelectBall({ zone: item.zone, number: item.number })}
      >
        <span className="stage-2d-ball-badge">
          <span className="stage-2d-ball-num">{item.number}</span>
        </span>
        {isOverlap && <span className="stage-2d-overlap-dot" title="与上一聚焦期同区重号" />}
      </button>
    );
  };

  return (
    <div
      className={`stage-2d-viewport ${reducedMotion ? 'is-reduced' : ''}`}
      data-testid="lottery-stage-2d"
      role="group"
      aria-label={draw.isPreview ? "模拟号球（二维立体视图）" : `第 ${draw.issue} 期开奖号球（二维立体视图）`}
    >
      <div className="stage-2d-rack">
        <div className="stage-2d-zone" aria-label={meta.front.label}>
          {(draw.front || []).map((number, idx) =>
            renderSphere({ zone: 'front', number, label: meta.front.label }, idx)
          )}
        </div>
        <div className="stage-2d-divider" aria-hidden="true" />
        <div className="stage-2d-zone" aria-label={meta.back.label}>
          {(draw.back || []).map((number, idx) =>
            renderSphere(
              { zone: 'back', number, label: meta.back.label },
              (draw.front || []).length + idx
            )
          )}
        </div>
      </div>
    </div>
  );
}

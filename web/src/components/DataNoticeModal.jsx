import React, { useEffect, useRef } from 'react';
import { COMPLIANCE_DISCLAIMER } from '../../prediction/index.mjs';

export default function DataNoticeModal({ open, onClose, data, type }) {
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    closeBtnRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const currentName = type === 'dlt' ? '大乐透' : '双色球';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-notice-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <p className="modal-kicker">透明披露与合规免责</p>
            <h2 id="data-notice-title" className="modal-title">
              数据来源与使用说明
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="关闭数据说明弹窗"
          >
            关闭 ×
          </button>
        </div>

        <div className="modal-body">
          <ul className="notice-list">
            <li>
              <strong>官方数据来源</strong>
              <p>
                双色球历史开奖数据来源于中国福利彩票官方公开信息，超级大乐透历史开奖数据来源于中国体育彩票官方公开信息。
              </p>
            </li>
            <li>
              <strong>本地历史档案（非实时更新）</strong>
              <p>
                本工作台读取本地归档的历史开奖库，并非实时自动同步。当前查看的{currentName}共收录{' '}
                {typeof data?.total === 'number' ? data.total.toLocaleString('zh-CN') : '—'} 期
                {data?.earliest && data?.latest?.date
                  ? `（${data.earliest} 至 ${data.latest.date}，最新收录第 ${data.latest.issue} 期）`
                  : ''}
                。
              </p>
            </li>
            <li>
              <strong>真实开奖与模拟组合严格隔离</strong>
              <p>
                「智能选号」提供的历史排重随机与统计模型（均衡加权 / 热号追击 / 冷号回补）均为基于历史档案的算法模拟组合，点击「舞台预览」仅在前端临时投影展示，绝不会写入或污染历史开奖记录与频次统计。
              </p>
            </li>
            <li>
              <strong>筛选与走势分析说明</strong>
              <p>
                期号支持完整期号或前缀匹配；日期范围按闭区间包含起止当天；走势分析展示近 20 / 30 / 50 期真实历史走势、后区遗漏全景、前区冷热排行与马尔可夫链状态转移统计。
              </p>
            </li>
            <li>
              <strong>合规免责：{COMPLIANCE_DISCLAIMER.short}</strong>
              <p>
                {COMPLIANCE_DISCLAIMER.full} 历史频次、遗漏与模型计算结果不能预测未来，请理性对待。
              </p>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

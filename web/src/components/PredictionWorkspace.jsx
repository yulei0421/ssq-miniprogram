import React, { useState } from 'react';
import {
  BackAnalysisSection, BackOmitGridSection, DisclaimerNotice, FrontRankSection,
  RandomPickerSection, SavedTicketBasket, StrategyPredictSection, TrendChartSvg,
  formatSourceLabel, useCopyFeedback, usePredictionData, useSavedTickets
} from '../../prediction/index.mjs';
import { createPreviewTicket } from '../lib/stagePreview.js';

export function PickWorkspace({ preferences, onPreview, onResetPreview }) {
  const { activeLottery: type, activeStrategy, setActiveStrategy } = preferences;
  const random = usePredictionData(type, 'balanced', { mode: 'random' });
  const recommendation = usePredictionData(type, activeStrategy, { mode: 'predict' });
  const basket = useSavedTickets(type);
  const { feedback, copy, showFeedback } = useCopyFeedback();

  function save(ticket, source) {
    const result = basket.saveTicket(ticket, source);
    if (!result.item) {
      showFeedback('未能保存，请检查浏览器本地存储后重试');
      return;
    }
    showFeedback(result.duplicated ? '该组合已在选号篮中' : '已加入选号篮');
  }

  function preview(ticket, source) {
    const simulation = createPreviewTicket({ ticket, type, sourceKey: source, sourceLabel: formatSourceLabel(source) });
    if (simulation) onPreview(simulation);
  }

  const actions = { type, onCopy: copy, onSave: save, onPreview: preview };
  const isSaved = ticket => ticket && basket.isSaved(ticket.front, ticket.back);

  return (
    <div className="pred-view">
      <DisclaimerNotice />
      <div className="pred-two-col">
        <RandomPickerSection
          {...actions}
          status={random.status}
          error={random.error}
          totalIssues={random.data?.meta.total}
          ticket={random.randomTicket}
          isSaved={isSaved(random.randomTicket)}
          onGenerate={() => {
            onResetPreview();
            random.reload();
          }}
        />
        <StrategyPredictSection
          {...actions}
          status={recommendation.status}
          error={recommendation.error}
          activeStrategy={activeStrategy}
          ticket={recommendation.currentPrediction}
          isSaved={isSaved(recommendation.currentPrediction)}
          onSelectStrategy={strategy => {
            onResetPreview();
            setActiveStrategy(strategy);
          }}
          onRecalculate={() => {
            onResetPreview();
            recommendation.reload();
          }}
        />
      </div>
      <SavedTicketBasket
        type={type}
        tickets={basket.tickets}
        onCopy={copy}
        onPreview={preview}
        onRemove={basket.removeTicket}
        onClear={basket.clearAll}
      />
      {feedback && <div className="pred-toast" role="status">{feedback}</div>}
    </div>
  );
}

export function AnalysisWorkspace({ preferences }) {
  const { activeLottery: type, chartMode, setChartMode } = preferences;
  const [trendCount, setTrendCount] = useState(20);
  const analysis = usePredictionData(type, 'balanced', { mode: 'analysis', trendCount });
  const { status, error, reload, recentDraws, backAnalysis, markov, frontAnalysis } = analysis;
  const shared = { type, status, error, onRetry: reload };

  return (
    <div className="pred-view">
      <DisclaimerNotice />
      <TrendChartSvg
        key={trendCount}
        type={type}
        mode={chartMode}
        onModeChange={setChartMode}
        trendCount={trendCount}
        onTrendCountChange={setTrendCount}
        draws={recentDraws}
        loading={status === 'loading'}
        error={error?.message}
        onRetry={reload}
      />
      {status === 'success' && (
        <>
          <div className="pred-two-col">
            <BackAnalysisSection {...shared} backAnalysis={backAnalysis} markov={markov} />
            <BackOmitGridSection {...shared} backAnalysis={backAnalysis} />
          </div>
          <FrontRankSection {...shared} frontAnalysis={frontAnalysis} />
        </>
      )}
    </div>
  );
}

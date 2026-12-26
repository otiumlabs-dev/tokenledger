import {
  calculateModelCost,
  compareModels,
  estimateTokensFromText,
  formatUSD,
  rankModels
} from './calculator.mjs';

const PM_STORAGE_KEY = 'tokenledger_pm_events_v1';
const PM_MAX_EVENTS = 200;

function readEvents() {
  try {
    const raw = localStorage.getItem(PM_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function trackEvent(type, payload = {}) {
  try {
    const events = readEvents();
    events.push({
      type,
      path: location.pathname,
      ts: new Date().toISOString(),
      ...payload
    });
    if (events.length > PM_MAX_EVENTS) {
      events.splice(0, events.length - PM_MAX_EVENTS);
    }
    localStorage.setItem(PM_STORAGE_KEY, JSON.stringify(events));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function init() {
  const ctxEl = document.getElementById('tl-context');
  if (!ctxEl) return;

  const pageConfig = JSON.parse(ctxEl.textContent || '{}');
  const models = window.__TOKENLEDGER_MODELS__ || [];
  if (!models.length) return;

  const modelMap = new Map(models.map((m) => [m.slug, m]));

  const inputEl = document.getElementById('tl-input-tokens');
  const outputEl = document.getElementById('tl-output-tokens');
  const reqEl = document.getElementById('tl-requests-day');
  const cacheEl = document.getElementById('tl-cache-rate');
  const cacheValEl = document.getElementById('tl-cache-val');
  const batchEl = document.getElementById('tl-use-batch');
  const offPeakEl = document.getElementById('tl-use-offpeak');
  const estimatorToggleEl = document.getElementById('tl-toggle-estimator');
  const estimatorWrapEl = document.getElementById('tl-estimator-wrap');
  const estimatorTextEl = document.getElementById('tl-estimator-text');
  const estimatorCountEl = document.getElementById('tl-estimator-count');
  const shareBtn = document.getElementById('tl-share-btn');
  const copyMdBtn = document.getElementById('tl-copy-md-btn');
  const dlCsvBtn = document.getElementById('tl-dl-csv-btn');
  const proDlCsvBtn = document.getElementById('pro-dl-csv-btn');
  const tableBodyEl = document.getElementById('tl-table-body');
  const statCheapestEl = document.getElementById('tl-stat-cheapest');
  const statCheapestSubEl = document.getElementById('tl-stat-cheapest-sub');
  const statPrimaryEl = document.getElementById('tl-stat-primary');
  const statPrimarySubEl = document.getElementById('tl-stat-primary-sub');
  const statTokensEl = document.getElementById('tl-stat-tokens');
  const statTokensSubEl = document.getElementById('tl-stat-tokens-sub');

  const compareWinnerEl = document.getElementById('tl-vs-winner');
  const compareACostEl = document.getElementById('tl-vs-a-cost');
  const compareBCostEl = document.getElementById('tl-vs-b-cost');

  let activeProvider = 'all';

  // Read URL query overrides if present
  const qs = new URLSearchParams(location.search);
  const state = {
    inputTokens: Number(qs.get('in')) || pageConfig.defaults?.inputTokens || 4000,
    outputTokens: Number(qs.get('out')) || pageConfig.defaults?.outputTokens || 800,
    requestsPerDay: Number(qs.get('req')) || pageConfig.defaults?.requestsPerDay || 1000,
    cacheHitRate: qs.has('cache')
      ? Number(qs.get('cache'))
      : (pageConfig.defaults?.cacheHitRate ?? 30),
    useBatch: qs.has('batch') ? qs.get('batch') === '1' : Boolean(pageConfig.defaults?.useBatch),
    useOffPeak: qs.has('offpeak') ? qs.get('offpeak') === '1' : Boolean(pageConfig.defaults?.useOffPeak)
  };

  if (inputEl) inputEl.value = String(state.inputTokens);
  if (outputEl) outputEl.value = String(state.outputTokens);
  if (reqEl) reqEl.value = String(state.requestsPerDay);
  if (cacheEl) cacheEl.value = String(state.cacheHitRate);
  if (batchEl) batchEl.checked = state.useBatch;
  if (offPeakEl) offPeakEl.checked = state.useOffPeak;

  function syncUrlParams() {
    const next = new URLSearchParams();
    next.set('in', String(state.inputTokens));
    next.set('out', String(state.outputTokens));
    next.set('req', String(state.requestsPerDay));
    next.set('cache', String(state.cacheHitRate));
    if (state.useBatch) next.set('batch', '1');
    if (state.useOffPeak) next.set('offpeak', '1');
    const url = `${location.pathname}?${next.toString()}`;
    history.replaceState(null, '', url);
  }

  function render() {
    if (cacheValEl) cacheValEl.textContent = `${state.cacheHitRate}%`;

    const dailyTokens = (state.inputTokens + state.outputTokens) * state.requestsPerDay;
    const monthlyMillions = (dailyTokens * 30) / 1_000_000;
    if (statTokensEl) {
      statTokensEl.textContent = `${monthlyMillions.toFixed(1)}M`;
    }
    if (statTokensSubEl) {
      statTokensSubEl.textContent = `${(dailyTokens / 1_000_000).toFixed(2)}M tokens/day across ${state.requestsPerDay.toLocaleString()} reqs`;
    }

    const ranked = rankModels(models, state, activeProvider);
    if (ranked.length && statCheapestEl && statCheapestSubEl) {
      const top = ranked[0];
      statCheapestEl.textContent = formatUSD(top.cost.monthly);
      statCheapestSubEl.textContent = `${top.model.name} (${formatUSD(top.cost.daily)}/day)`;
    }

    if (pageConfig.primarySlug && modelMap.has(pageConfig.primarySlug) && statPrimaryEl && statPrimarySubEl) {
      const m = modelMap.get(pageConfig.primarySlug);
      const c = calculateModelCost(m, state);
      statPrimaryEl.textContent = formatUSD(c.monthly);
      statPrimarySubEl.textContent = `${m.name}: ${formatUSD(c.perRequest)}/req · ${formatUSD(c.yearly)}/yr`;
    }

    if (
      pageConfig.compareA &&
      pageConfig.compareB &&
      modelMap.has(pageConfig.compareA) &&
      modelMap.has(pageConfig.compareB)
    ) {
      const mA = modelMap.get(pageConfig.compareA);
      const mB = modelMap.get(pageConfig.compareB);
      const cmp = compareModels(mA, mB, state);
      if (compareACostEl) {
        compareACostEl.textContent = `${formatUSD(cmp.costA.monthly)} / mo`;
      }
      if (compareBCostEl) {
        compareBCostEl.textContent = `${formatUSD(cmp.costB.monthly)} / mo`;
      }
      if (compareWinnerEl) {
        const winner = modelMap.get(cmp.cheaperSlug);
        compareWinnerEl.textContent = `${winner.name} saves ${formatUSD(cmp.monthlySavings)}/mo (${cmp.savingsPercent.toFixed(1)}% cheaper)`;
      }
    }

    if (tableBodyEl) {
      tableBodyEl.innerHTML = ranked
        .map(({ rank, model, cost, vsCheapestRatio }) => {
          const isPrimary =
            model.slug === pageConfig.primarySlug ||
            model.slug === pageConfig.compareA ||
            model.slug === pageConfig.compareB;
          const badges = [
            `<span class="badge badge-provider">${escapeHtml(model.provider)}</span>`,
            rank === 1 ? '<span class="badge badge-cheapest">Cheapest</span>' : '',
            cost.isLongContext ? '<span class="badge badge-warn">Long Tier</span>' : '',
            cost.exceedsContext ? '<span class="badge badge-warn">Exceeds Context</span>' : '',
            isPrimary ? '<span class="badge">Selected</span>' : ''
          ]
            .filter(Boolean)
            .join(' ');

          return `<tr class="${rank === 1 ? 'cheapest-row' : ''}">
            <td class="mono">${rank}</td>
            <td>
              <a href="/models/${escapeHtml(model.slug)}/"><strong>${escapeHtml(model.name)}</strong></a>
              <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;">${badges}</div>
            </td>
            <td class="mono">$${cost.inputRate.toFixed(3).replace(/0$/, '')} / $${cost.cachedInputRate.toFixed(3).replace(/0$/, '')}</td>
            <td class="mono">$${cost.outputRate.toFixed(2)}</td>
            <td class="mono">${formatUSD(cost.perRequest)}</td>
            <td class="mono"><strong>${formatUSD(cost.monthly)}</strong></td>
            <td class="mono">${formatUSD(cost.yearly)}</td>
            <td class="mono">${vsCheapestRatio.toFixed(1)}x</td>
          </tr>`;
        })
        .join('');
    }
  }

  function updateFromInputs(source) {
    state.inputTokens = Math.max(0, Number(inputEl?.value) || 0);
    state.outputTokens = Math.max(0, Number(outputEl?.value) || 0);
    state.requestsPerDay = Math.max(0, Number(reqEl?.value) || 0);
    state.cacheHitRate = Math.min(95, Math.max(0, Number(cacheEl?.value) || 0));
    state.useBatch = Boolean(batchEl?.checked);
    state.useOffPeak = Boolean(offPeakEl?.checked);
    syncUrlParams();
    render();
    if (source) trackEvent(source);
  }

  inputEl?.addEventListener('input', () => updateFromInputs('input_change'));
  outputEl?.addEventListener('input', () => updateFromInputs('input_change'));
  reqEl?.addEventListener('input', () => updateFromInputs('input_change'));
  cacheEl?.addEventListener('input', () => updateFromInputs('slider_change'));
  batchEl?.addEventListener('change', () => updateFromInputs('batch_toggle'));
  offPeakEl?.addEventListener('change', () => updateFromInputs('offpeak_toggle'));

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.inputTokens = Number(btn.dataset.in) || 4000;
      state.outputTokens = Number(btn.dataset.out) || 800;
      state.requestsPerDay = Number(btn.dataset.req) || 1000;
      state.cacheHitRate = Number(btn.dataset.cache) || 0;
      state.useBatch = btn.dataset.batch === '1';
      if (inputEl) inputEl.value = String(state.inputTokens);
      if (outputEl) outputEl.value = String(state.outputTokens);
      if (reqEl) reqEl.value = String(state.requestsPerDay);
      if (cacheEl) cacheEl.value = String(state.cacheHitRate);
      if (batchEl) batchEl.checked = state.useBatch;
      syncUrlParams();
      render();
      trackEvent('preset_click', { preset: btn.dataset.slug || btn.textContent?.trim() });
    });
  });

  document.querySelectorAll('.tab-btn[data-provider]').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn[data-provider]').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      activeProvider = tab.dataset.provider || 'all';
      render();
      trackEvent('provider_filter', { provider: activeProvider });
    });
  });

  estimatorToggleEl?.addEventListener('click', () => {
    if (!estimatorWrapEl) return;
    estimatorWrapEl.hidden = !estimatorWrapEl.hidden;
    trackEvent('estimator_toggle');
  });

  estimatorTextEl?.addEventListener('input', () => {
    const est = estimateTokensFromText(estimatorTextEl.value);
    if (estimatorCountEl) {
      estimatorCountEl.textContent = `${est.toLocaleString()} estimated input tokens`;
    }
    if (est > 0 && inputEl) {
      inputEl.value = String(est);
      state.inputTokens = est;
      syncUrlParams();
      render();
    }
  });

  shareBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      shareBtn.textContent = 'Copied Share URL!';
      setTimeout(() => {
        shareBtn.textContent = 'Copy Share Link';
      }, 1800);
    } catch {
      shareBtn.textContent = 'URL Updated in Address Bar';
    }
    trackEvent('share_link_copy');
  });

  function buildMarkdownTable() {
    const top = rankModels(models, state, activeProvider).slice(0, 10);
    const header = [
      '| # | Model | Provider | Input / Cached (1M) | Output (1M) | Monthly (30d) | Yearly |',
      '| --- | --- | --- | --- | --- | --- | --- |'
    ];
    const rows = top.map(
      ({ rank, model, cost }) =>
        `| ${rank} | ${model.name} | ${model.provider} | $${cost.inputRate} / $${cost.cachedInputRate} | $${cost.outputRate} | ${formatUSD(cost.monthly)} | ${formatUSD(cost.yearly)} |`
    );
    return [
      `### LLM API Cost Comparison (${state.inputTokens.toLocaleString()} in / ${state.outputTokens.toLocaleString()} out, ${state.requestsPerDay.toLocaleString()} req/day, ${state.cacheHitRate}% cache)`,
      '',
      ...header,
      ...rows,
      '',
      `*Source: [TokenLedger AI API Cost Calculator](${location.href})*`
    ].join('\n');
  }

  function downloadCsvEstimate() {
    const ranked = rankModels(models, state, activeProvider);
    const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      'Rank,Model,Provider,InputRateUSD_1M,CachedInputRateUSD_1M,OutputRateUSD_1M,PerRequestUSD,DailyUSD,MonthlyUSD,YearlyUSD,vsCheapestRatio'
    ];
    for (const { rank, model, cost, vsCheapestRatio } of ranked) {
      lines.push(
        [
          rank,
          csvEsc(model.name),
          csvEsc(model.provider),
          cost.inputRate,
          cost.cachedInputRate,
          cost.outputRate,
          cost.perRequest.toFixed(6),
          cost.daily.toFixed(4),
          cost.monthly.toFixed(2),
          cost.yearly.toFixed(2),
          vsCheapestRatio.toFixed(2)
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tokenledger-estimate.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    trackEvent('csv_download', { provider: activeProvider, count: ranked.length });
  }

  copyMdBtn?.addEventListener('click', async () => {
    const md = buildMarkdownTable();
    try {
      await navigator.clipboard.writeText(md);
      copyMdBtn.textContent = 'Copied Table!';
    } catch {
      copyMdBtn.textContent = 'Copy Failed';
    }
    setTimeout(() => {
      copyMdBtn.textContent = 'Copy Markdown Table';
    }, 1800);
    trackEvent('copy_md_table', { provider: activeProvider });
  });

  dlCsvBtn?.addEventListener('click', downloadCsvEstimate);
  proDlCsvBtn?.addEventListener('click', downloadCsvEstimate);

  // Pro modal wiring
  const proModal = document.getElementById('pro-modal');
  const proClose = document.getElementById('pro-modal-close');
  const proFeatureLabel = document.getElementById('pro-feature-name');
  document.querySelectorAll('[data-pro-trigger]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (proFeatureLabel) {
        proFeatureLabel.textContent = btn.dataset.proTrigger || 'Pro Budget Export & Alerts';
      }
      if (proModal) proModal.hidden = false;
      trackEvent('pro_cta_click', { feature: btn.dataset.proTrigger || 'unknown' });
    });
  });
  proClose?.addEventListener('click', () => {
    if (proModal) proModal.hidden = true;
  });

  // PM Insights modal wiring
  const pmBtn = document.getElementById('pm-insights-btn');
  const pmModal = document.getElementById('pm-modal');
  const pmClose = document.getElementById('pm-modal-close');
  const pmStatsEl = document.getElementById('pm-stats-body');
  const pmExportBtn = document.getElementById('pm-export-btn');
  const pmResetBtn = document.getElementById('pm-reset-btn');

  function renderPmModal() {
    if (!pmStatsEl) return;
    const events = readEvents();
    const counts = events.reduce((acc, ev) => {
      acc[ev.type] = (acc[ev.type] || 0) + 1;
      return acc;
    }, {});
    const pvs = counts.page_view || 0;
    const proClicks = counts.pro_cta_click || 0;
    const ctr = pvs > 0 ? ((proClicks / pvs) * 100).toFixed(1) : '0.0';

    pmStatsEl.innerHTML = `
      <div class="summary-cards" style="margin-bottom:12px;">
        <div class="stat-card"><div class="stat-label">Page Views</div><div class="stat-value">${pvs}</div></div>
        <div class="stat-card"><div class="stat-label">Pro CTA Clicks</div><div class="stat-value">${proClicks}</div></div>
        <div class="stat-card"><div class="stat-label">Pro CTR</div><div class="stat-value">${ctr}%</div></div>
      </div>
      <pre style="background:var(--bg);border:1px solid var(--border);padding:12px;border-radius:8px;overflow:auto;font-size:0.8rem;">${escapeHtml(JSON.stringify(counts, null, 2))}</pre>
    `;
  }

  pmBtn?.addEventListener('click', () => {
    renderPmModal();
    if (pmModal) pmModal.hidden = false;
  });
  pmClose?.addEventListener('click', () => {
    if (pmModal) pmModal.hidden = true;
  });
  pmExportBtn?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(readEvents(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tokenledger-pm-insights.json';
    a.click();
  });
  pmResetBtn?.addEventListener('click', () => {
    localStorage.removeItem(PM_STORAGE_KEY);
    renderPmModal();
  });

  render();
  trackEvent('page_view', { pageType: pageConfig.pageType || 'home' });
}

init();

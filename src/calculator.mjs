/**
 * TokenLedger pure calculation engine (works in Node.js and modern browsers).
 */

export const DAYS_PER_MONTH = 30;
export const DAYS_PER_YEAR = 365;

/**
 * Estimate token count from raw text using lightweight heuristics:
 * - ASCII / English words average ~4 chars per token
 * - CJK characters average ~1.3 tokens per character
 * - Code symbols add slight overhead
 */
export function estimateTokensFromText(text) {
  if (!text || typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;

  let cjkCount = 0;
  let asciiCount = 0;
  let symbolCount = 0;

  for (const ch of trimmed) {
    const code = ch.codePointAt(0) ?? 0;
    if (
      (code >= 0x3040 && code <= 0x30ff) || // Hiragana / Katakana
      (code >= 0x4e00 && code <= 0x9fff) || // CJK Unified
      (code >= 0xac00 && code <= 0xd7af)    // Hangul
    ) {
      cjkCount += 1;
    } else if (/[\{\}\[\]\(\);:=<>+\-*/\\|"'`]/.test(ch)) {
      symbolCount += 1;
    } else {
      asciiCount += 1;
    }
  }

  const estimate = Math.ceil(asciiCount / 4 + symbolCount * 0.6 + cjkCount * 1.35);
  return Math.max(1, estimate);
}

/**
 * Resolve effective per-1M token rates for a given model and request parameters.
 */
export function resolveEffectiveRates(model, params = {}) {
  const inputTokens = Math.max(0, Number(params.inputTokens) || 0);
  const useBatch = Boolean(params.useBatch);
  const useOffPeak = Boolean(params.useOffPeak);

  const isLongContext =
    typeof model.longContextThreshold === 'number' &&
    inputTokens > model.longContextThreshold;

  let inputRate = isLongContext && model.longInput != null ? model.longInput : model.input;
  let cachedInputRate =
    isLongContext && model.longCachedInput != null
      ? model.longCachedInput
      : model.cachedInput ?? inputRate;
  let outputRate = isLongContext && model.longOutput != null ? model.longOutput : model.output;

  const batchApplied = useBatch && (model.batchDiscount ?? 0) > 0;
  if (batchApplied) {
    const mult = 1 - model.batchDiscount;
    inputRate *= mult;
    cachedInputRate *= mult;
    outputRate *= mult;
  }

  const offPeakApplied = useOffPeak && typeof model.offPeakMultiplier === 'number';
  if (offPeakApplied) {
    inputRate *= model.offPeakMultiplier;
    cachedInputRate *= model.offPeakMultiplier;
    outputRate *= model.offPeakMultiplier;
  }

  return {
    inputRate,
    cachedInputRate,
    outputRate,
    isLongContext,
    batchApplied,
    offPeakApplied
  };
}

/**
 * Calculate detailed API costs for a model and workload.
 */
export function calculateModelCost(model, params = {}) {
  const inputTokens = Math.max(0, Number(params.inputTokens) || 0);
  const outputTokens = Math.max(0, Number(params.outputTokens) || 0);
  const requestsPerDay = Math.max(0, Number(params.requestsPerDay) || 0);
  const rawCache = Number(params.cacheHitRate);
  const cacheHitRate = Number.isFinite(rawCache)
    ? Math.min(1, Math.max(0, rawCache > 1 ? rawCache / 100 : rawCache))
    : 0;

  const rates = resolveEffectiveRates(model, params);

  const cachedInputTokens = inputTokens * cacheHitRate;
  const uncachedInputTokens = inputTokens - cachedInputTokens;

  const uncachedInputCostPerReq = (uncachedInputTokens / 1_000_000) * rates.inputRate;
  const cachedInputCostPerReq = (cachedInputTokens / 1_000_000) * rates.cachedInputRate;
  const inputCostPerReq = uncachedInputCostPerReq + cachedInputCostPerReq;
  const outputCostPerReq = (outputTokens / 1_000_000) * rates.outputRate;
  const perRequest = inputCostPerReq + outputCostPerReq;

  const daily = perRequest * requestsPerDay;
  const monthly = daily * DAYS_PER_MONTH;
  const yearly = daily * DAYS_PER_YEAR;

  const totalTokensPerReq = inputTokens + outputTokens;
  const effectiveBlendedPer1M =
    totalTokensPerReq > 0 ? (perRequest / totalTokensPerReq) * 1_000_000 : 0;

  const exceedsContext = typeof model.context === 'number' && totalTokensPerReq > model.context;

  return {
    modelSlug: model.slug,
    perRequest,
    inputCostPerReq,
    outputCostPerReq,
    daily,
    monthly,
    yearly,
    effectiveBlendedPer1M,
    exceedsContext,
    ...rates
  };
}

/**
 * Compare two models for a given workload.
 */
export function compareModels(modelA, modelB, params = {}) {
  const costA = calculateModelCost(modelA, params);
  const costB = calculateModelCost(modelB, params);

  const cheaper = costA.monthly <= costB.monthly ? modelA : modelB;
  const pricier = cheaper.slug === modelA.slug ? modelB : modelA;
  const cheaperCost = Math.min(costA.monthly, costB.monthly);
  const pricierCost = Math.max(costA.monthly, costB.monthly);

  const monthlySavings = pricierCost - cheaperCost;
  const yearlySavings = monthlySavings * (DAYS_PER_YEAR / DAYS_PER_MONTH);
  const savingsPercent = pricierCost > 0 ? (monthlySavings / pricierCost) * 100 : 0;

  return {
    costA,
    costB,
    cheaperSlug: cheaper.slug,
    pricierSlug: pricier.slug,
    monthlySavings,
    yearlySavings,
    savingsPercent
  };
}

/**
 * Rank all models by monthly cost ascending.
 */
export function rankModels(models, params = {}, filterProvider = 'all') {
  const normalizedFilter = (filterProvider || 'all').toLowerCase();
  const filtered =
    normalizedFilter === 'all'
      ? models
      : models.filter((m) => m.provider.toLowerCase() === normalizedFilter);

  const computed = filtered.map((model) => ({
    model,
    cost: calculateModelCost(model, params)
  }));

  computed.sort((a, b) => a.cost.monthly - b.cost.monthly);
  const minMonthly = computed.length > 0 ? computed[0].cost.monthly : 0;

  return computed.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
    vsCheapestRatio: minMonthly > 0 ? entry.cost.monthly / minMonthly : 1
  }));
}

export function formatUSD(amount, digits = 2) {
  const num = Number(amount) || 0;
  if (num > 0 && num < 0.01) {
    return `$${num.toFixed(4)}`;
  }
  return `$${num.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })}`;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateModelCost,
  compareModels,
  estimateTokensFromText,
  rankModels
} from '../src/calculator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modelsData = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../data/models.json'), 'utf8')
);
const bySlug = new Map(modelsData.models.map((m) => [m.slug, m]));

test('standard calculation without cache or batch', () => {
  const gpt5 = bySlug.get('gpt-5');
  const res = calculateModelCost(gpt5, {
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
    requestsPerDay: 1,
    cacheHitRate: 0,
    useBatch: false
  });
  assert.equal(Number(res.perRequest.toFixed(4)), 11.25);
  assert.equal(Number(res.monthly.toFixed(2)), 337.5);
});

test('prompt caching discount applies accurately', () => {
  const sonnet = bySlug.get('claude-sonnet-5-5');
  const res = calculateModelCost(sonnet, {
    inputTokens: 1_000_000,
    outputTokens: 0,
    requestsPerDay: 1,
    cacheHitRate: 80,
    useBatch: false
  });
  // 200K * $2.00/M + 800K * $0.10/M = 0.40 + 0.08 = 0.48
  assert.equal(Number(res.perRequest.toFixed(4)), 0.48);
});

test('batch API applies 50% discount on supported models', () => {
  const gpt41 = bySlug.get('gpt-4-1');
  const res = calculateModelCost(gpt41, {
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
    requestsPerDay: 1,
    cacheHitRate: 0,
    useBatch: true
  });
  // ($2 + $8) * 0.5 = $5.00
  assert.equal(res.batchApplied, true);
  assert.equal(Number(res.perRequest.toFixed(4)), 5.0);
});

test('long-context pricing cliffs activate for Gemini 3.1 Pro > 200K and Haiku 5.5 > 100K', () => {
  const geminiPro = bySlug.get('gemini-3-1-pro');
  const over200k = calculateModelCost(geminiPro, {
    inputTokens: 300_000,
    outputTokens: 100_000,
    requestsPerDay: 1,
    cacheHitRate: 0
  });
  assert.equal(over200k.isLongContext, true);
  assert.equal(over200k.inputRate, 4.0);
  assert.equal(over200k.outputRate, 18.0);

  const haiku = bySlug.get('claude-haiku-5-5');
  const over100k = calculateModelCost(haiku, {
    inputTokens: 150_000,
    outputTokens: 10_000,
    requestsPerDay: 1,
    cacheHitRate: 0
  });
  assert.equal(over100k.isLongContext, true);
  assert.equal(over100k.inputRate, 0.5);
  assert.equal(over100k.outputRate, 2.5);
});

test('DeepSeek off-peak multiplier applies 50% discount when enabled', () => {
  const dsFlash = bySlug.get('deepseek-v4-flash');
  const res = calculateModelCost(dsFlash, {
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
    requestsPerDay: 1,
    cacheHitRate: 0,
    useOffPeak: true
  });
  // ($0.30 + $1.20) * 0.5 = $0.75
  assert.equal(res.offPeakApplied, true);
  assert.equal(Number(res.perRequest.toFixed(4)), 0.75);
});

test('estimateTokensFromText handles English, code, and Japanese text', () => {
  assert.equal(estimateTokensFromText(''), 0);
  const en = estimateTokensFromText('Hello world from TokenLedger API calculator!');
  const jp = estimateTokensFromText('東京のエンジニア向けAIコスト計算機');
  assert.ok(en >= 8 && en <= 20);
  assert.ok(jp >= 15);
});

test('compareModels and rankModels return deterministic winner and ordering', () => {
  const gpt5 = bySlug.get('gpt-5');
  const gpt5Nano = bySlug.get('gpt-5-nano');
  const cmp = compareModels(gpt5, gpt5Nano, {
    inputTokens: 4000,
    outputTokens: 800,
    requestsPerDay: 1000,
    cacheHitRate: 30
  });
  assert.equal(cmp.cheaperSlug, 'gpt-5-nano');
  assert.ok(cmp.savingsPercent > 90);

  const ranked = rankModels(modelsData.models, {
    inputTokens: 4000,
    outputTokens: 800,
    requestsPerDay: 1000,
    cacheHitRate: 30
  });
  assert.equal(ranked.length, 18);
  assert.equal(ranked[0].rank, 1);
  assert.ok(ranked[0].cost.monthly <= ranked[1].cost.monthly);
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateModelCost, compareModels, formatUSD } from '../src/calculator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://tokenledger.otiumlabs-dev.workers.dev').replace(/\/+$/, '');

const modelsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models.json'), 'utf8'));
const useCasesData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/use-cases.json'), 'utf8'));
const models = modelsData.models;
const useCases = useCasesData.useCases;

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function writeOut(relPath, content) {
  const full = path.join(DIST, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function selectComparisonPairs(allModels) {
  const pairs = [];
  const seen = new Set();

  // Cross-provider pairs across flagship/balanced/budget/reasoning tiers for strong Programmatic SEO coverage
  for (let i = 0; i < allModels.length; i++) {
    for (let j = i + 1; j < allModels.length; j++) {
      const a = allModels[i];
      const b = allModels[j];
      const crossProvider = a.provider !== b.provider;
      const sameTier = a.tier === b.tier;
      const flagshipOrBalanced =
        ['flagship', 'balanced', 'reasoning'].includes(a.tier) &&
        ['flagship', 'balanced', 'reasoning'].includes(b.tier);
      const budgetCross =
        (a.tier === 'budget' || b.tier === 'budget') &&
        (a.tier === 'budget' || b.tier === 'budget') &&
        (a.tier === 'balanced' || b.tier === 'balanced' || sameTier);

      if (crossProvider && (sameTier || flagshipOrBalanced || budgetCross)) {
        const key = `${a.slug}-vs-${b.slug}`;
        if (!seen.has(key)) {
          seen.add(key);
          pairs.push([a, b]);
        }
      }
    }
  }

  // Add key popular intra-provider and cross-tier matchups up to ~75 pages
  const bonusSlugs = [
    ['gpt-5', 'gpt-4-1'],
    ['gpt-5', 'gpt-4o'],
    ['gpt-5', 'claude-sonnet-5-5'],
    ['gpt-5', 'gemini-3-8-flash'],
    ['claude-opus-5-5', 'claude-sonnet-5-5'],
    ['claude-sonnet-5-5', 'claude-haiku-5-5'],
    ['gemini-3-1-pro', 'gemini-3-8-flash'],
    ['gpt-4-1-mini', 'gemini-3-8-flash'],
    ['gpt-4-1-mini', 'claude-haiku-5-5'],
    ['o3', 'o4-mini'],
    ['gpt-5-nano', 'gemini-2-5-flash'],
    ['gpt-5-nano', 'deepseek-v4-flash'],
    ['claude-sonnet-5-5', 'deepseek-v4-pro'],
    ['gpt-5', 'deepseek-v4-pro'],
    ['gemini-3-1-pro', 'claude-sonnet-5-5'],
    ['gpt-4-1', 'claude-sonnet-5-5']
  ];
  const bySlug = new Map(allModels.map((m) => [m.slug, m]));
  for (const [sa, sb] of bonusSlugs) {
    const a = bySlug.get(sa);
    const b = bySlug.get(sb);
    if (!a || !b) continue;
    const key = `${a.slug}-vs-${b.slug}`;
    const rev = `${b.slug}-vs-${a.slug}`;
    if (!seen.has(key) && !seen.has(rev)) {
      seen.add(key);
      pairs.push([a, b]);
    }
  }

  return pairs;
}

function renderCalculatorBlock(defaults, primaryModel, comparePair) {
  const providers = [...new Set(models.map((m) => m.provider))];
  const providerTabsHtml = [
    '<button type="button" class="tab-btn active" data-provider="all">All</button>',
    ...providers.map(
      (p) => `<button type="button" class="tab-btn" data-provider="${esc(p)}">${esc(p)}</button>`
    )
  ].join('\n          ');

  const presetButtons = useCases
    .map(
      (uc) => `<button type="button" class="btn btn-sm preset-btn"
        data-slug="${esc(uc.slug)}"
        data-in="${uc.inputTokens}"
        data-out="${uc.outputTokens}"
        data-req="${uc.requestsPerDay}"
        data-cache="${uc.cacheHitRate}"
        data-batch="${uc.useBatch ? '1' : '0'}">${esc(uc.name)}</button>`
    )
    .join('\n');

  const statPrimaryCard = primaryModel
    ? `<div class="stat-card highlight">
        <div class="stat-label">${esc(primaryModel.name)} Monthly</div>
        <div class="stat-value" id="tl-stat-primary">$0.00</div>
        <div class="stat-sub" id="tl-stat-primary-sub">Calculating...</div>
      </div>`
    : '';

  const vsBanner = comparePair
    ? `<div class="vs-grid">
        <div class="stat-card">
          <div class="stat-label">${esc(comparePair[0].name)} Monthly</div>
          <div class="stat-value" id="tl-vs-a-cost">$0.00</div>
          <div class="stat-sub">$${comparePair[0].input}/1M in · $${comparePair[0].output}/1M out</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">${esc(comparePair[1].name)} Monthly</div>
          <div class="stat-value" id="tl-vs-b-cost">$0.00</div>
          <div class="stat-sub">$${comparePair[1].input}/1M in · $${comparePair[1].output}/1M out</div>
        </div>
        <div class="stat-card highlight">
          <div class="stat-label">Cost Winner</div>
          <div class="stat-value" id="tl-vs-winner" style="font-size:1.1rem;line-height:1.35;">Comparing...</div>
          <div class="stat-sub">Updates live with caching &amp; batch toggles</div>
        </div>
      </div>`
    : '';

  return `
    ${vsBanner}
    <section class="summary-cards">
      ${statPrimaryCard}
      <div class="stat-card highlight">
        <div class="stat-label">Lowest Monthly Cost</div>
        <div class="stat-value" id="tl-stat-cheapest">$0.00</div>
        <div class="stat-sub" id="tl-stat-cheapest-sub">Calculating...</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Monthly Token Volume</div>
        <div class="stat-value" id="tl-stat-tokens">0.0M</div>
        <div class="stat-sub" id="tl-stat-tokens-sub">Across 30 days</div>
      </div>
    </section>

    <section class="card" aria-label="AI API Cost Calculator">
      <div class="presets-bar">
        ${presetButtons}
      </div>

      <div class="calc-grid">
        <div class="field">
          <label for="tl-input-tokens"><span>Input Tokens / Request</span></label>
          <input id="tl-input-tokens" type="number" min="0" step="100" value="${defaults.inputTokens}">
        </div>
        <div class="field">
          <label for="tl-output-tokens"><span>Output Tokens / Request</span></label>
          <input id="tl-output-tokens" type="number" min="0" step="50" value="${defaults.outputTokens}">
        </div>
        <div class="field">
          <label for="tl-requests-day"><span>Requests / Day</span></label>
          <input id="tl-requests-day" type="number" min="0" step="50" value="${defaults.requestsPerDay}">
        </div>
        <div class="field">
          <label for="tl-cache-rate"><span>Prompt Cache Hit Rate</span><strong id="tl-cache-val">${defaults.cacheHitRate}%</strong></label>
          <input id="tl-cache-rate" type="range" min="0" max="95" step="5" value="${defaults.cacheHitRate}">
        </div>
      </div>

      <div class="toggles-row">
        <div style="display:flex;flex-wrap:wrap;gap:16px;">
          <label class="checkbox-label">
            <input id="tl-use-batch" type="checkbox" ${defaults.useBatch ? 'checked' : ''}>
            <span>Apply Batch API (-50% on supported models)</span>
          </label>
          <label class="checkbox-label">
            <input id="tl-use-offpeak" type="checkbox" ${defaults.useOffPeak ? 'checked' : ''}>
            <span>DeepSeek Off-Peak UTC (-50%)</span>
          </label>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="tl-toggle-estimator" class="btn btn-sm">Paste Prompt to Count Tokens</button>
          <button type="button" id="tl-copy-md-btn" class="btn btn-sm">Copy Markdown Table</button>
          <button type="button" id="tl-dl-csv-btn" class="btn btn-sm">Download CSV</button>
          <button type="button" id="tl-share-btn" class="btn btn-sm">Copy Share Link</button>
        </div>
      </div>

      <div id="tl-estimator-wrap" class="estimator-box" hidden>
        <label for="tl-estimator-text" style="display:block;font-size:0.85rem;color:var(--muted);margin-bottom:6px;">
          Paste sample prompt or code to auto-fill Input Tokens (100% local in browser):
        </label>
        <textarea id="tl-estimator-text" placeholder="Paste system prompt, RAG context, or JSON payload here..."></textarea>
        <div id="tl-estimator-count" style="font-size:0.82rem;color:var(--cyan);margin-top:6px;">0 estimated input tokens</div>
      </div>
    </section>

    <section class="pro-bar">
      <div>
        <strong>Need CSV budget exports, multi-step agent pipelines, or API price alerts?</strong>
        <div style="font-size:0.85rem;color:var(--muted);">Export CFO-ready cost tables and lock team margin estimates in one click.</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" data-pro-trigger="CSV Budget Sheet Export">Export CSV Budget</button>
        <button type="button" class="btn btn-sm" data-pro-trigger="Multi-Agent Pipeline Planner">Save Agent Pipeline</button>
      </div>
    </section>

    <section class="card">
      <div class="filter-tabs">
        <h2 style="margin:0;font-size:1.15rem;">Live Monthly Cost Comparison (${models.length} Models)</h2>
        <div class="tab-group" role="tablist" aria-label="Filter by provider">
          ${providerTabsHtml}
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Model</th>
              <th>Input / Cached (1M)</th>
              <th>Output (1M)</th>
              <th>Per Request</th>
              <th>Monthly (30d)</th>
              <th>Yearly</th>
              <th>vs Cheapest</th>
            </tr>
          </thead>
          <tbody id="tl-table-body"></tbody>
        </table>
      </div>
    </section>

    <section class="card" aria-label="More Zero-Server Tools by Otium Labs">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <h2 style="margin:0;font-size:1.1rem;">More Zero-Server Tools by Otium Labs</h2>
        <span class="pill">100% Local · Chrome &amp; Firefox</span>
      </div>
      <div class="vs-grid" style="margin-bottom:0;">
        <a class="link-card" href="https://chatvault-site.pages.dev/?utm_source=tokenledger&amp;utm_medium=inline" target="_blank" rel="noopener noreferrer">
          <div class="link-card-title">ChatVault — AI Chat to Markdown &amp; Obsidian <span class="badge badge-cheapest">Extension</span></div>
          <div class="link-card-sub">Export ChatGPT, Claude, and Gemini threads to clean Markdown, Obsidian YAML (direct app send), code blocks, or JSON locally.</div>
        </a>
        <a class="link-card" href="https://blurshield-site.pages.dev/?utm_source=tokenledger&amp;utm_medium=inline" target="_blank" rel="noopener noreferrer">
          <div class="link-card-title">BlurShield — Auto-Blur Keys &amp; Revenue on Screen Shares <span class="badge badge-provider">Extension</span></div>
          <div class="link-card-sub">One-click local blur for API keys, client emails, balances, and card numbers before Zoom, Meet, Loom, or screenshots.</div>
        </a>
      </div>
    </section>
  `;
}

function renderLayout({ title, description, canonicalPath, jsonLd, pageContext, breadcrumbsHtml, bodyHtml }) {
  const canonicalUrl = `${SITE_URL}${canonicalPath}`;
  const ldScripts = (Array.isArray(jsonLd) ? jsonLd : [jsonLd])
    .filter(Boolean)
    .map((item) => `<script type="application/ld+json">${JSON.stringify(item)}</script>`)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="google-site-verification" content="ShnRdrwGtYOufpUIGh8JhV9mf9geJQOE7dcV7zrFbfs">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(canonicalUrl)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${esc(canonicalUrl)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="stylesheet" href="/styles.css">
  ${ldScripts}
</head>
<body>
  <header class="site-header">
    <div class="container nav-inner">
      <a class="brand" href="/">
        <span class="brand-badge">TL</span>
        <span>TokenLedger</span>
      </a>
      <nav class="nav-links" aria-label="Primary navigation">
        <a href="/#calculator">Calculator</a>
        <a href="/models/gpt-5/">Models</a>
        <a href="/compare/gpt-5-vs-claude-sonnet-5-5/">Compare</a>
        <a href="/use-cases/coding-agent/">Use Cases</a>
        <a href="/pricing.json">JSON Feed</a>
      </nav>
    </div>
  </header>

  <main class="container" id="calculator">
    ${breadcrumbsHtml ? `<div class="hero" style="padding-bottom:6px;"><div class="breadcrumbs">${breadcrumbsHtml}</div></div>` : ''}
    ${bodyHtml}
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div>
        <strong>TokenLedger</strong> by Otium Labs · Pricing dataset verified ${esc(modelsData.updatedAt)} · 100% client-side calculation.
      </div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;">
        <a href="/privacy/">Privacy</a>
        <a href="/pricing.json">pricing.json</a>
        <a href="/sitemap.xml">sitemap.xml</a>
        <a href="mailto:otiumlabs.dev@gmail.com">otiumlabs.dev@gmail.com</a>
      </div>
    </div>
  </footer>

  <button id="pm-insights-btn" type="button" class="pm-fab" aria-label="Open PM Insights">📊</button>

  <div id="pro-modal" class="modal-backdrop" hidden>
    <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="pro-modal-title">
      <div class="modal-header">
        <h2 id="pro-modal-title">Export Budget &amp; AI Developer Suite</h2>
        <button id="pro-modal-close" type="button" class="btn btn-sm">Close</button>
      </div>
      <p style="color:var(--muted);margin-top:0;">
        Selected action: <strong id="pro-feature-name" style="color:var(--text);">CSV Budget Export</strong>
      </p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
        <button id="pro-dl-csv-btn" type="button" class="btn btn-primary">Download CSV Budget Now (Free)</button>
        <a class="btn" href="/pricing.json">Download pricing.json</a>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:14px;">
        <div style="font-size:0.82rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:10px;">
          Built by Otium Labs — Zero-Server Companion Extensions
        </div>
        <div style="display:grid;gap:10px;">
          <a class="link-card" href="https://chatvault-site.pages.dev/?utm_source=tokenledger&amp;utm_medium=modal" target="_blank" rel="noopener noreferrer">
            <div class="link-card-title">ChatVault Pro — Obsidian &amp; Markdown Exporter</div>
            <div class="link-card-sub">Save ChatGPT, Claude &amp; Gemini threads directly to Obsidian YAML, code blocks, or JSON. Free trial + one-time lifetime option.</div>
          </a>
          <a class="link-card" href="https://blurshield-site.pages.dev/?utm_source=tokenledger&amp;utm_medium=modal" target="_blank" rel="noopener noreferrer">
            <div class="link-card-title">BlurShield Pro — Screen-Share Privacy Guard</div>
            <div class="link-card-sub">Auto-blur API keys, emails, and revenue figures locally before Loom, Zoom, or screenshots. Free trial + one-time lifetime option.</div>
          </a>
        </div>
      </div>
    </div>
  </div>

  <div id="pm-modal" class="modal-backdrop" hidden>
    <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="pm-modal-title">
      <div class="modal-header">
        <h2 id="pm-modal-title">PM Insights (Local Browser Telemetry)</h2>
        <button id="pm-modal-close" type="button" class="btn btn-sm">Close</button>
      </div>
      <div id="pm-stats-body"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
        <button id="pm-export-btn" type="button" class="btn btn-primary btn-sm">Export JSON</button>
        <button id="pm-reset-btn" type="button" class="btn btn-sm">Reset Local Stats</button>
      </div>
    </div>
  </div>

  <script id="tl-context" type="application/json">${JSON.stringify(pageContext)}</script>
  <script>window.__TOKENLEDGER_MODELS__ = ${JSON.stringify(models)};</script>
  <script type="module" src="/app.js"></script>
</body>
</html>`;
}

function build() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // Copy static runtime assets
  fs.copyFileSync(path.join(ROOT, 'src/assets/styles.css'), path.join(DIST, 'styles.css'));
  fs.copyFileSync(path.join(ROOT, 'src/assets/app.js'), path.join(DIST, 'app.js'));
  fs.copyFileSync(path.join(ROOT, 'src/calculator.mjs'), path.join(DIST, 'calculator.mjs'));

  writeOut('pricing.json', JSON.stringify(modelsData, null, 2));
  writeOut(
    'robots.txt',
    `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`
  );
  writeOut(
    '_headers',
    `/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n`
  );

  const pairs = selectComparisonPairs(models);
  const sitemapPaths = ['/'];

  // 1. Home page
  const homeDefaults = { inputTokens: 4000, outputTokens: 800, requestsPerDay: 1000, cacheHitRate: 30, useBatch: false, useOffPeak: false };
  const popularPairsHtml = pairs
    .slice(0, 18)
    .map(
      ([a, b]) => `<a class="link-card" href="/compare/${esc(a.slug)}-vs-${esc(b.slug)}/">
        <div class="link-card-title">${esc(a.name)} vs ${esc(b.name)}</div>
        <div class="link-card-sub">$${a.input}/$${a.output} vs $${b.input}/$${b.output} per 1M</div>
      </a>`
    )
    .join('\n');

  const modelCardsHtml = models
    .map(
      (m) => `<a class="link-card" href="/models/${esc(m.slug)}/">
        <div class="link-card-title">${esc(m.name)} <span class="badge badge-provider">${esc(m.provider)}</span></div>
        <div class="link-card-sub">In $${m.input} · Cache $${m.cachedInput} · Out $${m.output}</div>
      </a>`
    )
    .join('\n');

  const useCaseCardsHtml = useCases
    .map(
      (uc) => `<a class="link-card" href="/use-cases/${esc(uc.slug)}/">
        <div class="link-card-title">${esc(uc.name)}</div>
        <div class="link-card-sub">${uc.inputTokens.toLocaleString()} in · ${uc.outputTokens.toLocaleString()} out · ${uc.requestsPerDay.toLocaleString()} req/day</div>
      </a>`
    )
    .join('\n');

  const homeHtml = renderLayout({
    title: 'TokenLedger — AI API Cost & Token Pricing Calculator (30+ Models: OpenAI, Claude, Gemini, DeepSeek, Grok, Llama)',
    description:
      `Compare real-time AI API costs across ${models.length} frontier and budget models including GPT-5, Claude Sonnet 5.5, Gemini 3.1 Pro, DeepSeek V4, Grok 4, Mistral, Llama 4, and Qwen3 with prompt caching & Batch API discounts.`,
    canonicalPath: '/',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'TokenLedger AI API Cost Calculator',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Any',
      url: SITE_URL,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
    },
    pageContext: { pageType: 'home', defaults: homeDefaults },
    bodyHtml: `
      <section class="hero">
        <h1>AI API Cost &amp; Token Pricing Calculator</h1>
        <p class="hero-sub">
          Simulate monthly LLM spend across ${models.length} OpenAI, Anthropic, Google Gemini, DeepSeek, xAI Grok, Mistral, Meta Llama, and Qwen models—complete with Prompt Caching, Batch API 50% discounts, and long-context pricing cliffs.
        </p>
        <div class="meta-pills">
          <span class="pill pill-accent">${models.length} Models Verified ${esc(modelsData.updatedAt)}</span>
          <span class="pill">${pairs.length} Head-to-Head Comparisons</span>
          <span class="pill">Zero Signup · 100% Client-Side</span>
        </div>
      </section>
      ${renderCalculatorBlock(homeDefaults, null, null)}
      <section class="card">
        <h2 style="margin-top:0;">Popular Model-vs-Model Cost Comparisons</h2>
        <div class="link-grid">${popularPairsHtml}</div>
      </section>
      <section class="card">
        <h2 style="margin-top:0;">Workload Use-Case Simulators</h2>
        <div class="link-grid">${useCaseCardsHtml}</div>
      </section>
      <section class="card">
        <h2 style="margin-top:0;">Individual Model Pricing Calculators</h2>
        <div class="link-grid">${modelCardsHtml}</div>
      </section>
    `
  });
  writeOut('index.html', homeHtml);

  // 2. Model detail pages
  for (const model of models) {
    const rel = `/models/${model.slug}/`;
    sitemapPaths.push(rel);
    const tierSamples = [100_000, 1_000_000, 10_000_000].map((toks) => {
      const c = calculateModelCost(model, {
        inputTokens: Math.round(toks * 0.8),
        outputTokens: Math.round(toks * 0.2),
        requestsPerDay: 1,
        cacheHitRate: 0
      });
      return `<tr><td class="mono">${(toks / 1_000_000).toFixed(1)}M tokens (80/20 split)</td><td class="mono">${formatUSD(c.perRequest)}</td><td class="mono">${formatUSD(c.perRequest * 0.5)} (Batch)</td></tr>`;
    }).join('');

    const relatedCompareLinks = pairs
      .filter(([a, b]) => a.slug === model.slug || b.slug === model.slug)
      .slice(0, 8)
      .map(([a, b]) => `<a class="link-card" href="/compare/${esc(a.slug)}-vs-${esc(b.slug)}/">
        <div class="link-card-title">${esc(a.name)} vs ${esc(b.name)}</div>
        <div class="link-card-sub">Side-by-side cost breakdown</div>
      </a>`)
      .join('\n');

    const html = renderLayout({
      title: `${model.name} API Pricing Calculator (${model.provider}) — TokenLedger`,
      description: `Calculate ${model.name} API costs ($${model.input}/1M input, $${model.cachedInput}/1M cached, $${model.output}/1M output). Compare against ${models.length - 1} competing LLMs.`,
      canonicalPath: rel,
      breadcrumbsHtml: `<a href="/">Home</a> / <a href="/models/${esc(model.slug)}/">${esc(model.name)}</a>`,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: `${model.name} API Pricing Calculator`,
          applicationCategory: 'DeveloperApplication',
          operatingSystem: 'Any',
          url: `${SITE_URL}${rel}`
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: `How much does ${model.name} API cost per 1 million tokens?`,
              acceptedAnswer: {
                '@type': 'Answer',
                text: `${model.name} costs $${model.input} per 1M input tokens ($${model.cachedInput} cached) and $${model.output} per 1M output tokens.`
              }
            },
            {
              '@type': 'Question',
              name: `What is the context window of ${model.name}?`,
              acceptedAnswer: {
                '@type': 'Answer',
                text: `${model.name} supports up to ${model.context.toLocaleString()} tokens of context.`
              }
            }
          ]
        }
      ],
      pageContext: { pageType: 'model', primarySlug: model.slug, defaults: homeDefaults },
      bodyHtml: `
        <section class="hero" style="padding-top:10px;">
          <h1>${esc(model.name)} API Cost &amp; Token Calculator</h1>
          <p class="hero-sub">${esc(model.summary)}</p>
          <div class="meta-pills">
            <span class="pill pill-accent">${esc(model.provider)}</span>
            <span class="pill">Context: ${model.context.toLocaleString()} tokens</span>
            <span class="pill">Input: $${model.input}/1M</span>
            <span class="pill">Cached: $${model.cachedInput}/1M</span>
            <span class="pill">Output: $${model.output}/1M</span>
          </div>
        </section>
        ${renderCalculatorBlock(homeDefaults, model, null)}
        <section class="card">
          <h2 style="margin-top:0;">${esc(model.name)} Volume Cost Quick Reference</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Monthly Volume</th><th>Standard Rate</th><th>Batch / Discounted</th></tr></thead>
              <tbody>${tierSamples}</tbody>
            </table>
          </div>
          <p style="margin-bottom:0;color:var(--muted);font-size:0.88rem;">
            Best for: ${model.bestFor.map((x) => `<span class="badge">${esc(x)}</span>`).join(' ')}
          </p>
        </section>
        <section class="card">
          <h2 style="margin-top:0;">Compare ${esc(model.name)} Against Other Models</h2>
          <div class="link-grid">${relatedCompareLinks}</div>
        </section>
      `
    });
    writeOut(`models/${model.slug}/index.html`, html);
  }

  // 3. Comparison pages
  for (const [a, b] of pairs) {
    const slug = `${a.slug}-vs-${b.slug}`;
    const rel = `/compare/${slug}/`;
    sitemapPaths.push(rel);
    const baseline = compareModels(a, b, homeDefaults);
    const cheaper = baseline.cheaperSlug === a.slug ? a : b;

    const otherPairsHtml = pairs
      .filter(([x, y]) => `${x.slug}-vs-${y.slug}` !== slug && (x.slug === a.slug || y.slug === b.slug || x.slug === b.slug || y.slug === a.slug))
      .slice(0, 6)
      .map(([x, y]) => `<a class="link-card" href="/compare/${esc(x.slug)}-vs-${esc(y.slug)}/">
        <div class="link-card-title">${esc(x.name)} vs ${esc(y.name)}</div>
        <div class="link-card-sub">${esc(x.provider)} vs ${esc(y.provider)}</div>
      </a>`)
      .join('\n');

    const html = renderLayout({
      title: `${a.name} vs ${b.name} API Cost Comparison (2026) — TokenLedger`,
      description: `Compare ${a.name} ($${a.input}/$${a.output}) vs ${b.name} ($${b.input}/$${b.output}) per 1M tokens. Simulate prompt caching, batch API, and monthly spend.`,
      canonicalPath: rel,
      breadcrumbsHtml: `<a href="/">Home</a> / <a href="/models/${esc(a.slug)}/">${esc(a.name)}</a> vs <a href="/models/${esc(b.slug)}/">${esc(b.name)}</a>`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: `Which is cheaper: ${a.name} or ${b.name}?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `For a standard 4K input / 800 output workload, ${cheaper.name} is ${baseline.savingsPercent.toFixed(1)}% cheaper, saving ${formatUSD(baseline.monthlySavings)} per month at 1,000 requests/day.`
            }
          }
        ]
      },
      pageContext: { pageType: 'compare', compareA: a.slug, compareB: b.slug, defaults: homeDefaults },
      bodyHtml: `
        <section class="hero" style="padding-top:10px;">
          <h1>${esc(a.name)} vs ${esc(b.name)} API Cost Calculator</h1>
          <p class="hero-sub">
            Direct token-by-token price comparison between <strong>${esc(a.name)}</strong> (${esc(a.provider)}) and <strong>${esc(b.name)}</strong> (${esc(b.provider)}), including prompt cache reads and batch discounts.
          </p>
        </section>
        ${renderCalculatorBlock(homeDefaults, null, [a, b])}
        <section class="card">
          <h2 style="margin-top:0;">Key Pricing Differences</h2>
          <div class="faq-item">
            <h3>Which model is cheaper on default RAG / chat traffic?</h3>
            <p>${esc(cheaper.name)} saves ${formatUSD(baseline.monthlySavings)}/month (${baseline.savingsPercent.toFixed(1)}% lower spend) on 1,000 daily requests (4K input / 800 output, 30% cached).</p>
          </div>
          <div class="faq-item">
            <h3>How do Prompt Cache rates compare?</h3>
            <p>${esc(a.name)} bills cached input at $${a.cachedInput}/1M tokens vs ${esc(b.name)} at $${b.cachedInput}/1M tokens.</p>
          </div>
        </section>
        <section class="card">
          <h2 style="margin-top:0;">Related Model Matchups</h2>
          <div class="link-grid">${otherPairsHtml}</div>
        </section>
      `
    });
    writeOut(`compare/${slug}/index.html`, html);
  }

  // 4. Use case pages
  for (const uc of useCases) {
    const rel = `/use-cases/${uc.slug}/`;
    sitemapPaths.push(rel);
    const tipsHtml = uc.tips.map((t) => `<li style="margin-bottom:8px;">${esc(t)}</li>`).join('');
    const html = renderLayout({
      title: `${uc.title} — TokenLedger`,
      description: uc.description,
      canonicalPath: rel,
      breadcrumbsHtml: `<a href="/">Home</a> / Use Cases / ${esc(uc.name)}`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: uc.title,
        applicationCategory: 'DeveloperApplication',
        url: `${SITE_URL}${rel}`
      },
      pageContext: {
        pageType: 'use-case',
        useCaseSlug: uc.slug,
        defaults: {
          inputTokens: uc.inputTokens,
          outputTokens: uc.outputTokens,
          requestsPerDay: uc.requestsPerDay,
          cacheHitRate: uc.cacheHitRate,
          useBatch: uc.useBatch,
          useOffPeak: uc.useOffPeak
        }
      },
      bodyHtml: `
        <section class="hero" style="padding-top:10px;">
          <h1>${esc(uc.title)}</h1>
          <p class="hero-sub">${esc(uc.description)}</p>
        </section>
        ${renderCalculatorBlock(uc, null, null)}
        <section class="card">
          <h2 style="margin-top:0;">Cost Optimization Checklist for ${esc(uc.name)}</h2>
          <ul style="color:var(--muted);padding-left:20px;margin-bottom:0;">${tipsHtml}</ul>
        </section>
      `
    });
    writeOut(`use-cases/${uc.slug}/index.html`, html);
  }

  // 5. Privacy page
  const privacyHtml = renderLayout({
    title: 'Privacy Policy — TokenLedger by Otium Labs',
    description: 'TokenLedger runs 100% locally in your browser with zero prompt storage or server-side tracking.',
    canonicalPath: '/privacy/',
    breadcrumbsHtml: `<a href="/">Home</a> / Privacy`,
    jsonLd: null,
    pageContext: { pageType: 'privacy', defaults: homeDefaults },
    bodyHtml: `
      <section class="hero" style="padding-top:10px;">
        <h1>Privacy Policy</h1>
        <p class="hero-sub">TokenLedger is built by Otium Labs with a strict local-first architecture.</p>
      </section>
      <section class="card">
        <p><strong>Zero Prompt Transmission:</strong> Any sample prompt or code pasted into the Token Estimator is processed exclusively inside your browser memory. Nothing is sent to external APIs or stored on our servers.</p>
        <p><strong>Local Telemetry Only:</strong> Aggregate UI interaction counters (accessible via the 📊 button) are stored only in your own browser <code>localStorage</code>.</p>
        <p style="margin-bottom:0;"><strong>Contact:</strong> <a href="mailto:otiumlabs.dev@gmail.com">otiumlabs.dev@gmail.com</a></p>
      </section>
    `
  });
  writeOut('privacy/index.html', privacyHtml);
  writeOut('privacy.html', privacyHtml);
  sitemapPaths.push('/privacy/');

  // 6. Sitemap
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapPaths.map((p) => `  <url><loc>${esc(SITE_URL + p)}</loc><lastmod>${modelsData.updatedAt}</lastmod></url>`).join('\n')}
</urlset>
`;
  writeOut('sitemap.xml', sitemapXml);

  console.log(`Built TokenLedger static site: ${sitemapPaths.length} pages (${models.length} models, ${pairs.length} comparisons, ${useCases.length} use cases).`);
}

build();

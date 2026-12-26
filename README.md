# TokenLedger — AI API Cost Calculator & LLM Pricing Comparisons

Compare real-world API costs across **30 leading LLM models** (OpenAI, Anthropic, Google Gemini, DeepSeek, xAI Grok, Mistral, Meta Llama 4, Qwen3) with **263 head-to-head pricing comparisons** (**301 static pages**), **6 workload presets**, and an interactive token & prompt-cache cost estimator.

- **Live Web App**: [https://tokenledger.otiumlabs-dev.workers.dev/](https://tokenledger.otiumlabs-dev.workers.dev/)
- **Machine-Readable Pricing JSON**: [`/pricing.json`](https://tokenledger.otiumlabs-dev.workers.dev/pricing.json)
- **Privacy Policy**: [https://tokenledger.otiumlabs-dev.workers.dev/privacy](https://tokenledger.otiumlabs-dev.workers.dev/privacy)

---

## Features

- **Interactive Token & Cache Estimator**: Model monthly and per-run API spend across input tokens, output tokens, cached input read ratios, long-context tiers, and batch discounts.
- **30 Individual Model Pricing Pages**: Dedicated cost breakdowns across OpenAI, Anthropic Claude, Google Gemini, DeepSeek, xAI Grok, Mistral, Meta Llama 4, and Qwen3.
- **263 Head-to-Head Comparisons (`/compare/*`)**: Side-by-side monthly cost diffs and break-even ratios between popular models (301 static pages total).
- **6 Workload Presets (`/use-cases/*`)**: Ready-to-tune estimates for coding agents, RAG pipelines, customer support bots, document extraction, and high-volume classification.
- **1-Click Copy Markdown Table & Instant Client-Side CSV Export**: Drop comparison tables straight into PRs, RFCs, or Obsidian notes, or export spreadsheets locally.
- **100% Static & Local Calculation**: Zero server tracking; runs in the browser with sub-second response times.

---

## Related Local Tools by Otium Labs

- **[ChatVault](https://chatvault-site.pages.dev/)** — Export ChatGPT, Claude & Gemini threads to clean Markdown, Obsidian YAML (`obsidian://new`), code blocks, or JSON locally (Chrome & Firefox).
- **[BlurShield](https://blurshield-site.pages.dev/)** — 1-click auto-blur for emails, revenue figures, and API keys before screen sharing (Chrome & Firefox).

---

## Local Development & Verification

```bash
npm install
npm run build
npm run test:unit
npm run test:e2e
```

---

Independent tool by **Otium Labs**. Not affiliated with OpenAI, Anthropic, Google, DeepSeek, xAI, Mistral, Meta, or Qwen.

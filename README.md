# TokenLedger — AI API Cost Calculator & LLM Pricing Comparisons

Compare real-world API costs across **18+ leading LLM models** with **86 head-to-head pricing comparisons**, **6 workload presets**, and an interactive token & prompt-cache cost estimator.

- **Live Web App**: [https://tokenledger.otiumlabs-dev.workers.dev/](https://tokenledger.otiumlabs-dev.workers.dev/)
- **Machine-Readable Pricing JSON**: [`/pricing.json`](https://tokenledger.otiumlabs-dev.workers.dev/pricing.json)
- **Privacy Policy**: [https://tokenledger.otiumlabs-dev.workers.dev/privacy](https://tokenledger.otiumlabs-dev.workers.dev/privacy)

---

## Features

- **Interactive Token & Cache Estimator**: Model monthly and per-run API spend across input tokens, output tokens, cached input read ratios, and batch discounts.
- **18+ Individual Model Pricing Pages**: Dedicated cost breakdowns for OpenAI, Anthropic Claude, Google Gemini, DeepSeek, and more.
- **86 Head-to-Head Comparisons (`/compare/*`)**: Side-by-side monthly cost diffs and break-even ratios between popular models.
- **6 Workload Presets (`/use-cases/*`)**: Ready-to-tune estimates for coding agents, RAG pipelines, customer support bots, document extraction, and high-volume classification.
- **100% Static & Local Calculation**: Zero server tracking; runs in the browser with sub-second response times.

---

## Local Development & Verification

```bash
npm install
npm run build
npm run test:unit
npm run test:e2e
```

---

Built by **Otium Labs**.

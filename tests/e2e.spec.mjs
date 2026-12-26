import { test, expect } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '../dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

let server;

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    let target = path.join(DIST, cleanUrl === '/' ? 'index.html' : cleanUrl);
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
      target = path.join(target, 'index.html');
    }
    if (!fs.existsSync(target)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(target);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(target).pipe(res);
  });
  await new Promise((resolve) => server.listen(4173, '127.0.0.1', resolve));
});

test.afterAll(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Desktop: home page calculates costs, filters providers, opens Pro & PM modals with zero console errors', async ({ page }) => {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  await expect(page.locator('h1')).toContainText('AI API Cost');
  await expect(page.locator('#tl-table-body tr')).toHaveCount(30);
  await expect(page.locator('#tl-copy-md-btn')).toBeVisible();
  await expect(page.locator('#tl-dl-csv-btn')).toBeVisible();
  await expect(page.locator('a[href*="chatvault-site.pages.dev"]').first()).toBeVisible();
  await expect(page.locator('a[href*="blurshield-site.pages.dev"]').first()).toBeVisible();

  const initialCheapest = await page.locator('#tl-stat-cheapest').textContent();

  // Click Coding Agent preset -> updates numbers and URL
  await page.locator('.preset-btn[data-slug="coding-agent"]').click();
  await expect(page).toHaveURL(/in=24000/);
  const updatedCheapest = await page.locator('#tl-stat-cheapest').textContent();
  expect(updatedCheapest).not.toBe(initialCheapest);

  // Toggle Batch API
  await page.locator('#tl-use-batch').check();
  await expect(page).toHaveURL(/batch=1/);

  // Filter by provider
  await page.locator('.tab-btn[data-provider="Anthropic"]').click();
  await expect(page.locator('#tl-table-body tr')).toHaveCount(4);

  // Open Pro modal
  await page.locator('[data-pro-trigger="CSV Budget Sheet Export"]').click();
  await expect(page.locator('#pro-modal')).toBeVisible();
  await page.locator('#pro-modal-close').click();
  await expect(page.locator('#pro-modal')).toBeHidden();

  // Open PM Insights modal and verify recorded events
  await page.locator('#pm-insights-btn').click();
  await expect(page.locator('#pm-modal')).toBeVisible();
  await expect(page.locator('#pm-stats-body')).toContainText('pro_cta_click');
  await page.locator('#pm-modal-close').click();

  expect(errors).toEqual([]);
});

test('Programmatic SEO routes: model page, compare page, use-case page, and sitemap.xml', async ({ page, request }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 390, height: 844 });

  // Model page
  await page.goto('/models/gpt-5/');
  await expect(page.locator('h1')).toContainText('GPT-5');
  await expect(page.locator('#tl-stat-primary')).toContainText('$');

  // Compare page
  await page.goto('/compare/gpt-5-vs-claude-sonnet-5-5/');
  await expect(page.locator('h1')).toContainText('GPT-5 vs Claude Sonnet 5.5');
  await expect(page.locator('#tl-vs-winner')).toContainText('saves');

  // Use case page
  await page.goto('/use-cases/coding-agent/');
  await expect(page.locator('h1')).toContainText('AI Coding Agent');
  await expect(page.locator('#tl-input-tokens')).toHaveValue('24000');

  // Sitemap & pricing.json
  const sitemapRes = await request.get('/sitemap.xml');
  expect(sitemapRes.status()).toBe(200);
  const sitemapText = await sitemapRes.text();
  expect(sitemapText).toContain('/models/gpt-5/');
  expect(sitemapText).toContain('/compare/gpt-5-vs-claude-sonnet-5-5/');

  const pricingRes = await request.get('/pricing.json');
  expect(pricingRes.status()).toBe(200);
  const pricingJson = await pricingRes.json();
  expect(pricingJson.models.length).toBe(30);

  expect(errors).toEqual([]);
});

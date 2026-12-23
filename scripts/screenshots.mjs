// One-off: regenerate report/audit screenshots without creating tickets.
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const playwrightRequire = process.env.PLAYWRIGHT_PATH
  ? createRequire(`${process.env.PLAYWRIGHT_PATH}/playwright/index.js`)
  : createRequire(import.meta.url);
const { chromium } = playwrightRequire('playwright');

const BASE = process.env.MOLNOS_URL ?? 'http://127.0.0.1:3310';
const CALLBACK = `${BASE}/sites/projects/helpdesk-site/auth-callback.html`;
const SINK = process.env.SMTP_SINK_LOG;
const qpDecode = (s) =>
  s.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const latestTokenFor = (email) => {
  const decoded = qpDecode(readFileSync(SINK, 'utf8'));
  const re = /token=([0-9a-f]+)[^\s"']*email=([^&\s"'>]+)/g;
  let match; let latest = null;
  while ((match = re.exec(decoded))) {
    if (decodeURIComponent(match[2]).toLowerCase() === email.toLowerCase()) latest = match[1];
  }
  return latest;
};
const admin = process.env.ADMIN ?? 'helpdesk@example.com';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 940 } });
const page = await ctx.newPage();
await page.goto(`${BASE}/sites/projects/helpdesk-site/index.html`, { waitUntil: 'networkidle' });
await page.fill('#signin-email', admin);
await page.click('#signin-submit');
await page.waitForTimeout(1500);
const token = latestTokenFor(admin);
await page.goto(`${CALLBACK}?token=${token}&email=${encodeURIComponent(admin)}`, { waitUntil: 'networkidle' });
await page.waitForSelector('#view-app:not(.hidden)', { timeout: 8000 });

await page.click('.tab[data-tab="reports"]');
await page.waitForSelector('.stat-grid', { timeout: 8000 });
await page.screenshot({ path: 'docs/admin-reports.png', fullPage: true });

await page.click('.tab[data-tab="console"]');
await page.waitForSelector('#queue-tickets .ticket-item', { timeout: 8000 });
await page.click('#status-chips .chip[data-status="open"]');
await page.waitForTimeout(700);
await page.screenshot({ path: 'docs/admin-queue.png', fullPage: true });

await browser.close();
console.log('shots regenerated');

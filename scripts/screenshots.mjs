// Regenerate docs/*.png against a live instance — no ticket creation.
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const playwrightRequire = process.env.PLAYWRIGHT_PATH
  ? createRequire(`${process.env.PLAYWRIGHT_PATH}/playwright/index.js`)
  : createRequire(import.meta.url);
const { chromium } = playwrightRequire('playwright');

const BASE = process.env.MOLNOS_URL ?? 'http://127.0.0.1:3310';
const SITE = `${BASE}/sites/projects/helpdesk-site`;
const CALLBACK = `${SITE}/auth-callback.html`;
const SINK = process.env.SMTP_SINK_LOG;
const ADMIN = process.env.ADMIN ?? 'helpdesk@example.com';
const SAM = process.env.REQUESTER ?? 'sam@example.com';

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
const signIn = async (page, email) => {
  const direct = email === ADMIN ? process.env.ADMIN_TOKEN : email === SAM ? process.env.SAM_TOKEN : null;
  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle' });
  if (direct) {
    // Inject the session directly — skips the magic-link round trip and the
    // auth rate limiter (handy when re-shooting repeatedly).
    await page.evaluate((t) => {
      localStorage.setItem('MolnOSToken', t);
    }, direct);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#view-app:not(.hidden)', { timeout: 10000 });
    return;
  }
  await page.fill('#signin-email', email);
  await page.click('#signin-submit');
  await page.waitForTimeout(1500);
  const token = latestTokenFor(email);
  await page.goto(`${CALLBACK}?token=${token}&email=${encodeURIComponent(email)}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-app:not(.hidden)', { timeout: 10000 });
};

mkdirSync('docs', { recursive: true });
const browser = await chromium.launch();

/* 1. Sign-in page (unauthenticated) */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 940 } });
  const page = await ctx.newPage();
  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-signin', { state: 'visible' });
  await page.screenshot({ path: 'docs/signin.png' });
  await ctx.close();
}

/* 2. Admin session: queue (open filter), palette, ticket detail, reports, audit, staff */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 940 } });
  const page = await ctx.newPage();
  await signIn(page, ADMIN);

  await page.waitForSelector('#tab-console:not(.hidden)', { timeout: 10000 });
  await page.waitForSelector('#queue-tickets .ticket-item', { timeout: 10000 });
  await page.click('#status-chips .chip[data-status="open"]');
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'docs/admin-queue.png' });

  // Command palette with a fuzzy query
  await page.keyboard.press('Meta+k');
  await page.waitForSelector('#palette:not(.hidden)', { timeout: 5000 });
  await page.keyboard.type('vpn', { delay: 40 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'docs/command-palette.png' });
  await page.keyboard.press('Escape');

  // Ticket detail (#1001 — the VPN ticket, pending, assigned, internal note)
  await page.click('#status-chips .chip[data-status="pending"]');
  await page.waitForTimeout(600);
  await page.click('#queue-tickets .ticket-item >> text=VPN drops');
  await page.waitForSelector('#reply-body', { timeout: 8000 });
  await page.setViewportSize({ width: 1440, height: 1560 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/admin-ticket-detail.png' });
  await page.setViewportSize({ width: 1440, height: 940 });

  // Canned response manager (same view, one click away)
  await page.click('#manage-canned');
  await page.waitForSelector('#modal-canned:not(.hidden)', { timeout: 5000 });
  await page.waitForTimeout(300);
  await page.mouse.move(720, 700);
  await page.screenshot({ path: 'docs/admin-canned.png' });
  await page.keyboard.press('Escape');

  await page.click('.tab[data-tab="reports"]');
  await page.waitForSelector('.series-svg', { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 1440, height: 1240 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/admin-reports.png' });
  await page.setViewportSize({ width: 1440, height: 940 });

  await page.click('.tab[data-tab="audit"]');
  await page.waitForFunction(() => document.querySelector('#audit-rows')?.innerText.includes('helpdesk.ticket'), { timeout: 8000 });
  await page.screenshot({ path: 'docs/admin-audit.png' });

  await page.click('.tab[data-tab="staff"]');
  await page.waitForFunction(() => document.querySelector('#staff-admins')?.innerText.includes('@'), { timeout: 8000 });
  await page.screenshot({ path: 'docs/admin-staff.png' });

  await ctx.close();
}

/* 3. Requester session: my requests */
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, SAM);
  await page.waitForSelector('#my-tickets .ticket-item', { timeout: 10000 });
  await page.screenshot({ path: 'docs/sam-my-requests.png' });
  await page.click('#my-new-request');
  await page.waitForSelector('#modal-new-ticket:not(.hidden)', { timeout: 5000 });
  await page.waitForTimeout(450);
  await page.fill('#nt-subject', 'Laptop battery dies by lunch');
  await page.fill('#nt-body', 'It used to make the whole day. Now it’s 90 minutes by 10 a.m.');
  await page.screenshot({ path: 'docs/new-request.png' });
  await ctx.close();
}

/* 4. Mobile (390px) — the primary screens on a phone */
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await signIn(page, ADMIN);
  await page.waitForSelector('#tab-console:not(.hidden)', { timeout: 10000 });
  await page.waitForSelector('#queue-tickets .ticket-item', { timeout: 8000 });
  await page.screenshot({ path: 'docs/mobile-queue.png' });
  await page.click('#status-chips .chip[data-status="pending"]');
  await page.waitForTimeout(500);
  await page.click('#queue-tickets .ticket-item >> text=VPN drops');
  await page.waitForSelector('#reply-body', { timeout: 8000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'docs/mobile-ticket.png' });
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await signIn(page, SAM);
  await page.waitForSelector('#my-tickets .ticket-item', { timeout: 8000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'docs/mobile-my-requests.png' });
  await ctx.close();
}

await browser.close();
console.log('screenshots regenerated');

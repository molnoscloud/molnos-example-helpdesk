// End-to-end smoke test: requester + staff flows through the real site,
// real auth (magic link via the local SMTP sink), real functions.
// Run: NODE_PATH=<builder>/node_modules node scripts/e2e.mjs
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
// Playwright isn't a dependency of this example; either set PLAYWRIGHT_PATH
// to any node_modules directory that has it (e.g. a sibling example), or
// `npm i -D playwright` here.
const playwrightRequire = process.env.PLAYWRIGHT_PATH
  ? createRequire(`${process.env.PLAYWRIGHT_PATH}/playwright/index.js`)
  : createRequire(import.meta.url);
const { chromium } = playwrightRequire('playwright');

const BASE = process.env.MOLNOS_URL ?? 'http://127.0.0.1:3310';
const SITE = `${BASE}/sites/projects/helpdesk-site`;
const SINK = process.env.SMTP_SINK_LOG ?? '/Users/mikaelvesavuori/Code/private/molnos-throwaway/sink.log';
const SHOTS = new URL('../docs/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const qpDecode = (s) =>
  s
    .replace(/=\r?\n/g, '') // soft line breaks
    .replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); // =3D → =

const latestTokenFor = (email) => {
  const decoded = qpDecode(readFileSync(SINK, 'utf8'));
  const re = /token=([0-9a-f]+)[^\s"']*email=([^&\s"'>]+)/g;
  let match;
  let latest = null;
  while ((match = re.exec(decoded))) {
    if (decodeURIComponent(match[2]).toLowerCase() === email.toLowerCase()) latest = match[1];
  }
  return latest;
};

const signInWith = async (page, email) => {
  const direct = email.startsWith('sam@') ? process.env.SAM_TOKEN : process.env.ADMIN_TOKEN;
  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle' });
  if (direct) {
    await page.evaluate((t) => localStorage.setItem('MolnOSToken', t), direct);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#view-app:not(.hidden)', { timeout: 10000 });
    return;
  }
  await page.fill('#signin-email', email);
  await page.click('#signin-submit');
  await page.waitForTimeout(1500);
  const token = latestTokenFor(email);
  if (!token) throw new Error('no magic link captured in sink');
  await page.goto(`${SITE}/auth-callback.html?token=${token}&email=${encodeURIComponent(email)}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-app:not(.hidden)', { timeout: 8000 });
};

const shot = async (page, name) => page.screenshot({ path: `${SHOTS}${name}.png`, fullPage: true });

const browser = await chromium.launch();
const failures = [];
const step = async (label, fn) => {
  try {
    await fn();
    console.log(`✔ ${label}`);
  } catch (error) {
    failures.push(label);
    console.error(`✘ ${label}: ${error.message}`);
  }
};

/* ───── Requester: Sam ───── */
const samCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const sam = await samCtx.newPage();
sam.on('console', (msg) => { if (msg.type() === 'error') console.error('[sam console]', msg.text()); });

await step('sam: sign in', async () => {
  await signInWith(sam, 'sam@example.com');
});

await step('sam: sees own ticket #1002 in My requests', async () => {
  await sam.waitForSelector('#my-tickets .ticket-item', { timeout: 8000 });
  const text = await sam.textContent('#my-tickets');
  if (!text.includes('VPN drops')) throw new Error('ticket #1002 not visible');
  await shot(sam, 'sam-my-requests');
});

await step('sam: files a new ticket ("Wifi on floor 1")', async () => {
  await sam.click('#my-new-request');
  await sam.waitForSelector('#modal-new-ticket:not(.hidden)', { timeout: 5000 });
  await sam.fill('#nt-subject', 'Wifi on floor 1 drops every few minutes');
  await sam.fill('#nt-body', 'The floor-1 access point reboots around lunch. Everyone loses video calls.');
  await sam.selectOption('#nt-priority', 'high');
  await sam.click('#nt-submit');
  await sam.waitForSelector('.toast.success', { timeout: 8000 });
  const toastText = await sam.textContent('.toast.success');
  if (!/#\d{4}/.test(toastText)) throw new Error(`unexpected toast: ${toastText}`);
});

/* ───── Admin: Helpdesk Admin ───── */
const admCtx = await browser.newContext({ viewport: { width: 1440, height: 940 } });
const adm = await admCtx.newPage();
adm.on('console', (msg) => { if (msg.type() === 'error') console.error('[admin console]', msg.text()); });

await step('admin: sign in', async () => {
  await signInWith(adm, 'helpdesk@example.com');
});

await step('admin: lands on Console, queue lists tickets', async () => {
  await adm.waitForSelector('#tab-console:not(.hidden)', { timeout: 8000 });
  await adm.waitForSelector('#queue-tickets .ticket-item', { timeout: 8000 });
  const text = await adm.textContent('#queue-tickets');
  if (!text.includes('Wifi')) throw new Error('new ticket not in queue');
  await shot(adm, 'admin-queue');
});

await step('admin: open #1002 and reply as agent', async () => {
  await adm.click('text=VPN drops');
  await adm.waitForSelector('#reply-body', { timeout: 8000 });
  await adm.fill('#reply-body', 'Known issue — concentrator firmware rollout tonight.');
  await adm.click('#reply-submit');
  await adm.waitForSelector('.bubble.agent', { timeout: 8000 });
  await shot(adm, 'admin-ticket-detail');
});

await step('admin: canned response manager opens', async () => {
  const manage = adm.locator('#manage-canned');
  if (await manage.count()) {
    await manage.click();
    await adm.waitForSelector('#modal-canned:not(.hidden)', { timeout: 5000 });
    await shot(adm, 'admin-canned');
    await adm.keyboard.press('Escape');
    await adm.waitForSelector('#modal-canned.hidden', { state: 'hidden', timeout: 5000 });
  } else {
    throw new Error('canned manage button not present');
  }
});

await step('admin: reports tab renders', async () => {
  await adm.click('.tab[data-tab="reports"]');
  await adm.waitForSelector('.stat-grid', { timeout: 8000 });
  await shot(adm, 'admin-reports');
});

await step('admin: audit tab renders rows', async () => {
  await adm.click('.tab[data-tab="audit"]');
  await adm.waitForFunction(
    () => document.querySelector('#audit-rows')?.innerText.includes('helpdesk.ticket'),
    { timeout: 8000 }
  );
  await shot(adm, 'admin-audit');
});

await browser.close();

if (failures.length) {
  console.error(`\n${failures.length} step(s) failed: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\nAll e2e steps passed.');

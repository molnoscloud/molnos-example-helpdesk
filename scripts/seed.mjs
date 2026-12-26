// Seed a realistic helpdesk workload into a throwaway instance, via the same
// HTTP surface the app uses. Never point this at an instance you care about.
//
//   MOLNOS_URL=http://127.0.0.1:3310 \
//   SMTP_SINK_LOG=/path/to/sink.log \
//   REQUESTER=sam@example.com ADMIN=helpdesk@example.com \
//   node scripts/seed.mjs
import { readFileSync } from 'node:fs';

const BASE = process.env.MOLNOS_URL ?? 'http://127.0.0.1:3310';
const SINK = process.env.SMTP_SINK_LOG;
const REQUESTER = process.env.REQUESTER ?? 'sam@example.com';
const ADMIN = process.env.ADMIN ?? 'helpdesk@example.com';
const CALLBACK = `${BASE}/sites/projects/helpdesk-site/auth-callback.html`;
const APP_ID = 'helpdsk1';

if (!SINK && !process.env.SAM_TOKEN && !process.env.ADMIN_TOKEN) {
  console.error('Set SMTP_SINK_LOG (magic links) or SAM_TOKEN/ADMIN_TOKEN to inject sessions directly.');
  process.exit(1);
}

const qpDecode = (s) =>
  s
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

async function login(email) {
  const direct = email === REQUESTER ? process.env.SAM_TOKEN : email === ADMIN ? process.env.ADMIN_TOKEN : null;
  if (direct) return direct;
  const before = readFileSync(SINK, 'utf8').length;
  await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, redirectUrl: CALLBACK, applicationId: APP_ID })
  });
  // Wait for the magic link to land in the sink, then fish out the token.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await new Promise((r) => setTimeout(r, 250));
    const decoded = qpDecode(readFileSync(SINK, 'utf8').slice(before));
    const match = decoded.match(new RegExp(`token=([0-9a-f]{32,})[^\\s"']*email=${email.replace('@', '%40')}`, 'i'));
    if (match) {
      const verify = await fetch(
        `${BASE}/auth/verify?token=${match[1]}&email=${encodeURIComponent(email)}`
      );
      const data = await verify.json();
      return data.accessToken;
    }
  }
  throw new Error(`magic link for ${email} never arrived in ${SINK}`);
}

const fn = (name) => `${BASE}/functions/run/${name}`;
const call = async (token, name, payload) => {
  const response = await fetch(fn(name), {
    method: payload ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'x-user-token': `Bearer ${token}` },
    body: payload ? JSON.stringify(payload) : undefined
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!response.ok) throw new Error(`${name} failed (${response.status}): ${JSON.stringify(data)}`);
  return data;
};

const TICKETS = [
  ['VPN drops every few minutes since this morning', 'Cisco AnyConnect to the corp gateway. Reconnects but kills ssh sessions and video calls.', 'high'],
  ['Printer on floor 2 won’t wake', 'Third time this week. Error E-41 right after warm-up.', 'high'],
  ['Wifi on floor 1 drops around lunch', 'Video calls die at 12:15 every day. Suspect the AP is rebooting.', 'normal'],
  ['MacBook Pro won’t wake from sleep', 'Screen stays black, keyboard backlight pulses. Hard restart required.', 'normal'],
  ['Need access to the payroll drive', 'Promoted to payroll clerk — need read/write on the PAYROLL share.', 'urgent'],
  ['Standing desk fault', 'Remembers position but won’t go down. Red LED flashes 3 times.', 'low'],
  ['Outlook not syncing on my phone', 'Work email on iPhone stopped syncing yesterday. Desktop fine.', 'normal'],
  ['VPN certificate expired', 'Can’t connect from home at all since yesterday.', 'high'],
  ['Monitor flickers on HDMI-1', 'External 4K display flickers unless I wiggle the cable.', 'low'],
  ['New starter laptop — onboarding', 'New hire starts Monday. Need laptop, accounts, and badge ready.', 'urgent'],
  ['Slack notifications silent', 'Desktop notifications stopped. Tried restarting Slack, browser, and the machine.', 'normal'],
  ['Cannot print to HQ floor 4 queue', 'Jobs queue forever then vanish. Fine from the floor 2 printer.', 'normal'],
  ['Password reset loop', 'Reset my password, got the email, link says expired. Can’t log in.', 'urgent'],
  ['Laptop fan very loud', 'Fans scream in meetings. Thermal right-side vent looks dusty.', 'low'],
  ['Shared mailbox sending as me', 'I shouldn’t have access to the sales shared mailbox anymore. Please remove.', 'high'],
  ['Headset mic cutting out', 'In calls, my voice cuts out every few minutes. New headset yesterday.', 'normal'],
  ['Laptop keyboard — stuck key', 'The “E” key sticks intermittently. M1 MacBook Air.', 'low'],
  ['Zoom camera not detected', 'Camera shows as unavailable in every app. System report sees it.', 'normal'],
  ['VPN asks for MFA every connection', 'Should only prompt once a day. Something changed last week.', 'low'],
  ['Cannot access Grafana from home', 'Works on office network, timeout from home. Think it’s the VPN split tunnel.', 'normal'],
  ['External drive not mounting', 'Time Machine backup drive vanished from Finder.', 'low'],
  ['Second monitor not detected', 'Docking station worked yesterday. Today only the laptop screen lights.', 'normal'],
  ['Email signature legal disclaimer', 'Signature lost the legal block after the mail migration. Please restore.', 'low'],
  ['Can’t open the expense portal', '“Your session has expired” loop even after fresh login.', 'high'],
  ['Office 365 invite links broken', 'Invites from external partners show as quarantined.', 'normal'],
  ['Laptop battery drains in 90 minutes', 'Was 6 hours last month. Cycle count 400-ish according to System Report.', 'low'],
  ['No audio on Teams calls', 'Others hear me; I hear a robot at random intervals.', 'normal'],
  ['Request: extra screen for design team', 'Design team needs a 27" 4K for layout. Budget code CC-44.', 'normal'],
  ['VPN for contractors — 5 seats', 'External contractors need VPN access for the rebrand project.', 'high'],
  ['Forgot to report: office wifi password', 'No coverage today if this is urgent. (Not urgent — just logging.)', 'low']
];

const run = async () => {
  console.log(`Seeding ${REQUESTER}’s queue and ${ADMIN}’s workload against ${BASE}…`);
  const sam = await login(REQUESTER);
  const admin = await login(ADMIN);

  // Fresh installs have no staff roster yet — claim it (409 = already claimed, fine).
  try {
    await call(admin, 'htdclaim', {});
    console.log('Claimed the administrator seat.');
  } catch (error) {
    console.log(`Claim skipped (${String(error).slice(0, 80)}).`);
  }

  const created = [];
  for (const [subject, body, priority] of TICKETS) {
    const { id, number } = await call(sam, 'htdcreat', { subject, body, priority });
    created.push({ id, number, priority });
    process.stdout.write(`#${number} `);
  }
  console.log(`\nCreated ${created.length} tickets.`);

  // Admin works the oldest half: assign to self, reply, resolve/close.
  // The first ticket (#1001, the VPN showcase) is never resolved or closed —
  // the docs and screenshots lean on it staying pending.
  const showcaseId = created[0].id;
  const workable = created.slice(0, 22);
  for (const ticket of workable) {
    await call(admin, 'htdupdtk', { ticketId: ticket.id, assignee: 'me', status: 'pending' });
    await call(admin, 'htdreply', {
      ticketId: ticket.id,
      body: 'Thanks — looking into this now. I’ll update this thread as I go.'
    });
  }
  console.log(`Assigned + replied to ${workable.length} tickets.`);

  const resolvable = workable.filter((ticket) => ticket.id !== showcaseId);
  const resolve = resolvable.slice(0, 14);
  for (const ticket of resolve) {
    await call(admin, 'htdupdtk', { ticketId: ticket.id, status: 'resolved' });
  }
  console.log(`Resolved ${resolve.length}.`);

  const close = resolvable.slice(0, 6);
  for (const ticket of close) {
    await call(admin, 'htdupdtk', { ticketId: ticket.id, status: 'closed' });
  }
  console.log(`Closed ${close.length}.`);

  await call(admin, 'htdreply', {
    ticketId: created[0].id,
    body: 'Vendor flag on the fuser is a known failure mode — swapping the unit this afternoon.',
    internal: true
  });
  await call(admin, 'htdcsave', {
    title: 'VPN concentrator maintenance',
    body: 'There is scheduled VPN concentrator maintenance tonight 23:00–00:30 UTC. Expect brief drops; reconnect and file a ticket if anything persists.'
  });
  console.log('Internal note + one canned response written.');
  console.log('Seed complete.');
};

run().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});

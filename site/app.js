/* MolnOS Helpdesk — vanilla JS, no build step, no framework. */

const API_BASE = window.location.origin;
const APP_ID = 'helpdsk1';
const ATTACHMENT_BUCKET = 'helpdesk-attachments';

const FUNCTION_IDS = {
  setupStatus: 'htdsetup',
  claimAdmin: 'htdclaim',
  listStaff: 'htdstlst',
  setStaff: 'htdstset',
  createTicket: 'htdcreat',
  listTickets: 'htdlstim',
  getTicket: 'htdgettk',
  replyTicket: 'htdreply',
  updateTicket: 'htdupdtk',
  listCanned: 'htdclst',
  saveCanned: 'htdcsave',
  deleteCanned: 'htdcdell',
  uploadAttachment: 'htdupatt',
  reportSummary: 'htdrprts',
  listAudit: 'htdaudit'
};

/* ───────────────────────── Tiny dom & format helpers ───────────────────────── */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtDateLong = (iso) => (iso ? new Date(iso).toLocaleString() : '—');
const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const minutesAgo = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
const fmtAge = (iso) => {
  const m = minutesAgo(iso);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / (60 * 24))}d`;
};
const fmtMinutes = (mins) => {
  if (mins == null) return '—';
  if (mins < 60) return `${Math.round(mins)}m`;
  if (mins < 60 * 24) return `${(mins / 60).toFixed(1)}h`;
  return `${(mins / (60 * 24)).toFixed(1)}d`;
};

const ICONS = {
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/>',
  chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  'chevron-left': '<polyline points="15 18 9 12 15 6"/>',
  paperclip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.2-9.19a4 4 0 0 1 5.65 5.66l-9.2 9.19a2 2 0 0 1-2.82-2.83l8.49-8.48"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  message: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 6 8.38 8.38 0 0 1-3.8-.9L3 21l1.6-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 6-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>'
};
const icon = (name, cls = '') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;

const avatarHue = (email) => {
  let h = 0;
  for (const ch of String(email)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
};
const initialsOf = (email) => {
  const local = String(email).split('@')[0] ?? '?';
  const parts = local.split(/[._-]+/).filter(Boolean);
  const head = (parts[0]?.[0] ?? '?').toUpperCase();
  const tail = (parts.length > 1 ? parts.at(-1)?.[0] : parts[0]?.[1] ?? '').toUpperCase();
  return `${head}${tail}`;
};
const avatar = (email, cls = 'avatar') => {
  const hue = avatarHue(email);
  return `<span class="${cls}" style="background: hsl(0 0% ${14 + (hue % 26)}%)" aria-hidden="true">${escapeHtml(initialsOf(email))}</span>`;
};
const shortEmail = (email) => escapeHtml(String(email).split('@')[0]);

const TOAST_ICONS = { success: 'check', error: 'alert', info: 'info' };

/* ───────────────────────── Modals ───────────────────────── */

const modal = (id) => document.getElementById(id);
function openModal(id) {
  const el = modal(id);
  if (!el) return;
  state.lastFocus = document.activeElement;
  el.classList.remove('hidden');
  const target = el.querySelector('input, textarea, select, button');
  setTimeout(() => target?.focus(), 40);
}
function closeModal(id) {
  const el = typeof id === 'string' ? modal(id) : id;
  if (!el) return;
  el.classList.add('hidden');
  state.lastFocus?.focus?.();
}
document.addEventListener('click', (e) => {
  const closer = e.target.closest('[data-modal-close]');
  if (closer) {
    e.preventDefault();
    closeModal(closer.dataset.modalClose);
  }
});
function toast(message, type = 'info') {
  const host = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(TOAST_ICONS[type] ?? 'info')}<span>${escapeHtml(message)}</span>`;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 240);
  }, 4200);
}

const skeletonRows = (n = 3) =>
  Array.from({ length: n }, () => '<li class="skeleton" style="height:3.6rem;border-radius:12px;"></li>').join('');

const slaChipFor = (ticket) => {
  const openState = ticket.status === 'open' || ticket.status === 'pending';
  if (!openState) return '';
  const ageMin = minutesAgo(ticket.createdAt);
  if (!ticket.firstAgentReplyAt && ageMin > 240) {
    return '<span class="sla-chip breach">SLA breach</span>';
  }
  return '';
};

/* ───────────────────────── API client ───────────────────────── */

class API {
  constructor() {
    this.token = localStorage.getItem('MolnOSToken');
    this.refreshToken = localStorage.getItem('MolnOSRefreshToken');
    this.userIdentity = null;
    this.isStaff = false;
    this.isAdmin = false;
  }

  setTokens(access, refresh) {
    this.token = access;
    this.refreshToken = refresh;
    localStorage.setItem('MolnOSToken', access);
    if (refresh) localStorage.setItem('MolnOSRefreshToken', refresh);
  }

  clearTokens() {
    this.token = null;
    this.refreshToken = null;
    localStorage.removeItem('MolnOSToken');
    localStorage.removeItem('MolnOSRefreshToken');
  }

  async request(endpoint, { method = 'GET', body, headers } = {}, isRetry = false) {
    const finalHeaders = { 'Content-Type': 'application/json', ...(headers ?? {}) };
    if (this.token) finalHeaders.Authorization = `Bearer ${this.token}`;

    const response = await fetch(`${API_BASE}${endpoint}`, {
      method,
      headers: finalHeaders,
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    if (response.status === 401 && !isRetry && this.refreshToken) {
      const refreshed = await this.tryRefresh();
      if (refreshed) return this.request(endpoint, { method, body, headers }, true);
    }

    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }

    if (!response.ok) {
      const message = (data && data.error) || `Request failed (${response.status})`;
      const error = new Error(message);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  async tryRefresh() {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: this.refreshToken })
      });
      if (!response.ok) return false;
      const data = await response.json();
      if (!data.accessToken) return false;
      this.setTokens(data.accessToken, data.refreshToken ?? this.refreshToken);
      return true;
    } catch {
      return false;
    }
  }

  async login(email) {
    return this.request('/auth/login', {
      method: 'POST',
      body: {
        email,
        redirectUrl: `${API_BASE}/sites/projects/helpdesk-site/auth-callback.html`,
        applicationId: APP_ID
      }
    });
  }

  async logout() {
    const refreshToken = this.refreshToken;
    this.clearTokens();
    if (refreshToken) {
      fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        keepalive: true
      }).catch(() => {});
    }
    window.location.replace('index.html');
  }

  async whoami() {
    const identity = await this.request('/identity/whoami');
    this.userIdentity = { ...identity, email: identity?.metadata?.email };
    return this.userIdentity;
  }

  async run(name, payload, query) {
    const id = FUNCTION_IDS[name];
    if (!id) throw new Error(`Unknown function ${name}`);
    const qs = query ? `?${new URLSearchParams(query)}` : '';
    const response = await fetch(`${API_BASE}/functions/run/${id}${qs}`, {
      method: payload ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-user-token': `Bearer ${this.token}`
      },
      body: payload ? JSON.stringify(payload) : undefined
    });
    if (response.status === 401 && (await this.tryRefresh())) {
      return this.run(name, payload, query);
    }
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!response.ok) {
      const error = new Error((data && data.error) || `Function failed (${response.status})`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }
}

const api = new API();

/* ───────────────────────── View plumbing & chrome ───────────────────────── */

const views = ['view-signin', 'view-claim', 'view-app'];
function showView(id) {
  for (const v of views) $(`#${v}`).classList.toggle('hidden', v !== id);
}

const TABS = ['my', 'console', 'reports', 'audit', 'staff', 'ticket'];
function switchTab(name) {
  for (const t of TABS) {
    const panel = $(`#tab-${t}`);
    if (panel) panel.classList.toggle('hidden', t !== name);
  }
  $$('.tab').forEach((el) => el.classList.toggle('active', el.dataset.tab === name));
  state.tab = name;
  if (name === 'my') loadMyTickets();
  else if (name === 'console') loadQueue();
  else if (name === 'reports') loadReports();
  else if (name === 'audit') loadAudit();
  else if (name === 'staff') loadStaff();
  closePalette();
}

const state = {
  tab: 'my',
  queue: { status: '', q: '', assignee: '', priority: '' }
};

const LOADED = { my: loadMyTickets, console: loadQueue, reports: loadReports, audit: loadAudit, staff: loadStaff };

function paintRoleChrome() {
  $$('.staff-only').forEach((el) => el.classList.toggle('hidden', !api.isStaff));
  $$('.admin-only').forEach((el) => el.classList.toggle('hidden', !api.isAdmin));
  const email = api.userIdentity?.email ?? '';
  const name = api.userIdentity?.name || email.split('@')[0];
  $('#sidebar-name').textContent = name;
  $('#who').textContent = email;
  $('#sidebar-avatar').outerHTML = avatar(email, 'avatar avatar-sm').replace('class="avatar avatar-sm"', 'id="sidebar-avatar" class="avatar avatar-sm"');
}

async function refreshCounts() {
  if (!api.isStaff) return;
  const counts = {};
  await Promise.all(
    ['open', 'pending', 'resolved', 'closed'].map(async (s) => {
      try {
        const d = await api.run('listTickets', null, { status: s, countOnly: '1' });
        counts[s] = d.total ?? 0;
      } catch {
        counts[s] = null;
      }
    })
  );
  let total = 0;
  for (const s of ['open', 'pending', 'resolved', 'closed']) {
    const el = $(`#count-${s}`);
    if (el) el.textContent = counts[s] ?? '';
    if (counts[s]) total += counts[s];
  }
  const all = $('#count-all');
  if (all) all.textContent = total || '';
  const badge = $('#queue-badge');
  const hot = (counts.open ?? 0) + (counts.pending ?? 0);
  if (badge) {
    badge.hidden = hot === 0;
    badge.textContent = hot > 99 ? '99+' : String(hot);
  }
}
/* ───────────────────────── Ticket rendering ───────────────────────── */

function ticketItem(ticket, onSelect, { quickAssign = false } = {}) {
  const li = document.createElement('li');
  li.className = 'ticket-item';
  li.tabIndex = 0;
  li.setAttribute('role', 'button');
  li.innerHTML = `
    <span class="ticket-num">#${escapeHtml(String(ticket.number))}</span>
    <span class="ticket-subject">${escapeHtml(ticket.subject)}</span>
    <span class="ticket-meta">${avatar(ticket.requester, 'avatar avatar-xs')}<span>${shortEmail(ticket.requester)}</span><span>updated ${fmtAge(ticket.updatedAt)}</span><span>${ticket.replyCount ?? 0} repl${ticket.replyCount === 1 ? 'y' : 'ies'}</span></span>
    <span class="ticket-side">
      <span class="badge ${escapeHtml(ticket.status)}">${escapeHtml(ticket.status)}</span>
      <span class="priority ${escapeHtml(ticket.priority)}">${escapeHtml(ticket.priority)}</span>
      ${slaChipFor(ticket)}
      ${quickAssign && !ticket.assignee ? `<button class="btn btn-ghost btn-sm quick-assign" type="button" data-assign="${escapeHtml(String(ticket.id))}" aria-label="Assign #${escapeHtml(String(ticket.number))} to me">Assign to me</button>` : ''}
    </span>`;
  li.addEventListener('click', onSelect);
  li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } });
  const quickBtn = li.querySelector('.quick-assign');
  if (quickBtn) {
    quickBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      quickAssignToMe(quickBtn.dataset.assign);
    });
  }
  return li;
}

function renderTicketList(container, tickets, onSelect, emptyHtml, { quickAssign = false } = {}) {
  container.innerHTML = '';
  if (!tickets.length) {
    container.innerHTML = `<li class="empty-state">${emptyHtml}</li>`;
    return;
  }
  for (const ticket of tickets) container.appendChild(ticketItem(ticket, () => onSelect(ticket.id), { quickAssign }));
}

/* ───────────────────────── My requests ───────────────────────── */

const pendingNewAttachments = [];

function renderFileChips() {
  $('#nt-files').innerHTML = pendingNewAttachments
    .map((f) => `<span class="file-chip">${escapeHtml(f.name)}</span>`)
    .join('');
}

$('#nt-attachments').addEventListener('change', (e) => {
  for (const file of e.target.files ?? []) pendingNewAttachments.push(file);
  renderFileChips();
  e.target.value = '';
});

$('#new-ticket-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submit = $('#nt-submit');
  const label = $('.btn-label', submit);
  submit.disabled = true;
  if (label) label.textContent = 'Submitting…';
  $('#nt-note').textContent = '';
  try {
    const attachments = [];
    for (const file of pendingNewAttachments) {
      attachments.push(await uploadFile(file));
    }
    const { number } = await api.run('createTicket', {
      subject: $('#nt-subject').value,
      body: $('#nt-body').value,
      priority: $('#nt-priority').value,
      attachments
    });
    $('#nt-subject').value = '';
    $('#nt-body').value = '';
    $('#nt-priority').value = 'normal';
    pendingNewAttachments.length = 0;
    renderFileChips();
    $('#nt-note').textContent = '';
    closeModal('modal-new-ticket');
    toast(`Request #${number} submitted`, 'success');
    await loadMyTickets();
    refreshCounts();
  } catch (error) {
    toast(error.message || 'Could not create the ticket.', 'error');
  } finally {
    submit.disabled = false;
    if (label) label.textContent = 'Submit request';
  }
});

async function uploadFile(file) {
  if (file.size > 2 * 1024 * 1024) throw new Error(`"${file.name}" exceeds the 2MB limit`);
  const dataBase64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return api.run('uploadAttachment', {
    fileName: file.name,
    contentType: file.type,
    dataBase64
  });
}

async function loadMyTickets() {
  const list = $('#my-tickets');
  list.innerHTML = skeletonRows(3);
  try {
    const data = await api.run('listTickets');
    renderTicketList(
      list,
      data.tickets ?? [],
      (id) => openTicket(id),
      `<div class="empty-illustration">${icon('inbox')}</div><strong>No requests yet</strong><br/><span class="muted">Describe the problem — an agent will pick it up.</span>`
    );
  } catch (error) {
    list.innerHTML = `<li class="empty-state">Failed to load: ${escapeHtml(error.message)}</li>`;
  }
}

$('#refresh-my').addEventListener('click', loadMyTickets);

/* ───────────────────────── Console queue ───────────────────────── */

function queueQuery() {
  const q = {};
  if (state.queue.status) q.status = state.queue.status;
  if (state.queue.assignee) q.assignee = state.queue.assignee;
  if (state.queue.priority) q.priority = state.queue.priority;
  if (state.queue.q) q.q = state.queue.q;
  return q;
}

$('#status-chips').addEventListener('click', (e) => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  state.queue.status = btn.dataset.status;
  $$('#status-chips .chip').forEach((el) => el.classList.toggle('active', el === btn));
  loadQueue();
});
$('#q-search').addEventListener('input', debounce(() => { state.queue.q = $('#q-search').value.trim(); loadQueue(); }, 280));
$('#q-assignee').addEventListener('change', () => { state.queue.assignee = $('#q-assignee').value; loadQueue(); });
$('#q-priority').addEventListener('change', () => { state.queue.priority = $('#q-priority').value; loadQueue(); });

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

async function quickAssignToMe(id) {
  try {
    await api.run('updateTicket', { ticketId: id, assignee: 'me' });
    toast('Assigned to you', 'success');
    await loadQueue();
  } catch (error) {
    toast(error.message || 'Could not assign', 'error');
  }
}

async function loadQueue() {
  const list = $('#queue-tickets');
  list.innerHTML = skeletonRows(5);
  try {
    const data = await api.run('listTickets', null, queueQuery());
    renderTicketList(
      list,
      data.tickets ?? [],
      (id) => openTicket(id, 'queue'),
      state.queue.status || state.queue.q || state.queue.priority || state.queue.assignee
        ? `<div class="empty-illustration">${icon('check')}</div><strong>Nothing matches</strong><br/><span class="muted">Clear a filter or shorten the search.</span>`
        : `<div class="empty-illustration">${icon('check')}</div><strong>Queue clear</strong><br/><span class="muted">Nothing waiting. Go do something else.</span>`,
      { quickAssign: true }
    );
    refreshCounts();
  } catch (error) {
    list.innerHTML = `<li class="empty-state">Failed to load: ${escapeHtml(error.message)}</li>`;
  }
}
/* ───────────────────────── Ticket detail ───────────────────────── */

let ticketSeq = 0;
async function openTicket(id, context = state.tab) {
  // On narrow layouts the queue detail sits far below the list — open the
  // full-width ticket view instead so the reply lands on screen.
  if (context === 'queue' && window.matchMedia('(max-width: 1080px)').matches) context = 'ticket';
  const seq = ++ticketSeq;
  const target = context === 'queue' ? $('#queue-detail') : $('#tab-ticket .panel');
  if (context !== 'queue') switchTab('ticket');
  target.innerHTML = `<div class="empty-detail"><div class="skeleton" style="width:70%;height:1.4rem;margin:0 auto .6rem"></div><div class="skeleton" style="width:45%;height:.9rem;margin:0 auto"></div></div>`;
  try {
    const data = await api.run('getTicket', { id });
    if (seq !== ticketSeq) return; // an older open was superseded
    renderTicketDetail(target, data, context);
  } catch (error) {
    if (seq !== ticketSeq) return;
    target.innerHTML = `<div class="empty-detail"><div class="empty-illustration">${icon('alert')}</div><h3>Couldn’t open that ticket</h3><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
}

function staffOptions(emails, selected) {
  const me = api.userIdentity?.email;
  // Always include the current assignee — even if no longer on the staff
  // roster — so the select reflects reality instead of falling back to
  // 'Unassigned'.
  const all = [...new Set([selected, me, ...(emails ?? [])].filter(Boolean))];
  return all
    .map((e) => `<option value="${escapeHtml(e)}" ${e === selected ? 'selected' : ''}>${escapeHtml(e)}${e === me ? ' (me)' : ''}</option>`)
    .join('');
}

// The bucket is private; the <a>/<img> carry data-key and get a short-lived
// signed URL moments after render (signAttachments). Until then they point
// nowhere — nothing leaks a usable URL up front.
function attachmentHtml(attachment) {
  const key = String(attachment.key ?? '');
  const name = escapeHtml(attachment.name ?? 'attachment');
  const isImage = /^image\//.test(attachment.contentType ?? '');
  if (isImage) {
    return `<a class="attachment-thumb-link attachment-signable" data-key="${escapeHtml(key)}" target="_blank" rel="noopener"><img class="attachment-thumb" alt="${name}" loading="lazy" /></a>`;
  }
  return `<a class="attachment-pill attachment-signable" data-key="${escapeHtml(key)}" target="_blank" rel="noopener">${icon('paperclip', '')}${name}</a>`;
}

async function signAttachments(container) {
  for (const el of container.querySelectorAll('.attachment-signable')) {
    const key = el.getAttribute('data-key');
    if (!key) continue;
    try {
      const path = key.split('/').map(encodeURIComponent).join('/');
      const { url } = await api.request(`/storage/buckets/${ATTACHMENT_BUCKET}/objects/${path}/sign`, { method: 'POST', body: {} });
      if (url) {
        el.setAttribute('href', url);
        const img = el.querySelector('img');
        if (img) img.setAttribute('src', url);
      }
    } catch {
      el.classList.add('attachment-failed');
      el.removeAttribute('target');
      el.setAttribute('title', 'Attachment unavailable');
    }
  }
}

async function renderTicketDetail(container, data, context = 'ticket') {
  const { ticket, replies = [], activity = [], you } = data;
  const myEmail = api.userIdentity?.email;
  const iAmStaff = Boolean(you?.staff);
  const canStaff = iAmStaff;
  const canRequesterClose = !iAmStaff && ticket.requester === myEmail && ['open', 'pending'].includes(ticket.status);

  let staffEmails = [];
  let canned = [];
  if (canStaff) {
    try {
      const staff = await api.run('listStaff');
      staffEmails = [...(staff.admins ?? []), ...(staff.agents ?? [])];
    } catch { /* non-fatal */ }
    try {
      const c = await api.run('listCanned');
      canned = c.canned ?? [];
    } catch { /* non-fatal */ }
  }

  const back = context === 'queue' ? '' : `<button class="ticket-back" id="ticket-back" type="button">${icon('chevron-left')}${canStaff ? 'Queue' : 'My requests'}</button>`;
  container.innerHTML = `
    ${back}
    <div class="detail-scroll">
    <div class="ticket-head">
      <div class="ticket-head-row">
        <div>
          <div class="badges">
            <span class="meta-chip meta-chip-neutral">#${escapeHtml(String(ticket.number))}</span>
            <span class="badge ${escapeHtml(ticket.status)}">${escapeHtml(ticket.status)}</span>
            <span class="priority ${escapeHtml(ticket.priority)}">${escapeHtml(ticket.priority)}</span>
            ${slaChipFor(ticket)}
            ${ticket.assignee ? `<span class="meta-chip meta-chip-neutral">${avatar(ticket.assignee, 'avatar avatar-xs')}${shortEmail(ticket.assignee)}</span>` : '<span class="meta-chip meta-chip-neutral">unassigned</span>'}
          </div>
          <h1>${escapeHtml(ticket.subject)}</h1>
          <div class="muted" style="display:flex;align-items:center;gap:.45rem">${avatar(ticket.requester, 'avatar avatar-xs')} opened by ${escapeHtml(ticket.requester)}, ${fmtDateLong(ticket.createdAt)}</div>
          ${ticket.tags?.length ? `<div class="tag-row">${ticket.tags.map((t) => `<span class="tag-chip tag-chip-static">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
        </div>
      </div>
    </div>
    ${canStaff ? '<div class="customer-history" id="customer-history" hidden></div>' : ''}
    <div class="eyebrow thread-heading">Customer Communications</div>
    <div class="thread" id="thread"></div>
    ${canStaff ? `
      <div class="sidebar-card">
        <div><label for="sb-status">Status</label>
          <div class="select-wrap"><select id="sb-status">${['open','pending','resolved','closed'].map((s) => `<option value="${s}" ${s === ticket.status ? 'selected' : ''}>${s.charAt(0).toUpperCase() + s.slice(1)}</option>`).join('')}</select><svg class="select-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></div>
        </div>
        <div><label for="sb-assignee">Assignee</label>
          <div class="select-wrap"><select id="sb-assignee">
            <option value="" ${!ticket.assignee ? 'selected' : ''}>Unassigned</option>
            ${staffOptions(staffEmails, ticket.assignee)}
          </select><svg class="select-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></div>
        </div>
        <div><label for="sb-priority">Priority</label>
          <div class="select-wrap"><select id="sb-priority">${['low','normal','high','urgent'].map((p) => `<option value="${p}" ${p === ticket.priority ? 'selected' : ''}>${p.charAt(0).toUpperCase() + p.slice(1)}</option>`).join('')}</select><svg class="select-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></div>
        </div>
        <div class="sb-tags-cell"><label for="sb-tags">Tags</label>
          <div class="tags-field" id="sb-tags-field" role="group" aria-label="Tags">
            <div class="tags-chips" id="sb-tags-chips"></div>
            <input id="sb-tags" type="text" maxlength="48" placeholder="add tag…" autocomplete="off" spellcheck="false" aria-label="Add a tag" />
          </div>
        </div>
        <div class="sb-apply-cell"><button class="btn btn-primary" id="sb-apply">Apply changes</button></div>
      </div>` : canRequesterClose ? `
      <div class="sidebar-card">
        <div style="grid-column:1/-1"><span class="muted">This request is with our team. You can close it any time if it doesn’t fit anymore.</span></div>
        <div><button class="btn btn-ghost" id="requester-resolve">Mark resolved</button></div>
        <div><button class="btn btn-ghost" id="requester-close">Close ticket</button></div>
      </div>` : ''}
    <div class="timeline">
      <button class="activity-toggle" id="activity-toggle" type="button" aria-expanded="false" aria-controls="activity-body">
        <span class="eyebrow">Activity</span>
        <svg class="activity-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
      <div class="activity-body" id="activity-body" hidden>
        ${activity.length
          ? `<ul>${activity.map((a) => `<li>${escapeHtml(a.summary)} <span class="muted">${fmtDate(a.createdAt)}, ${escapeHtml(a.actor)}</span></li>`).join('')}</ul>`
          : '<p class="muted activity-empty">No activity yet</p>'}
      </div>
    </div>
    </div>
    <form class="reply-box" id="reply-form">
      <textarea id="reply-body" rows="2" required maxlength="5000" placeholder="${canStaff ? 'Reply to the customer…' : 'Add a comment…'}"></textarea>
      <div class="reply-toolbar">
        <div class="reply-tools-left">
          ${canStaff ? `
          <label class="tool-toggle" title="Internal notes are only visible to staff">
            <input type="checkbox" id="reply-internal" />
            ${icon('lock')}
            <span>Internal note</span>
          </label>
          <div class="select-wrap canned-wrap">
            ${icon('message', 'canned-icon')}
            <select id="canned-select" aria-label="Insert canned response">
              <option value="">Canned response…</option>
              ${canned.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)}</option>`).join('')}
            </select>
            <svg class="select-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
          </div>
          <button type="button" class="tool-icon-btn" id="manage-canned" title="Manage canned responses" aria-label="Manage canned responses">${icon('sliders')}</button>` : ''}
          <label class="tool-btn attach-btn" title="Attach files">
            <input id="reply-attachments" type="file" multiple accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/csv,application/zip" hidden />
            ${icon('paperclip')}
            <span>Attach</span>
          </label>
          <span id="reply-files" class="file-chips"></span>
        </div>
        <button type="submit" class="btn btn-primary" id="reply-submit"><span class="btn-label">${canStaff ? 'Send' : 'Comment'}</span></button>
      </div>
      <p id="reply-note" class="reply-note" role="status"></p>
    </form>`;

  $('#ticket-back', container)?.addEventListener('click', () => switchTab(canStaff ? 'console' : 'my'));
  const activityToggle = $('#activity-toggle', container);
  activityToggle?.addEventListener('click', () => {
    const open = activityToggle.getAttribute('aria-expanded') === 'true';
    activityToggle.setAttribute('aria-expanded', String(!open));
    const body = $('#activity-body', container);
    if (body) body.hidden = open;
  });

  // Customer history — who is this person and how often do they write?
  const historyHost = $('#customer-history', container);
  if (historyHost) {
    api
      .run('listTickets', null, { q: ticket.requester })
      .then((data) => {
        const others = (data.tickets ?? []).filter((t) => t.id !== ticket.id).slice(0, 5);
        if (!others.length) return;
        historyHost.innerHTML = `<strong class="eyebrow">Customer history (${others.length})</strong><ul>${others
          .map(
            (t) => `<li><button type="button" data-open="${escapeHtml(String(t.id))}"><span class="ticket-num">#${escapeHtml(String(t.number))}</span><span class="customer-history-subject">${escapeHtml(t.subject)}</span><span class="badge ${escapeHtml(t.status)}">${escapeHtml(t.status)}</span></button></li>`
          )
          .join('')}</ul>`;
        historyHost.hidden = false;
        $$('[data-open]', historyHost).forEach((btn) => btn.addEventListener('click', () => openTicket(btn.dataset.open, context)));
      })
      .catch(() => { /* history is best-effort */ });
  }

  const thread = $('#thread', container);
  const everything = [
    { kind: 'body', at: ticket.createdAt, author: ticket.requester, role: 'requester', body: ticket.body, attachments: ticket.attachments, internal: false },
    ...replies.map((r) => ({ kind: 'reply', at: r.createdAt, author: r.author, role: r.authorRole, body: r.body, attachments: r.attachments, internal: r.internal }))
  ];
  for (const entry of everything) {
    const isMine = entry.author === myEmail;
    const div = document.createElement('div');
    div.className = ['bubble', isMine ? 'mine' : '', entry.role === 'agent' ? 'agent' : '', entry.internal ? 'internal' : ''].filter(Boolean).join(' ');
    div.innerHTML = `
      ${avatar(entry.author, 'avatar')}
      <div class="bubble-main">
        <div class="bubble-head"><strong>${escapeHtml(entry.author)}</strong><span>${fmtDate(entry.at)}</span>${entry.internal ? '<span class="badge pending">Internal note</span>' : entry.role === 'agent' ? '<span class="badge resolved" style="background:var(--success-soft);color:var(--success-ink)">Agent</span>' : ''}</div>
        <div class="bubble-body">${escapeHtml(entry.body)}</div>
        <div class="bubble-attachments">${(entry.attachments ?? []).map(attachmentHtml).join('')}</div>
      </div>`;
    thread.appendChild(div);
  }
  signAttachments(container).catch(() => { /* non-fatal — pills stay quiet */ });

  // Land on the latest message: the internal scroller opens at scrollTop 0,
  // which on phones clipped the fold right below the thread heading. Pin to
  // the bottom now and again whenever an attachment thumb finishes loading.
  const scroller = $('.detail-scroll', container);
  const pinToBottom = () => { if (scroller) scroller.scrollTop = scroller.scrollHeight; };
  pinToBottom();
  if (scroller) scroller.addEventListener('load', (ev) => { if (ev.target?.tagName === 'IMG') pinToBottom(); }, true);

  // Wire composer state
  const replyBox = $('#reply-form', container);
  const internalToggle = $('#reply-internal', container);
  if (internalToggle) {
    internalToggle.addEventListener('change', () => {
      replyBox.classList.toggle('internal-mode', internalToggle.checked);
      $('#reply-body', container).placeholder = internalToggle.checked
        ? 'Staff-only note — the customer never sees this…'
        : 'Reply to the customer…';
      const label = $('.btn-label', $('#reply-submit', container));
      if (label) label.textContent = internalToggle.checked ? 'Add note' : 'Send';
    });
  }

  const replyAttachments = [];
  const replyFilesHost = $('#reply-files', container);
  $('#reply-attachments', container).addEventListener('change', (e) => {
    for (const file of e.target.files ?? []) replyAttachments.push(file);
    replyFilesHost.innerHTML = replyAttachments.map((f) => `<span class="file-chip">${escapeHtml(f.name)}</span>`).join('');
    e.target.value = '';
  });

  // Enter-to-send (Shift+Enter for a newline)
  $('#reply-body', container).addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      replyBox.requestSubmit();
    }
  });

  // Canned picker
  if (canStaff) {
    $('#canned-select', container).addEventListener('change', (e) => {
      const id = e.target.value;
      if (!id) return;
      const c = canned.find((x) => x.id === id);
      if (c) {
        const body = $('#reply-body', container);
        body.value += (body.value ? '\n\n' : '') + c.body;
        body.focus();
      }
      e.target.value = '';
    });
    $('#manage-canned', container).addEventListener('click', () => openCannedModal());
  }

  // Reply submit
  replyBox.addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = $('#reply-submit', container);
    const label = $('.btn-label', button);
    button.disabled = true;
    if (label) label.textContent = internalToggle?.checked ? 'Adding…' : 'Sending…';
    $('#reply-note', container).textContent = '';
    try {
      const attachments = [];
      for (const file of replyAttachments) attachments.push(await uploadFile(file));
      await api.run('replyTicket', {
        ticketId: ticket.id,
        body: $('#reply-body', container).value,
        internal: canStaff ? $('#reply-internal', container).checked : false,
        attachments
      });
      toast(internalToggle?.checked ? 'Note added' : 'Reply sent', 'success');
      await openTicket(ticket.id, state.tab === 'console' ? 'queue' : 'ticket');
      if (state.tab === 'console') loadQueue();
      refreshCounts();
    } catch (error) {
      $('#reply-note', container).textContent = error.message || 'Could not send.';
      toast(error.message || 'Could not send the reply.', 'error');
      button.disabled = false;
      if (label) label.textContent = 'Send';
    }
  });

  // Tags editor — Enter/comma commits, × removes, Backspace pops
  const tagsField = $('#sb-tags-field', container);
  if (tagsField) {
    const chipsHost = $('#sb-tags-chips', container);
    const input = $('#sb-tags', container);
    const tags = [...new Set((ticket.tags ?? []).map((t) => String(t).trim()).filter(Boolean))];
    const normalize = (v) => v.trim().replace(/^#+/, '').replace(/\s+/g, ' ').replace(/,+$/, '').slice(0, 40);
    const render = () => {
      chipsHost.innerHTML = tags
        .map((t) => `<span class="tag-chip">${escapeHtml(t)}<button type="button" class="tag-chip-x" data-tag="${escapeHtml(t)}" aria-label="Remove tag ${escapeHtml(t)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></span>`)
        .join('');
      input.placeholder = tags.length ? '' : 'add tag…';
    };
    const addTag = (raw) => {
      const t = normalize(raw);
      if (!t) return false;
      if (tags.some((x) => x.toLowerCase() === t.toLowerCase())) return false;
      if (tags.length >= 10) { toast('Ten tags max', 'error'); return false; }
      tags.push(t);
      render();
      return true;
    };
    const commitInput = () => {
      const raw = input.value;
      if (!raw.trim()) { input.value = ''; return; }
      for (const part of raw.split(',')) addTag(part);
      input.value = '';
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        commitInput();
        return;
      }
      if (e.key === 'Tab' && input.value.trim()) {
        e.preventDefault();
        commitInput();
        return;
      }
      if (e.key === 'Backspace' && !input.value && tags.length) {
        e.preventDefault();
        tags.pop();
        render();
      }
    });
    input.addEventListener('input', () => { if (input.value.includes(',')) commitInput(); });
    input.addEventListener('blur', commitInput);
    chipsHost.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('.tag-chip-x');
      if (!btn) return;
      e.preventDefault(); // keep focus in the input
      const idx = tags.indexOf(btn.dataset.tag);
      if (idx >= 0) { tags.splice(idx, 1); render(); }
    });
    tagsField.addEventListener('click', (e) => {
      if (!e.target.closest('.tag-chip-x')) input.focus();
    });
    tagsField.getTags = () => { commitInput(); return [...tags]; };
    render();
  }

  // Staff sidebar apply
  const sbApply = $('#sb-apply', container);
  if (sbApply) {
    sbApply.addEventListener('click', async () => {
      sbApply.disabled = true;
      try {
        const assigneeRaw = $('#sb-assignee', container).value;
        await api.run('updateTicket', {
          ticketId: ticket.id,
          status: $('#sb-status', container).value,
          assignee: assigneeRaw === '' ? null : assigneeRaw,
          priority: $('#sb-priority', container).value,
          tags: tagsField?.getTags ? tagsField.getTags() : String($('#sb-tags', container).value).split(',').map((t) => t.trim()).filter(Boolean)
        });
        toast('Ticket updated', 'success');
        await openTicket(ticket.id, 'queue');
        loadQueue();
        refreshCounts();
      } catch (error) {
        toast(error.message || 'Could not apply changes', 'error');
        sbApply.disabled = false;
      }
    });
  }

  const reqResolve = $('#requester-resolve', container);
  if (reqResolve) reqResolve.addEventListener('click', () => requesterSetStatus(ticket.id, 'resolved'));
  const reqClose = $('#requester-close', container);
  if (reqClose) reqClose.addEventListener('click', () => requesterSetStatus(ticket.id, 'closed'));
}

async function requesterSetStatus(ticketId, status) {
  try {
    await api.run('updateTicket', { ticketId, status });
    toast(`Ticket marked ${status}`, 'success');
    await openTicket(ticketId, 'ticket');
    loadMyTickets();
  } catch (error) {
    toast(error.message || 'Could not update the ticket', 'error');
  }
}
/* ───────────────────────── Canned responses ───────────────────────── */

const cannedState = { editingId: null };

async function refreshCannedList() {
  const list = $('#canned-list');
  try {
    const data = await api.run('listCanned');
    const canned = data.canned ?? [];
    list.innerHTML = canned.length
      ? canned
          .map(
            (c) => `<li><span class="staff-member-email">${escapeHtml(c.title)}</span><span style="display:flex;gap:.4rem"><button class="btn btn-ghost btn-sm" data-edit="${escapeHtml(c.id)}">Edit</button><button class="btn btn-danger btn-sm" data-del="${escapeHtml(c.id)}">Delete</button></span></li>`
          )
          .join('')
      : '<li class="muted">No canned responses yet — write one below.</li>';
  } catch (error) {
    list.innerHTML = `<li class="muted">${escapeHtml(error.message)}</li>`;
  }
}

$('#canned-list').addEventListener('click', (e) => {
  const editBtn = e.target.closest('[data-edit]');
  const delBtn = e.target.closest('[data-del]');
  if (editBtn) {
    api.run('listCanned').then((data) => {
      const c = (data.canned ?? []).find((x) => x.id === editBtn.dataset.edit);
      if (c) {
        cannedState.editingId = c.id;
        $('#canned-title').value = c.title;
        $('#canned-body').value = c.body;
        $('#canned-title').focus();
      }
    }).catch((error) => toast(error.message, 'error'));
    return;
  }
  if (delBtn) {
    api.run('deleteCanned', { id: delBtn.dataset.del })
      .then(async () => {
        if (cannedState.editingId === delBtn.dataset.del) {
          cannedState.editingId = null;
          $('#canned-title').value = '';
          $('#canned-body').value = '';
        }
        toast('Canned response deleted', 'success');
        await refreshCannedList();
      })
      .catch((error) => toast(error.message, 'error'));
  }
});

$('#canned-save').addEventListener('click', async () => {
  const title = $('#canned-title').value;
  const body = $('#canned-body').value;
  try {
    await api.run('saveCanned', { id: cannedState.editingId ?? undefined, title, body });
    $('#canned-note').textContent = 'Saved.';
    toast('Canned response saved', 'success');
    $('#canned-title').value = '';
    $('#canned-body').value = '';
    cannedState.editingId = null;
    await refreshCannedList();
  } catch (error) {
    $('#canned-note').textContent = error.message;
    toast(error.message, 'error');
  }
});

function openCannedModal() {
  cannedState.editingId = null;
  $('#canned-title').value = '';
  $('#canned-body').value = '';
  $('#canned-note').textContent = '';
  openModal('modal-canned');
  refreshCannedList();
}

/* ───────────────────────── Reports ───────────────────────── */

$('#refresh-reports').addEventListener('click', loadReports);

function seriesChart(series) {
  const w = 780;
  const h = 150;
  const pad = 10;
  const labelH = 18;
  const max = Math.max(1, ...series.flatMap((d) => [d.created, d.resolved]));
  const x = (i) => pad + (i * (w - 2 * pad)) / (series.length - 1);
  const y = (v) => h - (v / max) * (h - 14);
  const points = (key) => series.map((d, i) => `${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' ');
  const createdPts = points('created');
  const resolvedPts = points('resolved');
  const dots = series
    .flatMap((d, i) => [
      `<circle cx="${x(i)}" cy="${y(d.created)}" r="2.4" fill="#2563eb"><title>${escapeHtml(d.day)} — ${d.created} created</title></circle>`,
      `<circle cx="${x(i)}" cy="${y(d.resolved)}" r="2.4" fill="#16a34a"><title>${escapeHtml(d.day)} — ${d.resolved} resolved</title></circle>`
    ])
    .join('');
  const labels = series
    .map((d, i) => (i % 2 === 0 ? `<text x="${x(i)}" y="${h + labelH - 4}" text-anchor="middle" font-size="9" fill="#a3a3a3">${fmtDay(d.day)}</text>` : ''))
    .join('');
  const grid = [0.25, 0.5, 0.75].map((f) => `<line x1="${pad}" x2="${w - pad}" y1="${h * f}" y2="${h * f}" stroke="#e5e5e5" stroke-width="1"/>`).join('');
  return `
    <svg class="series-svg" viewBox="0 0 ${w} ${h + labelH}" role="img" aria-label="Tickets created and resolved per day over the last 14 days">
      <defs>
        <linearGradient id="createdFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#2563eb" stop-opacity="0.25"/>
          <stop offset="1" stop-color="#2563eb" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${grid}
      <polygon points="${createdPts} ${x(series.length - 1).toFixed(1)},${h} ${pad},${h}" fill="url(#createdFill)"/>
      <polyline points="${createdPts}" fill="none" stroke="#2563eb" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="${resolvedPts}" fill="none" stroke="#16a34a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
      ${labels}
    </svg>`;
}

async function loadReports() {
  const host = $('#reports-body');
  host.innerHTML = `<div class="stat-grid">${'<div class="stat"><div class="skeleton" style="height:1.6rem;width:60%"></div><div class="skeleton" style="height:.7rem;width:85%;margin-top:.5rem"></div></div>'.repeat(6)}</div><div class="skeleton" style="height:11rem"></div>`;
  try {
    const r = await api.run('reportSummary');
    const maxStatus = Math.max(1, ...Object.values(r.byStatus ?? {}));
    const first = r.sla.firstResponse;
    const res = r.sla.resolution;
    const slaClass = (v) => (v == null ? '' : v >= 0.9 ? 'good' : 'bad');
    const slaTextClass = (v) => (v == null ? '' : v >= 0.9 ? 'sla-ok' : 'sla-bad');
    host.innerHTML = `
      <div class="stat-grid">
        <div class="stat accent"><div class="num">${r.totals.tickets}</div><div class="lbl">Tickets total</div><div class="sub">${r.totals.open} open right now</div></div>
        <div class="stat"><div class="num">${fmtMinutes(first.averageMinutes)}</div><div class="lbl">Avg first response</div><div class="sub">${first.sample} ticket${first.sample === 1 ? '' : 's'} measured</div></div>
        <div class="stat"><div class="num">${fmtMinutes(res.averageMinutes)}</div><div class="lbl">Avg resolution</div><div class="sub">${res.sample} ticket${res.sample === 1 ? '' : 's'} measured</div></div>
        <div class="stat ${slaClass(first.attainment)}"><div class="num ${slaTextClass(first.attainment)}">${first.attainment == null ? '—' : Math.round(first.attainment * 100) + '%'}</div><div class="lbl">First response in SLA</div><div class="sub">≤ ${fmtMinutes(r.sla.firstResponseMinutes)} target</div></div>
        <div class="stat ${slaClass(res.attainment)}"><div class="num ${slaTextClass(res.attainment)}">${res.attainment == null ? '—' : Math.round(res.attainment * 100) + '%'}</div><div class="lbl">Resolution in SLA</div><div class="sub">≤ ${fmtMinutes(r.sla.resolutionMinutes)} target</div></div>
      </div>
      <div class="bars">
        <h3 style="margin:0 0 .15rem;font-size:.72rem;text-transform:uppercase;letter-spacing:.1em;color:var(--muted)">Pipeline</h3>
        ${['open','pending','resolved','closed'].map((s) => { const n = r.byStatus?.[s] ?? 0; return `
          <div class="bar-row"><span>${s}</span><div class="bar-track"><div class="bar ${s}" style="width:${(n / maxStatus) * 100}%"></div></div><span style="font-variant-numeric:tabular-nums">${n}</span></div>`; }).join('')}
      </div>
      <div class="chart-card">
        <div class="chart-head">
          <h3>Last 14 days</h3>
          <div class="chart-legend"><span><span class="legend-dot" style="background:#2563eb"></span>created</span><span><span class="legend-dot" style="background:#16a34a"></span>resolved</span></div>
        </div>
        ${seriesChart(r.series)}
      </div>
      <div>
        <h3 style="margin:0 0 .4rem;font-size:.72rem;text-transform:uppercase;letter-spacing:.1em;color:var(--muted)">Workload</h3>
        ${r.perAgent.length ? `<table class="table"><thead><tr><th>Agent</th><th style="text-align:right">Assigned tickets</th></tr></thead><tbody>
          ${r.perAgent.map((a) => `<tr><td><span style="display:flex;align-items:center;gap:.5rem">${avatar(a.email, 'avatar avatar-xs')} ${escapeHtml(a.email)}</span></td><td style="text-align:right;font-variant-numeric:tabular-nums;font-weight:700">${a.count}</td></tr>`).join('')}
        </tbody></table>` : '<p class="muted">No tickets are assigned to anyone yet.</p>'}
        ${r.oldestOpen ? `<div class="oldest-banner" style="margin-top:.75rem">${icon('alert')}<span>Oldest open: <strong>#${r.oldestOpen.number}</strong> — ${escapeHtml(r.oldestOpen.subject)} (since ${fmtDateLong(r.oldestOpen.createdAt)})</span></div>` : ''}
      </div>`;
  } catch (error) {
    host.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
}

/* ───────────────────────── Audit ───────────────────────── */

$('#refresh-audit').addEventListener('click', loadAudit);

const eventPill = (event) => {
  const kind = String(event).split('.').pop();
  return `<span class="event-pill ${escapeHtml(kind)}">${escapeHtml(event)}</span>`;
};

async function loadAudit() {
  const body = $('#audit-rows');
  body.innerHTML = '<tr><td colspan="5"><div class="skeleton" style="height:.9rem;width:100%"></div></td></tr>'.repeat(5);
  try {
    const data = await api.run('listAudit');
    const rows = data.audit ?? [];
    body.innerHTML = rows.length
      ? rows.map((a) => `<tr><td class="audit-when">${fmtDate(a.at)}</td><td>${eventPill(a.event)}</td><td>${a.number ? '#' + escapeHtml(String(a.number)) : '—'}</td><td>${escapeHtml(a.actor ?? '—')}</td><td>${escapeHtml(a.summary ?? '')}</td></tr>`).join('')
      : '<tr><td colspan="5" class="muted" style="text-align:center;padding:2rem">No events yet — create a ticket and watch this fill up.</td></tr>';
  } catch (error) {
    body.innerHTML = `<tr><td colspan="5">${escapeHtml(error.message)}</td></tr>`;
  }
}
/* ───────────────────────── Staff administration ───────────────────────── */

async function loadStaff() {
  const admins = $('#staff-admins');
  const agents = $('#staff-agents');
  admins.innerHTML = '<li class="skeleton" style="height:2.4rem"></li>';
  agents.innerHTML = '<li class="skeleton" style="height:2.4rem"></li>';
  try {
    const data = await api.run('listStaff');
    const you = data.you?.email;
    const renderRow = (email, role) => `
      <li>
        <span class="staff-member">${avatar(email, 'avatar avatar-sm')}<span class="staff-member-email">${escapeHtml(email)}${email === you ? ' <span class="muted">(you)</span>' : ''}</span></span>
        <button class="btn btn-ghost btn-sm" data-remove="${escapeHtml(email)}" ${data.admins.length === 1 && role === 'admin' ? 'disabled title="Cannot remove the last administrator"' : ''}>Remove</button>
      </li>`;
    admins.innerHTML = data.admins.map((e) => renderRow(e, 'admin')).join('');
    agents.innerHTML = data.agents.length
      ? data.agents.map((e) => renderRow(e, 'agent')).join('')
      : '<li class="muted">No agents yet — add the first above.</li>';
    $('#admin-count').textContent = data.admins.length;
    $('#agent-count').textContent = data.agents.length;
    $$('[data-remove]', $('#tab-staff')).forEach((btn) =>
      btn.addEventListener('click', () => removeStaffMember(btn.dataset.remove))
    );
  } catch (error) {
    admins.innerHTML = `<li class="muted">${escapeHtml(error.message)}</li>`;
    agents.innerHTML = '';
  }
}

async function removeStaffMember(email) {
  if (!confirm(`Remove ${email} from staff? They keep their account but lose console access.`)) return;
  try {
    await api.run('setStaff', { email, role: 'none' });
    toast(`${email} removed from staff`, 'success');
    $('#staff-note').textContent = '';
    await loadStaff();
  } catch (error) {
    toast(error.message, 'error');
  }
}

$('#staff-add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#staff-add-email').value.trim().toLowerCase();
  const role = $('#staff-add-role').value;
  try {
    await api.run('setStaff', { email, role });
    toast(`${email.split('@')[0]} is now ${role === 'admin' ? 'an administrator' : 'an agent'}`, 'success');
    $('#staff-add-note').textContent = '';
    $('#staff-add-email').value = '';
    closeModal('modal-staff-add');
    await loadStaff();
  } catch (error) {
    $('#staff-add-note').textContent = error.message;
    toast(error.message, 'error');
  }
});

/* ───────────────────────── Command palette ───────────────────────── */

const palette = $('#palette');
const paletteInput = $('#palette-input');
const paletteList = $('#palette-list');
let paletteItems = [];
let paletteIndex = 0;

const ICON_BY_TAB = { my: 'inbox', console: 'layers', reports: 'chart', audit: 'file', staff: 'shield' };
const LABEL_BY_TAB = { my: 'My requests', console: 'Queue', reports: 'Reports', audit: 'Audit', staff: 'Staff' };

function staticPaletteItems() {
  const items = [
    { icon: 'plus', label: 'New ticket', hint: 'c', run: () => openModal('modal-new-ticket') }
  ];
  items.push({ icon: 'inbox', label: 'Go to My requests', hint: 'g m', run: () => switchTab('my') });
  if (api.isStaff) {
    items.push({ icon: 'layers', label: 'Go to Queue', hint: 'g q', run: () => switchTab('console') });
    items.push({ icon: 'chart', label: 'Go to Reports', hint: 'g r', run: () => switchTab('reports') });
    items.push({ icon: 'file', label: 'Go to Audit', hint: 'g a', run: () => switchTab('audit') });
  }
  if (api.isAdmin) {
    items.push({ icon: 'shield', label: 'Go to Staff', hint: 'g s', run: () => switchTab('staff') });
  }
  return items;
}

function renderPalette(items) {
  paletteItems = items;
  paletteIndex = 0;
  if (!items.length) {
    paletteList.innerHTML = '<li class="palette-empty">Nothing matches. Try a ticket number like “#1012”, or a word from the subject.</li>';
    return;
  }
  paletteList.innerHTML = items
    .map((item, i) => `
      <li class="palette-item${i === 0 ? ' selected' : ''}" data-index="${i}" role="option">
        <span class="palette-item-icon">${icon(item.icon)}</span>
        <span>${escapeHtml(item.label)}</span>
        ${item.hint ? `<small>${escapeHtml(item.hint)}</small>` : ''}
      </li>`)
    .join('');
}

function selectPaletteItem(index) {
  paletteIndex = Math.max(0, Math.min(paletteItems.length - 1, index));
  $$('.palette-item', paletteList).forEach((el, i) => el.classList.toggle('selected', i === paletteIndex));
  $('.palette-item.selected', paletteList)?.scrollIntoView({ block: 'nearest' });
}

function runPaletteItem(index) {
  const item = paletteItems[index];
  if (!item) return;
  closePalette();
  item.run();
}

let paletteSearchTimer = null;
async function updatePalette(query) {
  const q = query.trim().toLowerCase();
  const statics = staticPaletteItems();
  if (!q) return renderPalette(statics);

  const needle = q.replace(/^#/, '');
  const base = statics.filter((item) => item.label.toLowerCase().includes(q));

  // Ticket search — debounced, capped at 7 results.
  clearTimeout(paletteSearchTimer);
  paletteSearchTimer = setTimeout(async () => {
    let ticketItems = [];
    try {
      const data = await api.run('listTickets', null, { q: needle });
      ticketItems = (data.tickets ?? []).slice(0, 7).map((t) => ({
        icon: 'inbox',
        label: `#${escapeHtml(String(t.number))} — ${escapeHtml(t.subject)}`,
        hint: t.status,
        run: () => openTicket(t.id)
      }));
    } catch { /* search is best-effort */ }
    // Only re-render if the input still holds this query.
    if (paletteInput.value.trim().toLowerCase() === q) {
      renderPalette([...base, ...ticketItems]);
    }
  }, 180);

  renderPalette(base);
}

function openPalette() {
  palette.classList.remove('hidden');
  paletteInput.value = '';
  renderPalette(staticPaletteItems());
  setTimeout(() => paletteInput.focus(), 30);
}
function closePalette() {
  palette.classList.add('hidden');
}
function togglePalette() {
  palette.classList.contains('hidden') ? openPalette() : closePalette();
}

$('#open-palette').addEventListener('click', openPalette);
$('#palette-scrim').addEventListener('click', closePalette);
paletteInput.addEventListener('input', (e) => updatePalette(e.target.value));
paletteInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); selectPaletteItem(paletteIndex + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); selectPaletteItem(paletteIndex - 1); }
  else if (e.key === 'Enter') { e.preventDefault(); runPaletteItem(paletteIndex); }
  else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
});
paletteList.addEventListener('click', (e) => {
  const item = e.target.closest('.palette-item');
  if (item) runPaletteItem(Number(item.dataset.index));
});
paletteList.addEventListener('mousemove', (e) => {
  const item = e.target.closest('.palette-item');
  if (item) selectPaletteItem(Number(item.dataset.index));
});

/* ───────────────────────── Keyboard shortcuts ───────────────────────── */

let gPending = false;
let gTimer = null;
const G_MAP = { q: 'console', r: 'reports', a: 'audit', s: 'staff', m: 'my' };

document.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    togglePalette();
    return;
  }
  if (e.key === 'Escape') {
    const open = $$('.modal-backdrop:not(.hidden)');
    if (open.length) {
      e.preventDefault();
      for (const el of open) el.classList.add('hidden');
      state.lastFocus?.focus?.();
      return;
    }
  }
  if (e.key === 'Tab') {
    const scopes = $$('.modal-backdrop:not(.hidden)');
    if (!palette.classList.contains('hidden')) scopes.push(palette);
    const scope = scopes[scopes.length - 1];
    if (scope) {
      const focusables = $$('a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])', scope);
      if (focusables.length) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || !scope.contains(active))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (active === last || !scope.contains(active))) { e.preventDefault(); first.focus(); }
      }
    }
  }
  const tag = document.activeElement?.tagName ?? '';
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag);
  if (typing) {
    if (e.key === 'Escape') document.activeElement.blur();
    return;
  }
  if (e.key === 'Escape') { closePalette(); return; }

  if (e.key === 'g') {
    gPending = true;
    clearTimeout(gTimer);
    gTimer = setTimeout(() => { gPending = false; }, 900);
    return;
  }
  if (gPending && G_MAP[e.key]) {
    const target = G_MAP[e.key];
    if (target === 'console' || target === 'reports' || target === 'audit') {
      e.preventDefault();
      if (api.isStaff) switchTab(target);
    } else if (target === 'staff') {
      e.preventDefault();
      if (api.isAdmin) switchTab('staff');
    } else {
      e.preventDefault();
      switchTab(target);
    }
    gPending = false;
    return;
  }
  if (e.key === 'c' && !mod) {
    e.preventDefault();
    openModal('modal-new-ticket');
    return;
  }
  if (e.key === '/' && api.isStaff) {
    e.preventDefault();
    switchTab('console');
    $('#q-search').focus();
  }
});

/* ───────────────────────── Top chrome ───────────────────────── */

$('#tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab');
  if (btn) switchTab(btn.dataset.tab);
});
$('#signout').addEventListener('click', () => api.logout());
$('#signout-mobile').addEventListener('click', () => api.logout());
$('#claim-signout').addEventListener('click', () => api.logout());
$('#refresh-queue').addEventListener('click', loadQueue);
$('#my-new-request').addEventListener('click', () => openModal('modal-new-ticket'));
$('#open-staff-add').addEventListener('click', () => openModal('modal-staff-add'));

// Delegation for dynamically rendered "New request" buttons (empty states)
document.addEventListener('click', (e) => {
  if (e.target.closest('#empty-new-request')) openModal('modal-new-ticket');
});

$('#signin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submit = $('#signin-submit');
  const label = $('.btn-label', submit);
  submit.disabled = true;
  if (label) label.textContent = 'Sending…';
  $('#signin-note').textContent = '';
  try {
    await api.login($('#signin-email').value.trim().toLowerCase());
    $('#signin-note').textContent = 'If that address has an account, a sign-in link is on its way. Check your inbox (in local development, your SMTP sink logs the link).';
    toast('Magic link sent', 'success');
  } catch (error) {
    $('#signin-note').textContent = error.message;
    toast(error.message, 'error');
  } finally {
    submit.disabled = false;
    if (label) label.textContent = 'Email me a sign-in link';
  }
});

$('#claim-admin-btn').addEventListener('click', async () => {
  const btn = $('#claim-admin-btn');
  btn.disabled = true;
  $('#claim-note').textContent = '';
  try {
    await api.run('claimAdmin', {});
    toast('You are the administrator', 'success');
    await boot();
  } catch (error) {
    $('#claim-note').textContent = error.message;
    btn.disabled = false;
  }
});

/* ───────────────────────── Boot ───────────────────────── */

async function boot() {
  if (!api.token) return showView('view-signin');

  try {
    await api.whoami();
  } catch {
    api.clearTokens();
    return showView('view-signin');
  }

  // Are we staff? list-staff 403s for plain requesters — that is the probe.
  try {
    const staff = await api.run('listStaff');
    api.isStaff = true;
    api.isAdmin = Boolean(staff.you?.admin);
  } catch (error) {
    api.isStaff = false;
    api.isAdmin = false;
    if (error.status === 403) {
      try {
        const setup = await api.run('setupStatus');
        if (!setup.claimed) {
          paintRoleChrome();
          return showView('view-claim');
        }
      } catch { /* fall through to the app */ }
    }
  }

  paintRoleChrome();
  showView('view-app');
  switchTab(api.isStaff ? 'console' : 'my');
  refreshCounts();
}

boot();

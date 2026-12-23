/* MolnOS Helpdesk — vanilla JS, no build step, no framework. */

const API_BASE = window.location.origin;
const APP_ID = 'helpdsk1';
const APP_NAME = 'MolnOS Helpdesk';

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

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString() : '—');
const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const minutesAgo = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
const fmtAge = (iso) => {
  const m = minutesAgo(iso);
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

  /** Invoke an app function. Payload → POST; no payload → GET (optionally with query). */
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

/* ───────────────────────── View plumbing ───────────────────────── */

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
}

const state = {
  tab: 'my',
  queue: { status: '', q: '', assignee: '', priority: '' },
  currentTicketId: null
};

function paintRoleChrome() {
  $$('.staff-only').forEach((el) => el.classList.toggle('hidden', !api.isStaff));
  $$('.admin-only').forEach((el) => el.classList.toggle('hidden', !api.isAdmin));
  $('#who').textContent = api.userIdentity?.email ?? '';
}

/* ───────────────────────── Ticket rendering helpers ───────────────────────── */

function ticketItem(ticket, onSelect) {
  const li = document.createElement('li');
  li.className = 'ticket-item';
  li.tabIndex = 0;
  li.innerHTML = `
    <span class="ticket-num">#${ticket.number}</span>
    <span class="ticket-subject">${escapeHtml(ticket.subject)}</span>
    <span class="ticket-meta">${escapeHtml(ticket.requester)} · updated ${fmtAge(ticket.updatedAt)} ago · ${ticket.replyCount ?? 0} repl${ticket.replyCount === 1 ? 'y' : 'ies'}</span>
    <span class="ticket-side">
      <span class="badge ${escapeHtml(ticket.status)}">${escapeHtml(ticket.status)}</span>
      <span class="priority ${escapeHtml(ticket.priority)}">${escapeHtml(ticket.priority)}</span>
    </span>`;
  li.addEventListener('click', onSelect);
  li.addEventListener('keydown', (e) => { if (e.key === 'Enter') onSelect(); });
  return li;
}

function emptyList(container, text) {
  container.innerHTML = `<li class="empty-state">${escapeHtml(text)}</li>`;
}

function renderTicketList(container, tickets, onSelect, emptyText) {
  container.innerHTML = '';
  if (!tickets.length) return emptyList(container, emptyText);
  for (const ticket of tickets) container.appendChild(ticketItem(ticket, () => onSelect(ticket.id)));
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
  submit.disabled = true;
  $('#nt-note').textContent = '';
  try {
    const attachments = [];
    for (const file of pendingNewAttachments) {
      attachments.push(await uploadFile(file));
    }
    const { id, number } = await api.run('createTicket', {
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
    $('#nt-note').textContent = `Request #${number} submitted. It appears below — an agent will get to it here.`;
    await loadMyTickets();
  } catch (error) {
    $('#nt-note').textContent = error.message || 'Could not create the ticket.';
  } finally {
    submit.disabled = false;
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
  list.innerHTML = '<li class="empty-state">Loading…</li>';
  try {
    const data = await api.run('listTickets');
    renderTicketList(list, data.tickets ?? [], (id) => openTicket(id), 'No requests yet. File your first one above.');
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
$('#q-search').addEventListener('input', debounce(() => { state.queue.q = $('#q-search').value.trim(); loadQueue(); }, 300));
$('#q-assignee').addEventListener('change', () => { state.queue.assignee = $('#q-assignee').value; loadQueue(); });
$('#q-priority').addEventListener('change', () => { state.queue.priority = $('#q-priority').value; loadQueue(); });
$('#refresh-queue').addEventListener('click', loadQueue);

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

async function loadQueue() {
  const list = $('#queue-tickets');
  list.innerHTML = '<li class="empty-state">Loading…</li>';
  try {
    const data = await api.run('listTickets', null, queueQuery());
    renderTicketList(list, data.tickets ?? [], (id) => openTicket(id, 'queue'), 'Nothing matches. Enjoy the quiet.');
  } catch (error) {
    list.innerHTML = `<li class="empty-state">Failed to load: ${escapeHtml(error.message)}</li>`;
  }
}
/* ───────────────────────── Ticket detail ───────────────────────── */

async function openTicket(id, context = state.tab) {
  state.currentTicketId = id;
  const target = context === 'queue' ? $('#queue-detail') : $('#tab-ticket .panel');
  if (context !== 'queue') switchTabPanel('ticket');
  target.innerHTML = '<div class="empty-detail">Loading ticket…</div>';
  try {
    const data = await api.run('getTicket', { id });
    renderTicketDetail(target, data);
  } catch (error) {
    target.innerHTML = `<div class="empty-detail">${escapeHtml(error.message)}</div>`;
  }
}

function switchTabPanel(name) {
  for (const t of TABS) {
    const panel = $(`#tab-${t}`);
    if (panel) panel.classList.toggle('hidden', t !== name);
  }
  $$('.tab').forEach((el) => el.classList.toggle('active', el.dataset.tab === name));
  state.tab = name;
}

function staffOptions(emails) {
  const me = api.userIdentity?.email;
  const all = [...new Set([me, ...(emails ?? [])].filter(Boolean))];
  return all.map((e) => `<option value="${escapeHtml(e)}">${escapeHtml(e)}${e === me ? ' (me)' : ''}</option>`).join('');
}

async function renderTicketDetail(container, data) {
  const { ticket, replies, activity, you } = data;
  const myEmail = api.userIdentity?.email;
  const iAmStaff = Boolean(you?.staff);
  const canStaff = iAmStaff;
  const canRequesterClose = !iAmStaff && ticket.requester === myEmail && ['open', 'pending'].includes(ticket.status);

  // Staff need the roster for the assignee dropdown and the canned list.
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

  const attachmentsHtml = (list) =>
    (list ?? [])
      .map(
        (a) =>
          `<a href="${API_BASE}/storage/buckets/helpdesk-attachments/objects/${escapeHtml(
            String(a.key).split('/').map(encodeURIComponent).join('/')
          )}" target="_blank" rel="noopener">📎 ${escapeHtml(a.name)}</a>`
      )
      .join('');

  container.innerHTML = `
    <div class="ticket-head">
      <div class="badges">
        <span class="ticket-num">#${ticket.number}</span>
        <span class="badge ${escapeHtml(ticket.status)}">${escapeHtml(ticket.status)}</span>
        <span class="priority ${escapeHtml(ticket.priority)}">${escapeHtml(ticket.priority)}</span>
        ${ticket.assignee ? `<span class="muted">assigned to <strong>${escapeHtml(ticket.assignee)}</strong></span>` : '<span class="muted">unassigned</span>'}
      </div>
      <h1>${escapeHtml(ticket.subject)}</h1>
      <div class="muted">Opened by ${escapeHtml(ticket.requester)} · ${fmtDate(ticket.createdAt)}</div>
      ${ticket.tags?.length ? `<div class="muted">Tags: ${ticket.tags.map(escapeHtml).join(', ')}</div>` : ''}
    </div>
    <div class="thread" id="thread"></div>
    <form class="reply-box" id="reply-form">
      <textarea id="reply-body" rows="3" required maxlength="5000" placeholder="${canStaff ? 'Reply to the customer, or check “internal note” for a staff-only note' : 'Add a comment…'}"></textarea>
      <div class="reply-tools">
        ${canStaff ? `
          <label class="internal-toggle"><input type="checkbox" id="reply-internal" /> Internal note (staff only)</label>
          <div class="canned-picker">
            <select id="canned-select" aria-label="Insert canned response">
              <option value="">Insert canned response…</option>
              ${canned.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-ghost btn-sm" id="manage-canned">Manage</button>
          </div>` : ''}
        <label class="attach-btn">
          <input id="reply-attachments" type="file" multiple accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/csv,application/zip" hidden />
          Attach files
        </label>
        <span id="reply-files" class="file-chips"></span>
        <button type="submit" class="btn btn-primary" id="reply-submit">${canStaff ? 'Send' : 'Comment'}</button>
      </div>
      <div id="canned-editor" class="canned-editor hidden"></div>
      <p id="reply-note" class="signin-note"></p>
    </form>
    ${canStaff ? `
      <div class="sidebar">
        <div><label>Status</label>
          <select id="sb-status">${['open','pending','resolved','closed'].map((s) => `<option value="${s}" ${s === ticket.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>
        <div><label>Assignee</label>
          <select id="sb-assignee">
            <option value="" ${!ticket.assignee ? 'selected' : ''}>Unassigned</option>
            <option value="me">Me</option>
            ${staffOptions(staffEmails)}
          </select>
        </div>
        <div><label>Priority</label>
          <select id="sb-priority">${['low','normal','high','urgent'].map((p) => `<option value="${p}" ${p === ticket.priority ? 'selected' : ''}>${p}</option>`).join('')}</select>
        </div>
        <div><label>Tags (comma-separated)</label>
          <input id="sb-tags" type="text" value="${escapeHtml((ticket.tags ?? []).join(', '))}" maxlength="200" />
        </div>
        <div><label>&nbsp;</label><button class="btn btn-primary" id="sb-apply">Apply changes</button></div>
      </div>` : canRequesterClose ? `
      <div class="sidebar">
        <div><label>&nbsp;</label><button class="btn btn-ghost" id="requester-resolve">Mark resolved</button></div>
        <div><label>&nbsp;</label><button class="btn btn-ghost" id="requester-close">Close ticket</button></div>
      </div>` : ''}
    <div class="timeline">
      <strong>Timeline</strong>
      <ul>${activity.map((a) => `<li>${fmtDate(a.createdAt)} — ${escapeHtml(a.summary)} <span class="muted">(${escapeHtml(a.actor)})</span></li>`).join('')}</ul>
    </div>`;

  // Thread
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
      <div class="bubble-head"><strong>${escapeHtml(entry.author)}</strong><span>${fmtDate(entry.at)}</span>${entry.internal ? '<span class="badge pending">internal</span>' : ''}</div>
      <div class="bubble-body">${escapeHtml(entry.body)}</div>
      <div class="bubble-attachments">${attachmentsHtml(entry.attachments)}</div>`;
    thread.appendChild(div);
  }

  // Reply attachments
  const replyAttachments = [];
  const replyFilesHost = $('#reply-files', container);
  $('#reply-attachments', container).addEventListener('change', (e) => {
    for (const file of e.target.files ?? []) replyAttachments.push(file);
    replyFilesHost.innerHTML = replyAttachments.map((f) => `<span class="file-chip">${escapeHtml(f.name)}</span>`).join('');
    e.target.value = '';
  });

  // Canned picker
  if (canStaff) {
    $('#canned-select', container).addEventListener('change', (e) => {
      const id = e.target.value;
      if (!id) return;
      const c = canned.find((x) => x.id === id);
      if (c) $('#reply-body', container).value += ($('#reply-body', container).value ? '\n\n' : '') + c.body;
      e.target.value = '';
    });
    $('#manage-canned', container).addEventListener('click', () => toggleCannedEditor(container, canned));
  }

  // Reply submit
  $('#reply-form', container).addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = $('#reply-submit', container);
    button.disabled = true;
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
      await openTicket(ticket.id, state.tab === 'console' ? 'queue' : 'ticket');
      if (state.tab === 'console') loadQueue();
    } catch (error) {
      $('#reply-note', container).textContent = error.message || 'Could not send the reply.';
      button.disabled = false;
    }
  });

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
          tags: $('#sb-tags', container).value.split(',').map((t) => t.trim()).filter(Boolean)
        });
        await openTicket(ticket.id, 'queue');
        loadQueue();
      } catch (error) {
        alert(error.message || 'Could not apply changes');
        sbApply.disabled = false;
      }
    });
  }

  // Requester quick actions
  const reqResolve = $('#requester-resolve', container);
  if (reqResolve) reqResolve.addEventListener('click', () => requesterSetStatus(ticket.id, 'resolved'));
  const reqClose = $('#requester-close', container);
  if (reqClose) reqClose.addEventListener('click', () => requesterSetStatus(ticket.id, 'closed'));
}

async function requesterSetStatus(ticketId, status) {
  try {
    await api.run('updateTicket', { ticketId, status });
    await openTicket(ticketId, 'ticket');
  } catch (error) {
    alert(error.message || 'Could not update the ticket');
  }
}

function toggleCannedEditor(container, canned) {
  const host = $('#canned-editor', container);
  if (!host.classList.contains('hidden')) { host.classList.add('hidden'); return; }
  host.innerHTML = `
    <strong>Manage canned responses</strong>
    <ul id="canned-list" class="staff-list">
      ${canned.map((c) => `<li><span>${escapeHtml(c.title)}</span><span><button class="btn btn-ghost btn-sm" data-edit="${escapeHtml(c.id)}">Edit</button> <button class="btn btn-danger btn-sm" data-del="${escapeHtml(c.id)}">Delete</button></span></li>`).join('')}
    </ul>
    <input id="canned-title" type="text" placeholder="Title" maxlength="80" />
    <textarea id="canned-body" rows="2" placeholder="Response text" maxlength="4000"></textarea>
    <div><button class="btn btn-primary btn-sm" id="canned-save">Save response</button> <span id="canned-note" class="muted"></span></div>`;
  host.classList.remove('hidden');
  let editingId = null;
  host.addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit]')?.dataset.edit;
    const delId = e.target.closest('[data-del]')?.dataset.del;
    if (editId) {
      const c = canned.find((x) => x.id === editId);
      if (c) { editingId = c.id; $('#canned-title', host).value = c.title; $('#canned-body', host).value = c.body; }
    } else if (delId) {
      await api.run('deleteCanned', { id: delId });
      $('#manage-canned', container).click(); // close
      $('#manage-canned', container).click(); // reopen with fresh list
    } else if (e.target.closest('#canned-save')) {
      await api.run('saveCanned', { id: editingId ?? undefined, title: $('#canned-title', host).value, body: $('#canned-body', host).value });
      $('#canned-note', host).textContent = 'Saved.';
    }
  });
}
/* ───────────────────────── Reports ───────────────────────── */

$('#refresh-reports').addEventListener('click', loadReports);

async function loadReports() {
  const host = $('#reports-body');
  host.innerHTML = '<div class="empty-state">Crunching the numbers…</div>';
  try {
    const r = await api.run('reportSummary');
    const maxStatus = Math.max(1, ...Object.values(r.byStatus));
    const first = r.sla.firstResponse;
    const res = r.sla.resolution;
    host.innerHTML = `
      <div class="stat-grid">
        <div class="stat"><div class="num">${r.totals.tickets}</div><div class="lbl">Tickets total</div></div>
        <div class="stat"><div class="num">${r.totals.open}</div><div class="lbl">Open right now</div></div>
        <div class="stat"><div class="num">${first.averageMinutes == null ? '—' : fmtMinutes(first.averageMinutes)}</div><div class="lbl">Avg first response</div></div>
        <div class="stat"><div class="num">${res.averageMinutes == null ? '—' : fmtMinutes(res.averageMinutes)}</div><div class="lbl">Avg resolution</div></div>
        <div class="stat"><div class="num ${first.attainment == null ? '' : first.attainment >= 0.9 ? 'sla-ok' : 'sla-bad'}">${first.attainment == null ? '—' : Math.round(first.attainment * 100) + '%'}</div><div class="lbl">First response in SLA (${first.sample})</div></div>
        <div class="stat"><div class="num ${res.attainment == null ? '' : res.attainment >= 0.9 ? 'sla-ok' : 'sla-bad'}">${res.attainment == null ? '—' : Math.round(res.attainment * 100) + '%'}</div><div class="lbl">Resolution in SLA (${res.sample})</div></div>
      </div>
      <div>
        <h3>Pipeline</h3>
        <div class="bars">
          ${['open','pending','resolved','closed'].map((s) => `
            <div class="bar-row"><span>${s}</span><div class="bar ${s}" style="width:${(r.byStatus[s] / maxStatus) * 100}%"></div><span>${r.byStatus[s]}</span></div>`).join('')}
        </div>
      </div>
      <div>
        <h3>Last 14 days — created <span class="muted">vs</span> resolved</h3>
        <div class="series">
          ${r.series.map((d) => `<div class="series-col" title="${escapeHtml(d.day)}: ${d.created} created, ${d.resolved} resolved">
              <div class="series-bar" style="height:${Math.min(40, d.created * 4 + 1)}px; opacity:.55"></div>
              <div class="series-bar resolved" style="height:${Math.min(40, d.resolved * 4 + 1)}px"></div>
            </div>`).join('')}
        </div>
        <div class="series-axis">${r.series.map((d) => `<span>${fmtDay(d.day)}</span>`).join('')}</div>
      </div>
      <div>
        <h3>Workload</h3>
        ${r.perAgent.length ? `<table class="table"><thead><tr><th>Agent</th><th>Assigned tickets</th></tr></thead><tbody>
          ${r.perAgent.map((a) => `<tr><td>${escapeHtml(a.email)}</td><td>${a.count}</td></tr>`).join('')}
        </tbody></table>` : '<p class="muted">No tickets are assigned to anyone yet.</p>'}
        ${r.oldestOpen ? `<p class="muted">Oldest open: <strong>#${r.oldestOpen.number}</strong> — ${escapeHtml(r.oldestOpen.subject)} (since ${fmtDate(r.oldestOpen.createdAt)})</p>` : ''}
      </div>`;
  } catch (error) {
    host.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
}

/* ───────────────────────── Audit ───────────────────────── */

$('#refresh-audit').addEventListener('click', loadAudit);

async function loadAudit() {
  const body = $('#audit-rows');
  body.innerHTML = '<tr><td colspan="5">Loading…</td></tr>';
  try {
    const data = await api.run('listAudit');
    const rows = data.audit ?? [];
    body.innerHTML = rows.length
      ? rows.map((a) => `<tr><td>${fmtDate(a.at)}</td><td>${escapeHtml(a.event)}</td><td>${a.number ? '#' + escapeHtml(String(a.number)) : '—'}</td><td>${escapeHtml(a.actor ?? '—')}</td><td>${escapeHtml(a.summary ?? '')}</td></tr>`).join('')
      : '<tr><td colspan="5" class="muted">No events yet — create a ticket and watch this fill up.</td></tr>';
  } catch (error) {
    body.innerHTML = `<tr><td colspan="5">${escapeHtml(error.message)}</td></tr>`;
  }
}

/* ───────────────────────── Staff administration ───────────────────────── */

$('#refresh-staff') && $('#refresh-staff').addEventListener('click', loadStaff);

async function loadStaff() {
  const admins = $('#staff-admins');
  const agents = $('#staff-agents');
  admins.innerHTML = '<li class="muted">Loading…</li>';
  agents.innerHTML = '';
  try {
    const data = await api.run('listStaff');
    const you = data.you?.email;
    const renderRow = (email, role) => `
      <li><span>${escapeHtml(email)}${email === you ? ' (you)' : ''}</span>
        <button class="btn btn-ghost btn-sm" data-remove="${escapeHtml(email)}" ${data.admins.length === 1 && role === 'admin' ? 'disabled title="Cannot remove the last administrator"' : ''}>Remove</button>
      </li>`;
    admins.innerHTML = data.admins.map((e) => renderRow(e, 'admin')).join('');
    agents.innerHTML = data.agents.length
      ? data.agents.map((e) => renderRow(e, 'agent')).join('')
      : '<li class="muted">No agents yet.</li>';
    $$('[data-remove]', $('#tab-staff')).forEach((btn) =>
      btn.addEventListener('click', () => removeStaffMember(btn.dataset.remove))
    );
  } catch (error) {
    admins.innerHTML = `<li class="muted">${escapeHtml(error.message)}</li>`;
  }
}

async function removeStaffMember(email) {
  if (!confirm(`Remove ${email} from staff?`)) return;
  try {
    await api.run('setStaff', { email, role: 'none' });
    $('#staff-note').textContent = `${email} removed from staff.`;
    await loadStaff();
  } catch (error) {
    $('#staff-note').textContent = error.message;
  }
}

$('#staff-add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#staff-add-email').value.trim().toLowerCase();
  const role = $('#staff-add-role').value;
  try {
    await api.run('setStaff', { email, role });
    $('#staff-note').textContent = `${email} is now ${role === 'admin' ? 'an administrator' : 'an agent'}.`;
    $('#staff-add-email').value = '';
    await loadStaff();
  } catch (error) {
    $('#staff-note').textContent = error.message;
  }
});

/* ───────────────────────── Tabs & chrome ───────────────────────── */

$('#tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab');
  if (btn) switchTab(btn.dataset.tab);
});
$('#signout').addEventListener('click', () => api.logout());
$('#claim-signout').addEventListener('click', () => api.logout());

$('#signin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submit = $('#signin-submit');
  submit.disabled = true;
  $('#signin-note').textContent = '';
  try {
    await api.login($('#signin-email').value.trim().toLowerCase());
    $('#signin-note').textContent = 'If that address has an account, a sign-in link is on its way. Check your inbox (in local development, your SMTP sink logs the link).';
  } catch (error) {
    $('#signin-note').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

$('#claim-admin-btn').addEventListener('click', async () => {
  const btn = $('#claim-admin-btn');
  btn.disabled = true;
  $('#claim-note').textContent = '';
  try {
    await api.run('claimAdmin', {});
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

  // Are we staff? list-staff 403s for plain requesters — that's the probe.
  try {
    const staff = await api.run('listStaff');
    api.isStaff = true;
    api.isAdmin = Boolean(staff.you?.admin);
  } catch (error) {
    api.isStaff = false;
    api.isAdmin = false;
    if (error.status === 403) {
      // Not staff — but is this install unclaimed? Then offer the claim.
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
}

boot();

import { config } from './config.mjs';

/**
 * @description Resolve the caller's verified identity from a Bearer token
 * supplied by the app (never trusted from the request body).
 *
 * Why a custom header: app-facing functions run unauthenticated at the
 * MolnOS layer (`allowUnauthenticated: true`), because the base `user`
 * role cannot invoke functions — it holds no `functions.function.execute`.
 * The user's access token travels in `x-user-token`, a header MolnOS does
 * not treat as invocation auth; the function introspects it against the
 * Identity service via `GET /identity/whoami`. A missing/forged token
 * fails whoami and the handler returns 401.
 */
export async function getCaller(headers) {
  const raw = headers?.['x-user-token'] ?? headers?.authorization;
  if (typeof raw !== 'string' || !raw.trim()) return null;

  const authorization = raw.trim().toLowerCase().startsWith('bearer ')
    ? raw.trim()
    : `Bearer ${raw.trim()}`;

  let response;
  try {
    response = await fetch(`${config.apiBaseUrl}/identity/whoami`, {
      headers: { authorization }
    });
  } catch (error) {
    throw new Error(
      `identity introspection request failed at ${config.apiBaseUrl}/identity/whoami (${error?.message ?? error})`
    );
  }

  if (!response.ok) return null;

  // Mikro 0.2.15: Response body promises (.json/.text) are native thenables
  // without user-accessible .then/.catch/.finally — `await` handles them,
  // property access does not. Use try/await everywhere for body reads.
  let identity = null;
  try {
    identity = await response.json();
  } catch {
    identity = null;
  }
  const email = identity?.metadata?.email;
  if (!email) return null;
  return { email, id: identity?.id ?? identity?.sub ?? identity?.userId ?? null };
}

/**
 * Mikro-safe string comparison (ISO timestamps, titles). The Mikro profile
 * implements String.prototype.localeCompare, but it is not ICU-aware — it is
 * code-unit order, the same order `<`/`>` use. This keeps the comparison
 * explicit and independent of the runtime's collation semantics.
 */
export const compareStrings = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** @returns {Promise<any|null>} value, or null when the key does not exist (404). */
export async function kvGet(databases, table, key) {
  try {
    return await databases.get(table, key);
  } catch (error) {
    const text = error?.message ?? '';
    if (/\b404\b/.test(text)) return null;
    throw error;
  }
}

export async function kvGetAll(databases, table) {
  const rows = await databases.get(table);
  return Array.isArray(rows) ? rows : [];
}

/** Convenience: uniform error return for handlers. */
export function err(statusCode, error, extra) {
  return { statusCode, body: { error, ...(extra ?? {}) } };
}

/** Read the staff roster. Unclaimed install → { claimed: false }. */
export async function readStaff(databases) {
  const staff = await kvGet(databases, config.tables.meta, 'staff');
  if (!staff || !Array.isArray(staff.admins)) {
    return { claimed: false, admins: [], agents: [] };
  }
  return { claimed: true, admins: staff.admins, agents: staff.agents ?? [] };
}

export function isStaffMember(email, staff) {
  return staff.admins.includes(email) || staff.agents.includes(email);
}
export function isAdminMember(email, staff) {
  return staff.admins.includes(email);
}

/** Guard: caller must be an authenticated staff member. Returns either staff or an error response. */
export async function requireStaff(databases, caller) {
  const staff = await readStaff(databases);
  if (!staff.claimed || !isStaffMember(caller.email, staff)) {
    return { error: err(403, 'Staff access required') };
  }
  return { staff };
}

/** Guard: caller must be an authenticated admin (first-run claim excepted — see claim-admin). */
export async function requireAdmin(databases, caller) {
  const staff = await readStaff(databases);
  if (!staff.claimed || !isAdminMember(caller.email, staff)) {
    return { error: err(403, 'Administrator access required') };
  }
  return { staff };
}

/**
 * @description Secondary index maintenance: idx table rows are JSON arrays
 * of ticket ids. Read-modify-write — fine at demo scale on a single node;
 * concurrent status changes to the *same* ticket can interleave, which is
 * why every mutation flow rewrites the ticket row first, then re-derives
 * indexes, then lets the requester-facing list come from the ticket row
 * itself rather than trusting the index blindly (see list-tickets).
 */
export async function indexAdd(databases, indexKey, ticketId) {
  const current = (await kvGet(databases, config.tables.index, indexKey)) ?? [];
  if (!current.includes(ticketId)) {
    await databases.write(config.tables.index, indexKey, [...current, ticketId]);
  }
}

export async function indexRemove(databases, indexKey, ticketId) {
  const current = await kvGet(databases, config.tables.index, indexKey);
  if (Array.isArray(current) && current.includes(ticketId)) {
    await databases.write(
      config.tables.index,
      indexKey,
      current.filter((id) => id !== ticketId)
    );
  }
}

/** Keep status/assignee indexes in sync with a ticket's transition. */
export async function reindexTicket(databases, before, after) {
  if (!before || before.status !== after.status) {
    if (before) await indexRemove(databases, `status:${before.status}`, after.id);
    await indexAdd(databases, `status:${after.status}`, after.id);
  }
  const beforeAssignee = before?.assignee ?? null;
  const afterAssignee = after.assignee ?? null;
  if (beforeAssignee !== afterAssignee) {
    if (before) await indexRemove(databases, `assignee:${beforeAssignee ?? 'unassigned'}`, after.id);
    await indexAdd(databases, `assignee:${afterAssignee ?? 'unassigned'}`, after.id);
  }
}

export async function addToRequesterIndex(databases, email, ticketId) {
  await indexAdd(databases, `requester:${email}`, ticketId);
}

export async function resolveTicketIds(databases, indexKey) {
  const ids = await kvGet(databases, config.tables.index, indexKey);
  return Array.isArray(ids) ? ids : [];
}

/**
 * Mikro profile bound: at most 16 concurrent HTTP fetches per invocation
 * (measured — 16 OK, 20 fails with "too many concurrent fetches (profile
 * bound)"). Each KV read is an internal HTTP fetch, so the fan-out must
 * stay under that ceiling, with headroom for the identity introspection
 * fetch. Batches of 8 keep full order and never trip the limit.
 */
const CONCURRENT_KV_READS = 8;

/** Fetch full ticket rows for a set of ids (order preserved, misses skipped). */
export async function getTicketsByIds(databases, ids) {
  const tickets = [];
  for (let i = 0; i < ids.length; i += CONCURRENT_KV_READS) {
    const batch = ids.slice(i, i + CONCURRENT_KV_READS);
    const settled = await Promise.all(
      batch.map((id) => kvGet(databases, config.tables.tickets, id))
    );
    tickets.push(...settled);
  }
  return tickets.filter(Boolean);
}

/** Append an activity row to a ticket's timeline. */
export async function writeActivity(databases, { ticketId, actor, type, summary, data }) {
  const at = new Date().toISOString();
  const id = `${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const row = {
    ticketId,
    actor,
    type,
    summary,
    createdAt: at,
    ...(data ? { data } : {})
  };
  try {
    await databases.write(config.tables.activity, `activity:${ticketId}:${id}`, row);
  } catch (error) {
    // The timeline is best-effort next to the ticket row itself, which is
    // the source of truth. Log loudly rather than fail the operation.
    console.error('Failed to write activity row:', error?.message ?? error);
  }
}

/** List activity rows for one ticket, oldest first. */
export async function listActivity(databases, ticketId) {
  const rows = await kvGetAll(databases, config.tables.activity);
  return rows
    .map(([key, value]) => ({ key, ...value }))
    .filter((row) => row.ticketId === ticketId)
    .sort((a, b) => compareStrings(String(a.createdAt), String(b.createdAt)));
}

/** Allocate the next human ticket number (atomic enough on a single node). */
export async function nextTicketNumber(databases) {
  const current = await kvGet(databases, config.tables.meta, 'counter:tickets');
  const next =
    typeof current === 'number'
      ? current + 1
      : config.firstTicketNumber;
  await databases.write(config.tables.meta, 'counter:tickets', next);
  return next;
}

/** Fire an app event; emit failures never fail the operation (at-most-once by design). */
export async function emitAppEvent(events, name, data) {
  if (!events) return;
  try {
    await events.emit(name, data);
  } catch (error) {
    console.error(`Failed to emit ${name}:`, error?.message ?? error);
  }
}

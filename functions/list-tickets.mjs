import { config } from './config.mjs';
import {
  getCaller,
  readStaff,
  isStaffMember,
  kvGetAll,
  getTicketsByIds,
  resolveTicketIds,
  err,
  compareStrings
} from './lib.mjs';

/**
 * @description List tickets visible to the caller.
 *
 * - Requesters (any signed-in user): their own tickets, via the
 *   `requester:<email>` index — never via a client-supplied email.
 * - Staff: everything, or a subset via filters —
 *   `?status=open|pending|resolved|closed` uses the `status:<status>`
 *   index; otherwise a full scan (documented, demo-scale). `priority`,
 *   `assignee`, and `q` (substring over subject/body/requester) are
 *   applied in memory on either path. `assignee=me` maps to the caller.
 *   `countOnly=1` returns `{ total }` (no ticket rows) — used by the UI
 *   for tab/chip counts.
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  // MikroServe hands us the parsed query object — no URL string. Be
  // tolerant: values may be strings or single-element arrays.
  const query = request?.query ?? {};
  const qparam = (name) => {
    const v = query[name];
    return typeof v === 'string' ? v : Array.isArray(v) && v.length ? String(v[0]) : null;
  };
  const status = qparam('status');
  const priority = qparam('priority');
  const assigneeParam = qparam('assignee');
  const assignee =
    assigneeParam === 'me'
      ? caller.email
      : assigneeParam === 'unassigned'
        ? 'unassigned'
        : assigneeParam;
  const q = qparam('q')?.trim().toLowerCase() || null;

  const countOnly = qparam('countOnly') === '1';

  const staff = await readStaff(databases);
  const staffMember = staff.claimed && isStaffMember(caller.email, staff);

  // Fast path: staff asking for a bare status count needs only the index
  // array length — no ticket rows fetched.
  if (
    countOnly &&
    staffMember &&
    status &&
    /^(open|pending|resolved|closed)$/.test(status) &&
    !priority &&
    !assignee &&
    !q
  ) {
    const ids = await resolveTicketIds(databases, `status:${status}`);
    return { statusCode: 200, body: { total: ids.length } };
  }

  let tickets;
  if (!staffMember) {
    const ids = await resolveTicketIds(databases, `requester:${caller.email}`);
    tickets = await getTicketsByIds(databases, ids);
    if (status) tickets = tickets.filter((ticket) => ticket.status === status);
  } else if (status) {
    if (!/^(open|pending|resolved|closed)$/.test(status)) {
      return err(400, 'Invalid status filter');
    }
    const ids = await resolveTicketIds(databases, `status:${status}`);
    tickets = await getTicketsByIds(databases, ids);
  } else {
    const rows = await kvGetAll(databases, config.tables.tickets);
    tickets = rows.map(([, value]) => value).filter(Boolean);
  }

  if (priority) tickets = tickets.filter((ticket) => ticket.priority === priority);
  if (assignee === 'unassigned') tickets = tickets.filter((ticket) => !ticket.assignee);
  else if (assignee) tickets = tickets.filter((ticket) => ticket.assignee === assignee);
  if (q) {
    tickets = tickets.filter((ticket) =>
      [ticket.subject, ticket.body, ticket.requester, String(ticket.number)]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(q))
    );
  }

  if (countOnly) {
    return { statusCode: 200, body: { total: tickets.length } };
  }

  tickets.sort((a, b) => compareStrings(String(b.updatedAt), String(a.updatedAt)));
  const sliced = tickets.slice(0, config.pageSizes.list).map(toSummary);

  return { statusCode: 200, body: { tickets: sliced, total: sliced.length } };
}

function toSummary(ticket) {
  const {
    id,
    number,
    subject,
    status,
    priority,
    requester,
    assignee,
    replyCount,
    createdAt,
    updatedAt,
    resolvedAt,
    closedAt
  } = ticket;
  return {
    id,
    number,
    subject,
    status,
    priority,
    requester,
    assignee,
    replyCount,
    createdAt,
    updatedAt,
    resolvedAt,
    closedAt
  };
}

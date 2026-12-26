import { config } from './config.mjs';
import {
  getCaller,
  kvGet,
  readStaff,
  isStaffMember,
  reindexTicket,
  writeActivity,
  emitAppEvent,
  err
} from './lib.mjs';

const STATUSES = ['open', 'pending', 'resolved', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * @description Change a ticket's status, assignee, priority, or tags.
 *
 * - Staff may change any of those fields.
 * - Requesters may only mark their own ticket `resolved` or `closed`.
 * - `assignee` accepts an email, `null` (unassign), or `'me'`.
 */
export default async function handler(request, context) {
  const { databases, events } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const { ticketId, status, assignee, priority, tags } = request?.body ?? {};
  if (!ticketId || typeof ticketId !== 'string') {
    return err(400, "Missing 'ticketId'");
  }
  if (status !== undefined && !STATUSES.includes(status)) {
    return err(400, `'status' must be one of ${STATUSES.join(', ')}`);
  }
  if (priority !== undefined && !PRIORITIES.includes(priority)) {
    return err(400, `'priority' must be one of ${PRIORITIES.join(', ')}`);
  }
  if (tags !== undefined && !Array.isArray(tags)) {
    return err(400, "'tags' must be an array of strings");
  }

  const staff = await readStaff(databases);
  const staffMember = staff.claimed && isStaffMember(caller.email, staff);

  const ticket = await kvGet(databases, config.tables.tickets, ticketId);
  if (!ticket) return err(404, 'Ticket not found');

  const isRequester = ticket.requester === caller.email;

  if (!staffMember) {
    // Requesters: close/resolve their own ticket, nothing else.
    const onlyStatus = status !== undefined && assignee === undefined && priority === undefined && tags === undefined;
    if (!isRequester) return err(404, 'Ticket not found');
    if (!onlyStatus || !['resolved', 'closed'].includes(status)) {
      return err(403, 'Requesters may only mark their own ticket resolved or closed');
    }
  }

  const before = { ...ticket };
  const updated = { ...ticket };
  const changes = [];
  const now = new Date().toISOString();

  if (status !== undefined && status !== updated.status) {
    changes.push(`status ${updated.status} → ${status}`);
    updated.status = status;
    if (status === 'resolved' && !updated.resolvedAt) updated.resolvedAt = now;
    if (status === 'closed' && !updated.closedAt) updated.closedAt = now;
    if (status === 'open' || status === 'pending') {
      updated.resolvedAt = null;
      updated.closedAt = null;
    }
  }

  if (assignee !== undefined) {
    let nextAssignee = assignee;
    if (assignee === 'me') nextAssignee = caller.email;
    if (nextAssignee === null || nextAssignee === '') {
      nextAssignee = null;
    } else if (typeof nextAssignee !== 'string' || !EMAIL_RE.test(nextAssignee)) {
      return err(400, "'assignee' must be an email, 'me', or null");
    } else {
      nextAssignee = nextAssignee.trim().toLowerCase();
    }
    if (nextAssignee !== updated.assignee) {
      changes.push(
        `assignee ${updated.assignee ?? 'unassigned'} → ${nextAssignee ?? 'unassigned'}`
      );
      updated.assignee = nextAssignee;
    }
  }

  if (priority !== undefined && priority !== updated.priority) {
    changes.push(`priority ${updated.priority} → ${priority}`);
    updated.priority = priority;
  }

  if (tags !== undefined) {
    const cleaned = [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 12);
    changes.push('tags updated');
    updated.tags = cleaned;
  }

  if (changes.length === 0) {
    return { statusCode: 200, body: { ok: true, unchanged: true, ticket: updated } };
  }

  updated.updatedAt = now;
  await databases.write(config.tables.tickets, ticketId, updated);
  await reindexTicket(databases, before, updated);

  await writeActivity(databases, {
    ticketId,
    actor: caller.email,
    type: 'ticket.updated',
    summary: changes.join('; ')
  });
  await emitAppEvent(events, config.events.updated, {
    ticketId,
    number: ticket.number,
    actor: caller.email,
    changes
  });

  return { statusCode: 200, body: { ok: true, changes, ticket: updated } };
}

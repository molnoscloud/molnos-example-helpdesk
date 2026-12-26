import { randomUUID } from 'node:crypto';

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

/**
 * @description Add a reply — or, for staff, an internal note — to a ticket.
 *
 * - Internal notes never leave the staff side of the house: requesters
 *   cannot post them and never receive them.
 * - A public staff reply moves the ticket to `pending` (and stamps
 *   firstAgentReplyAt for SLA purposes once).
 * - A public requester reply (re)opens the ticket.
 */
export default async function handler(request, context) {
  const { databases, schemas, events } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const { ticketId, body, internal, attachments } = request?.body ?? {};
  if (!ticketId || typeof ticketId !== 'string') {
    return err(400, "Missing 'ticketId'");
  }

  const staff = await readStaff(databases);
  const staffMember = staff.claimed && isStaffMember(caller.email, staff);

  const input = {
    ticketId,
    body,
    internal: Boolean(internal),
    attachments: attachments ?? []
  };

  let check;
  try {
    check = await schemas.validate(input, 'helpdesk-reply-input');
  } catch (error) {
    console.error('Schema validation failed to run:', error?.message ?? error);
    return err(500, 'Failed to validate reply');
  }
  if (!check?.valid) {
    return err(400, 'Reply failed schema validation', { details: check?.errors });
  }
  if (input.internal && !staffMember) {
    return err(403, 'Only staff can post internal notes');
  }

  const ticket = await kvGet(databases, config.tables.tickets, ticketId);
  if (!ticket) return err(404, 'Ticket not found');

  const isRequester = ticket.requester === caller.email;
  if (!staffMember && !isRequester) return err(404, 'Ticket not found');

  const now = new Date().toISOString();
  const reply = {
    id: randomUUID(),
    ticketId,
    author: caller.email,
    authorRole: staffMember ? 'agent' : 'requester',
    body: input.body,
    internal: input.internal,
    attachments: input.attachments,
    createdAt: now
  };
  const replyKey = `reply:${ticketId}:${Date.now()}:${reply.id.slice(0, 8)}`;

  try {
    await databases.write(config.tables.replies, replyKey, reply);
  } catch (error) {
    console.error('Failed to store reply:', error?.message ?? error);
    return err(500, 'Failed to post reply');
  }

  // Ticket bookkeeping.
  const before = { ...ticket };
  const updated = { ...ticket };

  if (!input.internal) {
    updated.replyCount = (updated.replyCount ?? 0) + 1;
    if (staffMember) {
      if (!updated.firstAgentReplyAt) updated.firstAgentReplyAt = now;
      updated.status = 'pending';
    } else {
      updated.status = 'open';
      if (before.status === 'resolved' || before.status === 'closed') {
        updated.resolvedAt = null;
        updated.closedAt = null;
      }
    }
    updated.updatedAt = now;
    await databases.write(config.tables.tickets, ticketId, updated);
    await reindexTicket(databases, before, updated);
  }

  await writeActivity(databases, {
    ticketId,
    actor: caller.email,
    type: input.internal ? 'note.internal' : 'reply.created',
    summary: input.internal
      ? 'Internal note added'
      : `${staffMember ? 'Agent' : 'Requester'} replied`
  });
  await emitAppEvent(events, config.events.replied, {
    ticketId,
    number: ticket.number,
    actor: caller.email,
    internal: input.internal
  });

  return { statusCode: 200, body: { id: reply.id, ticket: input.internal ? undefined : updated } };
}

import { config } from './config.mjs';
import {
  getCaller,
  kvGet,
  kvGetAll,
  readStaff,
  isStaffMember,
  isAdminMember,
  listActivity,
  err,
  compareStrings
} from './lib.mjs';

/**
 * @description Fetch one ticket with its thread and timeline.
 *
 * - Requesters may read their own ticket; staff may read all.
 * - Internal (staff-only) notes are stripped from requester views.
 * - 404 — not 403 — when the caller has no business seeing the ticket,
 *   so existence is not leaked.
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const rawId = request?.body?.id ?? request?.query?.id;
  const ticketId = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!ticketId || typeof ticketId !== 'string') {
    return err(400, "Missing 'id'");
  }

  const ticket = await kvGet(databases, config.tables.tickets, ticketId);
  if (!ticket) return err(404, 'Ticket not found');

  const staff = await readStaff(databases);
  const staffMember = staff.claimed && isStaffMember(caller.email, staff);
  const isRequester = ticket.requester === caller.email;

  if (!staffMember && !isRequester) return err(404, 'Ticket not found');

  const replyRows = await kvGetAll(databases, config.tables.replies);
  const replies = replyRows
    .map(([, value]) => value)
    .filter((reply) => reply?.ticketId === ticketId)
    .filter((reply) => staffMember || !reply.internal)
    .map(({ id, author, authorRole, body, internal, attachments, createdAt }) => ({
      id,
      author,
      authorRole,
      body,
      internal,
      attachments: attachments ?? [],
      createdAt
    }))
    .sort((a, b) => compareStrings(String(a.createdAt), String(b.createdAt)));

  const activity = await listActivity(databases, ticketId).then((rows) =>
    rows.map(({ actor, type, summary, createdAt }) => ({
      actor,
      type,
      summary,
      createdAt
    }))
  );

  return {
    statusCode: 200,
    body: {
      ticket,
      replies,
      activity,
      you: {
        email: caller.email,
        staff: staffMember,
        admin: staff.claimed && isAdminMember(caller.email, staff)
      }
    }
  };
}

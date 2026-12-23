import { randomUUID } from 'node:crypto';

import { config } from './config.mjs';
import {
  getCaller,
  nextTicketNumber,
  addToRequesterIndex,
  indexAdd,
  writeActivity,
  emitAppEvent,
  err
} from './lib.mjs';

const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

/**
 * @description Create a ticket. The requester is the caller, verified via
 * whoami — clients cannot file tickets as someone else. Payload is
 * validated against the `helpdesk-ticket-input` schema in the registry.
 */
export default async function handler(request, context) {
  const { databases, schemas, events } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const { subject, body, priority, attachments } = request?.body ?? {};
  const input = {
    subject,
    body,
    priority: priority ?? 'normal',
    attachments: attachments ?? []
  };

  let check;
  try {
    check = await schemas.validate(input, 'helpdesk-ticket-input');
  } catch (error) {
    console.error('Schema validation failed to run:', error?.message ?? error);
    return err(500, 'Failed to validate ticket');
  }
  if (!check?.valid) {
    return err(400, 'Ticket failed schema validation', { details: check?.errors });
  }
  if (!PRIORITIES.includes(input.priority)) {
    return err(400, `priority must be one of ${PRIORITIES.join(', ')}`);
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const number = await nextTicketNumber(databases);

  const ticket = {
    id,
    number,
    subject: input.subject.trim(),
    body: input.body,
    status: 'open',
    priority: input.priority,
    requester: caller.email,
    assignee: null,
    tags: [],
    attachments: input.attachments,
    replyCount: 0,
    createdAt: now,
    updatedAt: now,
    firstAgentReplyAt: null,
    resolvedAt: null,
    closedAt: null
  };

  try {
    await databases.write(config.tables.tickets, id, ticket);
  } catch (error) {
    console.error('Failed to store ticket:', error?.message ?? error);
    return err(500, 'Failed to create ticket');
  }

  await addToRequesterIndex(databases, caller.email, id);
  await indexAdd(databases, 'status:open', id);
  await indexAdd(databases, 'assignee:unassigned', id);
  await writeActivity(databases, {
    ticketId: id,
    actor: caller.email,
    type: 'ticket.created',
    summary: `Ticket #${number} created`
  });
  await emitAppEvent(events, config.events.created, {
    ticketId: id,
    number,
    requester: caller.email,
    priority: ticket.priority,
    subject: ticket.subject
  });

  console.log(`Ticket #${number} (${id}) created by ${caller.email}`);
  return { statusCode: 200, body: { id, number } };
}

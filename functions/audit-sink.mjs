import { randomUUID } from 'node:crypto';

import { config } from './config.mjs';

/**
 * @description Subscribes to the app's own lifecycle events and appends
 * them to the `helpdesk-audit` table — the event-driven audit trail the
 * staff console renders. This function is *not* meant to be invoked over
 * HTTP (it is deployed without allowUnauthenticated and holds no user
 * context); it runs as an in-process subscriber to the event bus.
 *
 * The handler receives { eventName, data, timestamp, id, depth }.
 */
export default async function handler(event, context) {
  const { databases } = context.bindings;

  const eventName = event?.eventName;
  const data = event?.data ?? {};

  if (typeof eventName !== 'string' || !eventName.startsWith('helpdesk.ticket.')) {
    console.error('audit-sink received an unexpected event:', eventName);
    return { ok: false };
  }

  const row = {
    id: randomUUID(),
    at: new Date().toISOString(),
    event: eventName,
    ticketId: data.ticketId ?? null,
    number: data.number ?? null,
    actor: data.actor ?? data.requester ?? null,
    summary: summarize(eventName, data),
    data
  };

  try {
    await databases.write(
      config.tables.audit,
      `audit:${row.at}:${row.id.slice(0, 8)}`,
      row
    );
  } catch (error) {
    console.error('audit-sink failed to write audit row:', error?.message ?? error);
    throw error; // let the bus count it as a subscriber failure
  }

  return { ok: true };
}

function summarize(eventName, data) {
  switch (eventName) {
    case 'helpdesk.ticket.created':
      return `Ticket #${data.number ?? '?'} created by ${data.requester ?? 'unknown'}`;
    case 'helpdesk.ticket.replied':
      return `${data.internal ? 'Internal note' : 'Reply'} by ${data.actor ?? 'unknown'} on #${data.number ?? '?'}`;
    case 'helpdesk.ticket.updated':
      return `#${data.number ?? '?'} updated by ${data.actor ?? 'unknown'}: ${(data.changes ?? []).join('; ')}`;
    default:
      return eventName;
  }
}

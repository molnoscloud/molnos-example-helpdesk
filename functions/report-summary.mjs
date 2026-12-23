import { config } from './config.mjs';
import {
  getCaller,
  kvGet,
  kvGetAll,
  requireStaff,
  err
} from './lib.mjs';

const DEFAULT_SLA = { firstResponseMinutes: 240, resolutionMinutes: 1440 };

const minutesBetween = (a, b) => (new Date(b) - new Date(a)) / 60000;

/**
 * @description Staff reporting: pipeline counts, SLA attainment, agent
 * workload, and a 14-day created/resolved series.
 *
 * Computed from a full scan of the tickets table — honest about the
 * trade-off: this is O(tickets) per call. Fine up to low tens of
 * thousands of tickets on a single node; beyond that this becomes a
 * scheduled rollup (MolnOS functions have no cron, so: an external
 * trigger or an admin pressing "refresh" with a longer wall clock).
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const guard = await requireStaff(databases, caller);
  if (guard.error) return guard.error;

  const sla = (await kvGet(databases, config.tables.meta, 'settings:sla')) ?? DEFAULT_SLA;
  const rows = await kvGetAll(databases, config.tables.tickets);
  const tickets = rows.map(([, value]) => value).filter(Boolean);

  const byStatus = { open: 0, pending: 0, resolved: 0, closed: 0 };
  const byPriority = { low: 0, normal: 0, high: 0, urgent: 0 };
  const perAgent = new Map();
  let firstResponseTotal = 0;
  let firstResponseCount = 0;
  let firstResponseWithin = 0;
  let resolutionTotal = 0;
  let resolutionCount = 0;
  let resolutionWithin = 0;

  for (const ticket of tickets) {
    byStatus[ticket.status] = (byStatus[ticket.status] ?? 0) + 1;
    byPriority[ticket.priority] = (byPriority[ticket.priority] ?? 0) + 1;
    if (ticket.assignee) {
      perAgent.set(ticket.assignee, (perAgent.get(ticket.assignee) ?? 0) + 1);
    }
    if (ticket.firstAgentReplyAt) {
      const mins = minutesBetween(ticket.createdAt, ticket.firstAgentReplyAt);
      firstResponseTotal += mins;
      firstResponseCount += 1;
      if (mins <= sla.firstResponseMinutes) firstResponseWithin += 1;
    }
    if (ticket.resolvedAt) {
      const mins = minutesBetween(ticket.createdAt, ticket.resolvedAt);
      resolutionTotal += mins;
      resolutionCount += 1;
      if (mins <= sla.resolutionMinutes) resolutionWithin += 1;
    }
  }

  // 14-day series of created vs resolved, keyed by YYYY-MM-DD (UTC).
  const series = [];
  const today = new Date();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
    const key = day.toISOString().slice(0, 10);
    let created = 0;
    let resolved = 0;
    for (const ticket of tickets) {
      if (String(ticket.createdAt).slice(0, 10) === key) created += 1;
      if (ticket.resolvedAt && String(ticket.resolvedAt).slice(0, 10) === key) resolved += 1;
    }
    series.push({ day: key, created, resolved });
  }

  const openCount = byStatus.open + byStatus.pending;
  const oldestOpen = tickets
    .filter((t) => t.status === 'open' || t.status === 'pending')
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))[0];

  return {
    statusCode: 200,
    body: {
      generatedAt: new Date().toISOString(),
      totals: { tickets: tickets.length, open: openCount },
      byStatus,
      byPriority,
      oldestOpen: oldestOpen
        ? { number: oldestOpen.number, subject: oldestOpen.subject, createdAt: oldestOpen.createdAt }
        : null,
      sla: {
        firstResponseMinutes: sla.firstResponseMinutes,
        resolutionMinutes: sla.resolutionMinutes,
        firstResponse: {
          averageMinutes: firstResponseCount ? Math.round(firstResponseTotal / firstResponseCount) : null,
          attainment: firstResponseCount ? firstResponseWithin / firstResponseCount : null,
          sample: firstResponseCount
        },
        resolution: {
          averageMinutes: resolutionCount ? Math.round(resolutionTotal / resolutionCount) : null,
          attainment: resolutionCount ? resolutionWithin / resolutionCount : null,
          sample: resolutionCount
        }
      },
      perAgent: [...perAgent.entries()]
        .map(([email, count]) => ({ email, count }))
        .sort((a, b) => b.count - a.count),
      series
    }
  };
}

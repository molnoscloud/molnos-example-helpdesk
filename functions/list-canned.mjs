import { config } from './config.mjs';
import { getCaller, kvGetAll, requireStaff, err, compareStrings } from './lib.mjs';

/**
 * @description List canned responses (staff-only). Returns all of them —
 * this set is small by design (dozens, not thousands).
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const guard = await requireStaff(databases, caller);
  if (guard.error) return guard.error;

  const rows = await kvGetAll(databases, config.tables.canned);
  const canned = rows
    .map(([, value]) => value)
    .filter(Boolean)
    .sort((a, b) => compareStrings(String(a.title), String(b.title)));

  return { statusCode: 200, body: { canned } };
}

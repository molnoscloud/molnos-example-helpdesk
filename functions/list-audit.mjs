import { config } from './config.mjs';
import { getCaller, kvGetAll, requireStaff, err, compareStrings } from './lib.mjs';

/**
 * @description The audit trail written by the audit-sink function from
 * platform events. Staff-only; newest 100 rows.
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const guard = await requireStaff(databases, caller);
  if (guard.error) return guard.error;

  const rows = await kvGetAll(databases, config.tables.audit);
  const audit = rows
    .map(([, value]) => value)
    .filter(Boolean)
    .sort((a, b) => compareStrings(String(b.at), String(a.at)))
    .slice(0, 100);

  return { statusCode: 200, body: { audit } };
}

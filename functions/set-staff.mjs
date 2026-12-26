import { getCaller, requireAdmin, err } from './lib.mjs';
import { config } from './config.mjs';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * @description Admin-only: change a member's staff role.
 * body: { email: string, role: 'admin' | 'agent' | 'none' }
 *
 * Safety rails: you cannot remove the last admin (that would brick staff
 * administration for this install), and you cannot demote yourself if you
 * are the last remaining admin.
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const guard = await requireAdmin(databases, caller);
  if (guard.error) return guard.error;

  const { email, role } = request?.body ?? {};
  if (typeof email !== 'string' || !EMAIL_RE.test(email)) {
    return err(400, "Missing or invalid 'email'");
  }
  if (!['admin', 'agent', 'none'].includes(role)) {
    return err(400, "'role' must be one of 'admin' | 'agent' | 'none'");
  }

  const normalized = email.trim().toLowerCase();
  const admins = new Set(guard.staff.admins);
  const agents = new Set(guard.staff.agents);

  admins.delete(normalized);
  agents.delete(normalized);

  if (role === 'admin') admins.add(normalized);
  else if (role === 'agent') agents.add(normalized);

  if (admins.size === 0) {
    return err(400, 'Refusing to remove the last administrator');
  }

  const staff = { admins: [...admins].sort(), agents: [...agents].sort() };
  await databases.write(config.tables.meta, 'staff', staff);

  console.log(`Staff role for ${normalized} set to ${role} by ${caller.email}`);
  return { statusCode: 200, body: { ok: true, ...staff } };
}

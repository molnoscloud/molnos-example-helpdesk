import { config } from './config.mjs';
import { getCaller, requireStaff, err } from './lib.mjs';

/** Delete a canned response (staff-only). body: { id } */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const guard = await requireStaff(databases, caller);
  if (guard.error) return guard.error;

  const { id } = request?.body ?? {};
  if (typeof id !== 'string' || !id) return err(400, "Missing 'id'");

  try {
    await databases.delete(config.tables.canned, `canned:${id}`);
  } catch (error) {
    console.error('Failed to delete canned response:', error?.message ?? error);
    return err(500, 'Failed to delete canned response');
  }

  console.log(`Canned response ${id} deleted by ${caller.email}`);
  return { statusCode: 200, body: { ok: true } };
}

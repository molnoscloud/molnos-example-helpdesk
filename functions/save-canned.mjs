import { randomUUID } from 'node:crypto';

import { config } from './config.mjs';
import { getCaller, requireStaff, err } from './lib.mjs';

/**
 * @description Create or update a canned response (staff-only).
 * body: { id?, title, body } — id present → update, absent → create.
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const guard = await requireStaff(databases, caller);
  if (guard.error) return guard.error;

  const { id, title, body } = request?.body ?? {};
  if (typeof title !== 'string' || title.trim().length < 2 || title.length > 80) {
    return err(400, "'title' must be 2–80 characters");
  }
  if (typeof body !== 'string' || body.trim().length < 2 || body.length > 4000) {
    return err(400, "'body' must be 2–4000 characters");
  }

  const now = new Date().toISOString();
  const response = {
    id: typeof id === 'string' && id ? id : randomUUID(),
    title: title.trim(),
    body: body.trim(),
    updatedBy: caller.email,
    updatedAt: now
  };

  await databases.write(config.tables.canned, `canned:${response.id}`, response);
  console.log(`Canned response "${response.title}" saved by ${caller.email}`);
  return { statusCode: 200, body: response };
}

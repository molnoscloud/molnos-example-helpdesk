import {
  getCaller,
  readStaff,
  writeActivity,
  err
} from './lib.mjs';
import { config } from './config.mjs';

/**
 * @description First-run bootstrap: the very first caller becomes the
 * instance administrator (and first staff member). Once claimed, this
 * endpoint is closed forever — additional admins/agents are added by an
 * existing admin through set-staff.
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const current = await readStaff(databases);
  if (current.claimed) {
    return err(409, 'This install already has staff configured');
  }

  const staff = { admins: [caller.email], agents: [] };
  await databases.write(config.tables.meta, 'staff', staff);
  await writeActivity(databases, {
    ticketId: 'system',
    actor: caller.email,
    type: 'staff.claimed',
    summary: `${caller.email} claimed the first administrator seat`
  });

  console.log(`Staff roster claimed by ${caller.email}`);
  return { statusCode: 200, body: { claimed: true, admins: staff.admins, agents: staff.agents } };
}

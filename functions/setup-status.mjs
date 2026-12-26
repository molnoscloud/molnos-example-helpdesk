import { readStaff } from './lib.mjs';

/**
 * @description Tell the UI whether this install has claimed its staff
 * roster yet. Unclaimed → the "claim admin" bootstrap screen is shown to
 * the first authenticated user. No secrets here; any signed-in user may
 * ask.
 */
export default async function handler(_request, context) {
  const { databases } = context.bindings;
  const staff = await readStaff(databases);
  return {
    statusCode: 200,
    body: {
      claimed: staff.claimed,
      admins: staff.claimed ? staff.admins.length : 0,
      agents: staff.claimed ? staff.agents.length : 0
    }
  };
}

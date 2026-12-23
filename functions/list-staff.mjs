import { getCaller, requireStaff, err, isAdminMember } from './lib.mjs';

/**
 * @description List the staff roster. Staff-only: requesters have no
 * business reading the operator list.
 */
export default async function handler(request, context) {
  const { databases } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const guard = await requireStaff(databases, caller);
  if (guard.error) return guard.error;

  return {
    statusCode: 200,
    body: {
      claimed: true,
      admins: guard.staff.admins,
      agents: guard.staff.agents,
      you: { email: caller.email, admin: isAdminMember(caller.email, guard.staff) }
    }
  };
}

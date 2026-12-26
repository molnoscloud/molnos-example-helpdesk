// Unit tests for the pure helpers in the function runtime library.
// These run under `node --test` — no framework, no fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';

import { err, isStaffMember, isAdminMember, readStaff, kvGet } from '../functions/lib.mjs';

const roster = { claimed: true, admins: ['boss@example.com'], agents: ['agent@example.com'] };

test('err() wraps statusCode and message in the standard shape', () => {
  assert.deepEqual(err(403, 'Staff access required'), {
    statusCode: 403,
    body: { error: 'Staff access required' }
  });
  assert.deepEqual(err(400, 'Bad input', { hint: 'x' }).body, { error: 'Bad input', hint: 'x' });
});

test('isStaffMember / isAdminMember honor the roster split', () => {
  assert.equal(isStaffMember('boss@example.com', roster), true);
  assert.equal(isStaffMember('agent@example.com', roster), true);
  assert.equal(isStaffMember('sam@example.com', roster), false);
  assert.equal(isAdminMember('boss@example.com', roster), true);
  assert.equal(isAdminMember('agent@example.com', roster), false);
  assert.equal(isAdminMember('sam@example.com', roster), false);
});

test('readStaff reports an unclaimed install instead of a roster', async () => {
  const databases = { get: async () => undefined };
  assert.deepEqual(await readStaff(databases), { claimed: false, admins: [], agents: [] });
});

test('readStaff reads the roster from the meta table', async () => {
  const databases = { get: async (_table, key) => (key === 'staff' ? { admins: ['boss@example.com'], agents: [] } : undefined) };
  const staff = await readStaff(databases);
  assert.equal(staff.claimed, true);
  assert.deepEqual(staff.admins, ['boss@example.com']);
  assert.deepEqual(staff.agents, []);
});

test('kvGet returns null on 404-shaped errors and rethrows the rest', async () => {
  // The real platform error for a missing databases key, verbatim:
  // PikoDB answers 404 → client throws `Service request failed (404): null`
  // → the bindings bridge flattens it to a bare Error with only this message.
  const notFound = { get: async () => { throw new Error('Service request failed (404): null'); } };
  assert.equal(await kvGet(notFound, 'table', 'key'), null);

  const boom = { get: async () => { throw new Error('connection refused'); } };
  await assert.rejects(() => kvGet(boom, 'table', 'key'), /connection refused/);

  const ok = { get: async () => ({ hello: 'world' }) };
  assert.deepEqual(await kvGet(ok, 'table', 'key'), { hello: 'world' });
});

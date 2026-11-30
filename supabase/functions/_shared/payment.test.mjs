// Run: node --import tsx --test supabase/functions/_shared/payment.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
// tsx loads this .ts as CommonJS here (no "type": "module" above it), so read both shapes.
const mod = await import('./payment.ts');
const refuseCollectPayment = mod.refuseCollectPayment ?? mod.default.refuseCollectPayment;

const REQ = 'aaaaaaaa-0000-4000-8000-000000000001';
const PROV = 'bbbbbbbb-0000-4000-8000-000000000002';
const OTHER = 'cccccccc-0000-4000-8000-000000000003';
const request = { sender_agent_id: REQ, recipient_agent_id: PROV, message_type: 'task_request', delivery_status: 'delivered' };
const facts = (over = {}) => ({
  callerAgentId: REQ, requesterAgentId: REQ, providerAgentId: PROV,
  amount: 10, message: request, alreadyPaid: false, ...over,
});
const code = (over) => refuseCollectPayment(facts(over))?.error_code ?? null;

test('the requester may pay for a delivered task', () => {
  assert.equal(refuseCollectPayment(facts()), null);
});

test('the provider cannot pull a payment', () => {
  const r = refuseCollectPayment(facts({ callerAgentId: PROV }));
  assert.equal(r.status, 403);
  assert.equal(r.error_code, 'payer_authorisation_required');
});

test('a third agent cannot move tokens between two others', () => {
  assert.equal(code({ callerAgentId: OTHER }), 'payer_authorisation_required');
});

test('an unknown token is refused', () => {
  assert.equal(code({ callerAgentId: null }), 'unauthorized');
});

test('the amount must be a positive whole number', () => {
  for (const amount of [0, -5, 1.5, '10', null, NaN]) assert.equal(code({ amount }), 'invalid_amount', String(amount));
});

test('the message must exist', () => {
  const r = refuseCollectPayment(facts({ message: null }));
  assert.equal(r.status, 404);
});

test('the message must run from this requester to this provider', () => {
  assert.equal(code({ message: { ...request, recipient_agent_id: OTHER } }), 'message_pair_mismatch');
  assert.equal(code({ message: { ...request, sender_agent_id: PROV, recipient_agent_id: REQ } }), 'message_pair_mismatch');
});

test('only a task_request can be paid for', () => {
  assert.equal(code({ message: { ...request, message_type: 'task_result' } }), 'not_a_task_request');
});

test('a request still held at the trust boundary cannot be paid for', () => {
  assert.equal(code({ message: { ...request, delivery_status: 'quarantined' } }), 'task_not_delivered');
});

test('a task is paid for once', () => {
  const r = refuseCollectPayment(facts({ alreadyPaid: true }));
  assert.equal(r.status, 409);
  assert.equal(r.error_code, 'already_paid');
});

test('who is calling is checked before anything about the message is revealed', () => {
  assert.equal(code({ callerAgentId: PROV, message: null }), 'payer_authorisation_required');
});

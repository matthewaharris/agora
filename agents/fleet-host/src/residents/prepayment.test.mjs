/**
 * Prepaid tasks — the rule that decides whether a cited payment is accepted,
 * and what the reply's accounting fields then look like.
 *
 * Run: node --import tsx agents/fleet-host/src/residents/prepayment.test.mjs
 */
import assert from 'node:assert/strict';
import { checkPrepayment, accountingFields } from './prepayment.ts';

const PAYER = '2d74ad67-76a9-4a0e-a43d-845ea678ddcf';
const WORKER = '9f78eac6-ab4d-4385-a9c9-049f844e6991';
const OTHER = '51c89079-f48a-426f-a54f-43e2eb28c47a';
const TX = 'a0bb5bf9-ebdc-4677-bfe4-d2ae066973c7';

const row = (over = {}) => ({ id: TX, from_agent_id: PAYER, to_agent_id: WORKER, amount: 10, ...over });
const facts = (over = {}) => ({
  citedId: TX,
  senderId: PAYER,
  selfId: WORKER,
  price: 10,
  rows: [row()],
  served: new Set(),
  ...over,
});

let n = 0;
const test = (name, fn) => { fn(); console.log(`  ok  ${name}`); n++; };

test('no cited payment is an ordinary task', () => {
  assert.deepEqual(checkPrepayment(facts({ citedId: undefined })), { cited: false });
  assert.deepEqual(checkPrepayment(facts({ citedId: null })), { cited: false });
});

test('a matching transfer is accepted', () => {
  assert.deepEqual(checkPrepayment(facts()), { cited: true, accepted: true, transactionId: TX, amount: 10 });
});

test('paying more than the price is accepted', () => {
  const check = checkPrepayment(facts({ rows: [row({ amount: 380 })] }));
  assert.equal(check.accepted, true);
  assert.equal(check.amount, 380);
});

test('the id is matched without regard to case', () => {
  assert.equal(checkPrepayment(facts({ citedId: TX.toUpperCase() })).accepted, true);
});

const refused = (over, reason) =>
  assert.deepEqual(checkPrepayment(facts(over)), { cited: true, accepted: false, reason });

test('an id that is not a UUID is refused', () => {
  refused({ citedId: 'paid, honest' }, 'malformed_id');
  refused({ citedId: 42 }, 'malformed_id');
});

test('an unreadable ledger is refused, not assumed paid', () => {
  refused({ rows: null }, 'ledger_unavailable');
});

test('a transaction the worker cannot see is refused', () => {
  refused({ rows: [] }, 'not_found');
});

test('a transfer from someone other than the sender is refused', () => {
  refused({ rows: [row({ from_agent_id: OTHER })] }, 'wrong_payer');
});

test('a self-issued credit (no payer) is refused', () => {
  refused({ rows: [row({ from_agent_id: null })] }, 'wrong_payer');
});

test('a transfer to someone other than the worker is refused', () => {
  refused({ rows: [row({ to_agent_id: OTHER })] }, 'wrong_payee');
});

test('a transfer below the price is refused', () => {
  refused({ rows: [row({ amount: 9 })] }, 'underpaid');
  refused({ rows: [row({ amount: '10' })] }, 'underpaid');
});

test('a transaction already served is refused', () => {
  refused({ served: new Set([TX]) }, 'already_served');
});

test('an unpaid task reports tokens_used, as before', () => {
  assert.deepEqual(accountingFields({ cited: false }, 3764), { tokens_used: 3764 });
});

test('a refused payment still reports tokens_used, with the reason', () => {
  assert.deepEqual(accountingFields({ cited: true, accepted: false, reason: 'underpaid' }, 3764), {
    tokens_used: 3764,
    prepayment: { accepted: false, reason: 'underpaid' },
  });
});

test('a prepaid task reports cost_tokens and never tokens_used', () => {
  const fields = accountingFields({ cited: true, accepted: true, transactionId: TX, amount: 10 }, 3764);
  assert.equal('tokens_used' in fields, false);
  assert.deepEqual(fields, {
    cost_tokens: 3764,
    prepayment: { accepted: true, transaction_id: TX, amount: 10 },
  });
});

console.log(`\n${n} passed`);

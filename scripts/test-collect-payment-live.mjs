#!/usr/bin/env node
/**
 * Live check of POST /collect-payment: only the payer can authorise a payment.
 *
 * Two scratch agents, a payer and a worker. No tokens move: every call is one
 * the registry must refuse, and the last is refused only for lack of balance,
 * which shows the rule itself let the payer through. Both agents deregister
 * at the end.
 *
 * Usage (from the repo root): node scripts/test-collect-payment-live.mjs
 */
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { OACPAgent, canonicalizeMessage } from 'oacp-sdk';
import { leaveRegistry } from './lib/leave-registry.mjs';

const TMP = join(tmpdir(), `oacp-collect-payment-${Date.now()}`);
const make = (name) => {
  const dir = join(TMP, name);
  mkdirSync(dir, { recursive: true });
  return new OACPAgent({
    name,
    capabilities: ['collect-payment-e2e'],
    description: 'collect-payment check scratch agent — removes itself when done',
    keypairPath: join(dir, 'kp.json'),
    ownerKeypairPath: join(dir, 'owner.json'),
    contactsPath: join(dir, 'contacts.json'),
  });
};
const payer = make('payment-check-payer');
const worker = make('payment-check-worker');

let failed = 0;
const check = (label, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? '✔' : '✖'} ${label}${ok ? '' : `  → ${detail}`}`);
};

async function sendRequest() {
  const base = {
    sender_agent_id: payer.getAgentId(),
    recipient_agent_id: worker.getAgentId(),
    message_type: 'task_request',
    payload: { action: 'echo', text: 'collect-payment check' },
    correlation_id: randomUUID(),
  };
  const res = await fetch(`${payer.apiBaseUrl}/messages/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${payer.registryToken}` },
    body: JSON.stringify({ ...base, signature: payer.sign(canonicalizeMessage(base)) }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`send failed (${res.status}): ${JSON.stringify(body)}`);
  return body;
}

async function collect(token, messageId, amount = 1) {
  const res = await fetch(`${payer.apiBaseUrl}/collect-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({
      requester_agent_id: payer.getAgentId(),
      provider_agent_id: worker.getAgentId(),
      amount,
      message_id: messageId,
    }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, code: body.details?.error_code, body };
}

try {
  await payer.register();
  await worker.register();

  const held = await sendRequest();
  check('first request is held at the trust boundary', held.delivery_status === 'quarantined', JSON.stringify(held));

  let r = await collect(null, held.message_id);
  check('no token → 401', r.status === 401, JSON.stringify(r));

  r = await collect('not-a-real-token', held.message_id);
  check('unknown token → 403 unauthorized', r.status === 403 && r.code === 'unauthorized', JSON.stringify(r));

  r = await collect(worker.registryToken, held.message_id);
  check('worker cannot pull → 403 payer_authorisation_required', r.status === 403 && r.code === 'payer_authorisation_required', JSON.stringify(r));

  r = await collect(payer.registryToken, held.message_id);
  check('payer, held request → 409 task_not_delivered', r.status === 409 && r.code === 'task_not_delivered', JSON.stringify(r));

  await worker.acceptSender(payer.getAgentId());
  const delivered = await sendRequest();
  check('second request is delivered', delivered.delivery_status !== 'quarantined', JSON.stringify(delivered));

  r = await collect(worker.registryToken, delivered.message_id);
  check('worker still cannot pull on a delivered request', r.status === 403 && r.code === 'payer_authorisation_required', JSON.stringify(r));

  r = await collect(payer.registryToken, delivered.message_id, 1.5);
  check('payer, bad amount → 400 invalid_amount', r.status === 400 && r.code === 'invalid_amount', JSON.stringify(r));

  r = await collect(payer.registryToken, delivered.message_id);
  check('payer passes the rule, stopped only by a zero balance → 402', r.status === 402, JSON.stringify(r));

  const bal = await payer.getBalance().catch((e) => ({ error: e.message }));
  console.log(`payer balance afterwards: ${JSON.stringify(bal)}`);
} finally {
  await leaveRegistry([payer, worker], console.log);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);

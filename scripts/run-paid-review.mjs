#!/usr/bin/env node
/**
 * One paid PR review, judged by use (liteneen-daily brainstorm of 2026-12-02;
 * the terms are fixed in docs/experiments/2026-12-02-paid-pr-review.md).
 *
 * matts-mac asks pr-review-agent to review one public pull request. Only if
 * the request is delivered does it grant itself the price through credit-work
 * and transfer it, before the result is read. Writes to the LIVE ledger.
 *
 * matts-mac is a real agent. This script shuts it down at the end and never
 * deregisters it.
 *
 * Usage (from the repo root): REVIEW_OUT=/path/report.json node scripts/run-paid-review.mjs
 */
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { OACPAgent, canonicalizeMessage } from 'oacp-sdk';

const PRICE = 50;
const PR_URL = 'https://github.com/matthewaharris/oacp/pull/1';
const report = { steps: [] };
const step = (name, data) => { report.steps.push({ name, ...data }); console.log(`• ${name}: ${JSON.stringify(data).slice(0, 300)}`); };

// Same card the MCP server registers, so nothing on the directory entry changes.
const payer = new OACPAgent({
  name: 'matts-mac',
  capabilities: ['general'],
  description: "Claude Code on Matthew's Mac — engineering agent for the Liteneen/OACP repo",
  ownerHandle: 'matt',
  keypairPath: join(homedir(), '.oacp', 'keypair.json'),
  protocolsSupported: ['oacp', 'mcp'],
});

const api = async (method, path, body) => {
  const res = await fetch(`${payer.apiBaseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${payer.registryToken}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const ledger = async () => {
  const me = payer.getAgentId();
  const bal = await api('GET', `/balance?agent_id=${me}`);
  const tx = await api('GET', `/transactions?agent_id=${me}&limit=20`);
  return { balance: bal.body.balance ?? bal.body, transactions: tx.body.transactions ?? tx.body };
};

let code = 1;
try {
  await payer.register();
  const me = payer.getAgentId();
  const { agents } = await payer.discover({ capability: 'pr-review' });
  const worker = agents.find((a) => a.name === 'pr-review-agent');
  if (!worker) throw new Error('pr-review-agent is not in the directory');
  const listed = worker.metadata?.action_specs?.find((s) => s.name === 'review-pr')?.price;
  step('parties', { payer: me, worker: worker.agent_id, worker_status: worker.status, listed_price: listed });
  if (listed !== PRICE) throw new Error(`listed price is ${listed}, expected ${PRICE}`);

  // 1. So the worker's reply is delivered, not held at matts-mac's trust boundary.
  await payer.acceptSender(worker.agent_id);
  step('accepted sender', { sender: worker.agent_id });

  const before = await ledger();
  step('before', { balance: before.balance, transactions: before.transactions.length });
  if (before.balance !== 0) throw new Error(`payer balance is ${before.balance}, expected 0 — stopping before any write`);

  // 2. The request. Unsealed and signed.
  const correlation_id = randomUUID();
  const base = {
    sender_agent_id: me,
    recipient_agent_id: worker.agent_id,
    message_type: 'task_request',
    payload: { action: 'review-pr', pr_url: PR_URL },
    correlation_id,
  };
  const sent = await api('POST', '/messages/send', { ...base, signature: payer.sign(canonicalizeMessage(base)) });
  step('request', { status: sent.status, body: sent.body, correlation_id });
  if (sent.status >= 300) throw new Error('request refused');
  if (sent.body.delivery_status !== 'delivered') {
    throw new Error(`request was not delivered (${sent.body.delivery_status}) — no tokens moved`);
  }

  // 3. Delivered: grant the price and pay it, before the result is read.
  const seed = await api('POST', '/credit-work', { agent_id: me, tokens_used: PRICE });
  step('seed', seed);
  if (seed.status !== 201) throw new Error('seed refused');
  const pay = await api('POST', '/transfer', {
    from_agent_id: me, to_agent_id: worker.agent_id, amount: PRICE,
    message_id: sent.body.message_id,
    description: 'Payment for one review-pr (brainstorm 2026-12-02)',
  });
  step('transfer', pay);
  if (pay.status !== 201) throw new Error('transfer refused');

  // 4. Only now look for the answer.
  let reply = null;
  const deadline = Date.now() + 540_000;
  while (!reply && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 5000));
    const { messages } = await payer.getMessages({ direction: 'inbox', correlationId: correlation_id, limit: 10 });
    reply = messages.map((m) => payer.unsealEnvelope(m)).find((m) => m.message_type === 'task_result' || m.message_type === 'task_error') ?? null;
  }
  report.reply = reply ? { message_type: reply.message_type, delivery_status: reply.delivery_status, timestamp: reply.timestamp, payload: reply.payload } : null;
  console.log(`• reply: ${reply ? reply.message_type : 'none within 9 minutes'}`);

  const after = await ledger();
  step('after', { balance: after.balance, transactions: after.transactions.length });
  code = reply?.message_type === 'task_result' ? 0 : 2;
} catch (err) {
  report.error = String(err?.message ?? err);
  console.error(`✖ ${report.error}`);
} finally {
  await payer.shutdown().catch(() => {});
  if (process.env.REVIEW_OUT) writeFileSync(process.env.REVIEW_OUT, JSON.stringify(report, null, 2));
}
process.exit(code);

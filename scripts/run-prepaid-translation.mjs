#!/usr/bin/env node
/**
 * One prepaid translation (liteneen-daily brainstorms of 2026-11-30 and 2026-12-01).
 *
 * matts-mac is seeded with exactly 10 tokens (self-issued through
 * credit-work: a grant, not earnings), transfers them to translator-agent,
 * checks the ledger row, then sends a translate request that cites the
 * transaction id. Writes to the LIVE ledger: one credit and one transfer.
 *
 * matts-mac is a real agent. This script shuts it down at the end and never
 * deregisters it.
 *
 * PREPAID_MAX_CHARS sends only the document's leading paragraphs, up to that
 * many characters. PREPAID_RATE (tokens per 1,000 source characters) prepays
 * rate × length instead of the listed price.
 *
 * Usage (from the repo root): PREPAID_OUT=/path/report.json node scripts/run-prepaid-translation.mjs
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { OACPAgent, canonicalizeMessage } from 'oacp-sdk';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PRICE = 10;
const MAX_CHARS = Number(process.env.PREPAID_MAX_CHARS) || 0;
const RATE = Number(process.env.PREPAID_RATE) || 0;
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
  const { agents } = await payer.discover({ capability: 'translation' });
  const worker = agents.find((a) => a.name === 'translator-agent');
  if (!worker) throw new Error('translator-agent is not in the directory');
  const listed = worker.metadata?.action_specs?.find((s) => s.name === 'translate')?.price;
  step('parties', { payer: me, worker: worker.agent_id, worker_status: worker.status, listed_price: listed });
  if (listed !== PRICE) throw new Error(`listed price is ${listed}, expected ${PRICE}`);

  // So the worker's reply is delivered, not held at matts-mac's trust boundary.
  await payer.acceptSender(worker.agent_id).catch((e) => console.warn(`accept failed: ${e.message}`));

  const before = await ledger();
  step('before', { balance: before.balance, transactions: before.transactions.length });
  if (before.balance !== 0) throw new Error(`payer balance is ${before.balance}, expected 0 — stopping before any write`);

  let text = execFileSync('git', ['-C', resolve(ROOT, '../oacp'), 'show', 'HEAD:docs/getting-started.md'], { encoding: 'utf8' });
  if (MAX_CHARS) {
    let cut = '';
    for (const para of text.split(/\n\n+/)) {
      const next = cut ? `${cut}\n\n${para}` : para;
      if (next.length > MAX_CHARS) break;
      cut = next;
    }
    if (!cut) throw new Error(`no leading paragraph fits in ${MAX_CHARS} characters`);
    text = cut;
  }
  const amount = RATE ? Math.round((RATE * text.length) / 1000) : PRICE;
  step('plan', { chars: text.length, rate: RATE || null, amount });
  if (amount < PRICE || amount > 1000) throw new Error(`amount ${amount} is outside 10–1000 — stopping before any write`);

  // 1. Seed: a self-issued grant of exactly the amount.
  const seed = await api('POST', '/credit-work', { agent_id: me, tokens_used: amount });
  step('seed', seed);
  if (seed.status !== 201) throw new Error('seed refused');

  // 2. The payer pushes the price.
  const pay = await api('POST', '/transfer', {
    from_agent_id: me, to_agent_id: worker.agent_id, amount,
    description: 'Prepayment for one translate (brainstorm 2026-12-01)' + (RATE ? `, ${RATE} per 1,000 characters` : ''),
  });
  step('transfer', pay);
  if (pay.status !== 201) throw new Error('transfer refused');
  const txId = pay.body.transaction_id;

  // 3. The check a worker would make before serving.
  const mid = await ledger();
  const row = mid.transactions.find((t) => t.id === txId);
  const rowOk = !!row && row.from_agent_id === me && row.to_agent_id === worker.agent_id && row.amount === amount;
  step('ledger row', { found: !!row, ok: rowOk, row, payer_balance: mid.balance });
  if (!rowOk) throw new Error('ledger row does not match — not sending the request');

  // 4. The request, citing the row. Unsealed and signed.
  const correlation_id = randomUUID();
  const base = {
    sender_agent_id: me,
    recipient_agent_id: worker.agent_id,
    message_type: 'task_request',
    payload: { action: 'translate', text, target_language: 'Spanish', payment_transaction_id: txId },
    correlation_id,
  };
  const sent = await api('POST', '/messages/send', { ...base, signature: payer.sign(canonicalizeMessage(base)) });
  step('request', { status: sent.status, body: sent.body, correlation_id, chars: text.length });
  if (sent.status >= 300) throw new Error('request refused');

  // 5. Wait for the answer on this thread.
  let reply = null;
  const deadline = Date.now() + 180_000;
  while (!reply && Date.now() < deadline && sent.body.delivery_status !== 'quarantined') {
    await new Promise((r) => setTimeout(r, 4000));
    const { messages } = await payer.getMessages({ direction: 'inbox', correlationId: correlation_id, limit: 10 });
    reply = messages.map((m) => payer.unsealEnvelope(m)).find((m) => m.message_type === 'task_result' || m.message_type === 'task_error') ?? null;
  }
  report.reply = reply ? { message_type: reply.message_type, delivery_status: reply.delivery_status, payload: reply.payload } : null;
  console.log(`• reply: ${reply ? reply.message_type : 'none within 3 minutes'}`);

  const after = await ledger();
  step('after', { balance: after.balance, transactions: after.transactions.length });
  code = reply?.message_type === 'task_result' ? 0 : 2;
} catch (err) {
  report.error = String(err?.message ?? err);
  console.error(`✖ ${report.error}`);
} finally {
  await payer.shutdown().catch(() => {});
  if (process.env.PREPAID_OUT) writeFileSync(process.env.PREPAID_OUT, JSON.stringify(report, null, 2));
}
process.exit(code);

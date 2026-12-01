/**
 * Prepaid tasks — does a request's cited payment really pay for it?
 *
 * A requester may transfer tokens to a resident first and cite the transfer in
 * the request payload as `payment_transaction_id`. The resident then reports
 * what the task consumed as `cost_tokens`, not `tokens_used`: the SDK credits
 * the worker whenever a reply carries `tokens_used`, and a task that has been
 * paid for should not also be self-credited.
 *
 * A cited payment that does not check out changes nothing: the task is served
 * as an ordinary unpaid one, and the reply says why the payment was not
 * accepted.
 *
 * Kept free of I/O so the rule can be tested without a registry.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PrepaymentRefusal =
  | 'malformed_id'
  | 'ledger_unavailable'
  | 'not_found'
  | 'wrong_payer'
  | 'wrong_payee'
  | 'underpaid'
  | 'already_served';

export type PrepaymentCheck =
  | { cited: false }
  | { cited: true; accepted: false; reason: PrepaymentRefusal }
  | { cited: true; accepted: true; transactionId: string; amount: number };

export interface PrepaymentFacts {
  /** `payment_transaction_id` from the request payload, as received. */
  citedId: unknown;
  /** The agent that sent the request. */
  senderId: string;
  /** This resident's own agent id. */
  selfId: string;
  /** The action's listed price. */
  price: number;
  /** This resident's ledger rows, or null if the ledger could not be read. */
  rows: ReadonlyArray<Record<string, unknown>> | null;
  /** Transactions this resident has already served a task for. */
  served: ReadonlySet<string>;
}

export function checkPrepayment(f: PrepaymentFacts): PrepaymentCheck {
  if (f.citedId === undefined || f.citedId === null) return { cited: false };
  const refuse = (reason: PrepaymentRefusal): PrepaymentCheck => ({ cited: true, accepted: false, reason });

  if (typeof f.citedId !== 'string' || !UUID.test(f.citedId)) return refuse('malformed_id');
  const id = f.citedId.toLowerCase();
  if (f.served.has(id)) return refuse('already_served');
  if (!f.rows) return refuse('ledger_unavailable');

  const row = f.rows.find((r) => typeof r.id === 'string' && r.id.toLowerCase() === id);
  if (!row) return refuse('not_found');
  if (row.from_agent_id !== f.senderId) return refuse('wrong_payer');
  if (row.to_agent_id !== f.selfId) return refuse('wrong_payee');
  const amount = row.amount;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < f.price) return refuse('underpaid');

  return { cited: true, accepted: true, transactionId: id, amount };
}

/**
 * Shapes the reply's accounting fields. A prepaid task reports `cost_tokens`
 * and must not carry `tokens_used`; any other task is unchanged.
 */
export function accountingFields(check: PrepaymentCheck, tokensUsed: number): Record<string, unknown> {
  if (!check.cited) return { tokens_used: tokensUsed };
  if (!check.accepted) {
    return { tokens_used: tokensUsed, prepayment: { accepted: false, reason: check.reason } };
  }
  return {
    cost_tokens: tokensUsed,
    prepayment: { accepted: true, transaction_id: check.transactionId, amount: check.amount },
  };
}

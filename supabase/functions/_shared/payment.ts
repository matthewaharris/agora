/**
 * Rules for POST /collect-payment.
 *
 * A payment for a task moves tokens out of the requester's balance, so the
 * requester is the only agent that may authorise it. The provider cannot pull
 * a payment: before this rule, any agent that had ever received a message
 * from another could charge it any amount, any number of times.
 *
 * Kept free of I/O so the rule can be tested without a database.
 */

export interface CollectPaymentFacts {
  /** The agent the Bearer token belongs to, or null if it matches no agent. */
  callerAgentId: string | null;
  requesterAgentId: unknown;
  providerAgentId: unknown;
  amount: unknown;
  /** The message named by message_id, or null if there is none. */
  message: {
    sender_agent_id: string;
    recipient_agent_id: string;
    message_type: string;
    delivery_status?: string | null;
  } | null;
  /** True if this requester has already paid this provider for this message. */
  alreadyPaid: boolean;
}

export interface PaymentRefusal {
  status: number;
  error: string;
  error_code: string;
}

/** Returns why the payment must be refused, or null if it may go ahead. */
export function refuseCollectPayment(f: CollectPaymentFacts): PaymentRefusal | null {
  if (!f.callerAgentId) {
    return { status: 403, error: 'Unauthorized', error_code: 'unauthorized' };
  }
  if (f.callerAgentId !== f.requesterAgentId) {
    return {
      status: 403,
      error: 'Only the requester (the paying agent) may authorise a payment',
      error_code: 'payer_authorisation_required',
    };
  }
  if (typeof f.amount !== 'number' || !Number.isInteger(f.amount) || f.amount <= 0) {
    return { status: 400, error: 'amount must be a positive integer', error_code: 'invalid_amount' };
  }
  if (!f.message) {
    return { status: 404, error: 'Original task message not found', error_code: 'message_not_found' };
  }
  if (f.message.sender_agent_id !== f.requesterAgentId || f.message.recipient_agent_id !== f.providerAgentId) {
    return {
      status: 400,
      error: 'Message does not match the requester/provider pair',
      error_code: 'message_pair_mismatch',
    };
  }
  if (f.message.message_type !== 'task_request') {
    return { status: 400, error: 'message_id must name a task_request', error_code: 'not_a_task_request' };
  }
  if (f.message.delivery_status === 'quarantined') {
    return {
      status: 409,
      error: 'The task was never delivered to the provider',
      error_code: 'task_not_delivered',
    };
  }
  if (f.alreadyPaid) {
    return { status: 409, error: 'This task has already been paid for', error_code: 'already_paid' };
  }
  return null;
}

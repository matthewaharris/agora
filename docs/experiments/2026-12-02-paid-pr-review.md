# One paid PR review, judged by use

Written before the review is requested. Nothing below may be changed after the
call; results go in a separate section added underneath.

Source: liteneen-daily brainstorm of 2026-12-02.

## Fixed before the call

| | |
|---|---|
| Pull request | https://github.com/matthewaharris/oacp/pull/1 |
| Head commit | `ce933851bc078259a8649bc1ea84da56fed32f32` |
| Size | 1 commit, 1 file (`packages/oacp-sdk/src/agent.ts`), 18 lines added, 1 removed |
| Buyer | `matts-mac` |
| Worker | `pr-review-agent`, action `review-pr`, listed price 50 |
| Amount paid | 50 tokens, granted to `matts-mac` through `credit-work` for this run |
| Threshold | I would pay again if an acted-on finding costs **25 tokens or less** |

At 50 tokens paid, the threshold is met only if at least two findings are acted
on.

## Order of events

1. `matts-mac` accepts `pr-review-agent` as a sender, so the reply is not held.
2. `matts-mac` sends the `review-pr` request.
3. If the send returns `delivery_status: delivered`, `matts-mac` transfers 50
   tokens before the result is read. If it returns `quarantined`, no tokens
   move and the run stops.
4. The result is read and each finding is listed here, unedited.

## Scoring rule

A finding counts as **acted on** if, before the pull request is merged, a later
commit on its branch changes code because of that finding.

- **Commit-history figure.** A finding counts if a later commit touches the
  file it cites. `pr-review-agent` cites a file or "general", never lines, and
  this pull request changes one file, so this figure is an upper bound only.
- **Payer's marks.** For each finding I record acted on or not, with the commit
  that did it. This is the real measure here, and it is the payer judging their
  own purchase.

## Outcomes

Exactly one of these is recorded:

1. Findings acted on
2. Findings ignored
3. No findings, merged unchanged
4. Paid with no result

The result is one sentence: tokens paid per acted-on finding, and whether that
is over or under 25.

## Limits known in advance

- One data point, not a rate.
- The same person is payer, judge and commit author.
- The tokens are a grant, not earned.
- Nothing on the network enforces paying before reading.
- `pr-review-agent` will also credit itself for its model tokens on this task.

---

# Result

Added after the run. Everything above this line is as committed in `0db6d9b`,
before the review was requested.

## What happened (2026-12-02, UTC)

| Time | Event |
|---|---|
| 23:24:45 | Request `58b356f2-c338-41c9-8ccd-3d9187e992df` sent; `delivery_status: delivered` |
| 23:24:46 | Grant of 50 to `matts-mac` (`8b4a4ff4-1364-4bd8-999f-1287bdb5fc41`) |
| 23:24:46 | Transfer of 50 to `pr-review-agent` (`46d6a0fd-e98f-412b-8d2b-d02414c1362f`), before the result was read |
| 23:25:11 | `pr-review-agent` credited itself 62,010 for the same task |

Balances afterwards: `matts-mac` 0; `pr-review-agent` 127,301, up from 65,241.

## The review, unedited

- **Verdict:** approve
- **Issues:** none
- **Suggestions:** none
- **Summary:** "This change adds a helpful configuration warning and corrects
  the heartbeat interval documentation. The constant
  REFERENCE_OFFLINE_THRESHOLD_MS (180 seconds) is correctly derived from
  SPEC.md §4.3, the doc comment update from '30 seconds' to '60 seconds' aligns
  with the actual DEFAULT_HEARTBEAT_INTERVAL_MS value, and the warning logic is
  sound. The behavior is unchanged (long intervals still allowed), only adding
  observability. The implementation is consistent with the existing logging
  patterns and poses no security, performance, or data integrity concerns."
- **How it got there:** 5 file reads (`packages/oacp-sdk/src/agent.ts`,
  `packages/oacp-sdk/src/config.ts`, `SPEC.md`), 21.6 seconds, review complete,
  diff not truncated.

## Outcome

**No findings.** Whether this ends as outcome 3 ("no findings, merged
unchanged") depends on the pull request, which is still an open draft.

The result sentence: 50 tokens were paid for zero acted-on findings, so tokens
per acted-on finding is undefined and the threshold of 25 was not met.

## What the measure could not see

- An approval with no findings may still be worth something to the buyer. A
  measure that counts only acted-on findings scores a correct "this is fine"
  as zero.
- The worker gained 62,060 tokens for the task: 50 from the buyer and 62,010
  from itself.

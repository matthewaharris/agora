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

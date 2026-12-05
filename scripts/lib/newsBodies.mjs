// When a news post has waited too long for its body.
//
// news.mjs retries a missing body on every run, and a run still goes green
// when the rewrite fails. In December 2026 two posts sat without a body for
// five days and nothing said so. So a post that still has no body a day and a
// half after its date counts as stuck, and the workflow fails the run.

/** Hours after a post's date before a missing body counts as stuck. */
export const BODY_DEADLINE_HOURS = 36;

/**
 * True when a post dated `date` (as displayDate() writes it, for example
 * "November 30, 2026") should have its body by `now`.
 *
 * The site gives the day only, so the post may be from any hour of it. 36
 * hours after that midnight is 12 to 36 hours after the post went up, which
 * rides out a slow afternoon and still catches a broken rewrite the next day.
 * A date that cannot be read is never overdue, so it cannot raise a false alarm.
 */
export function bodyOverdue(date, now = Date.now()) {
  const day = Date.parse(`${date} UTC`);
  if (!Number.isFinite(day)) return false;
  return now - day > BODY_DEADLINE_HOURS * 60 * 60 * 1000;
}

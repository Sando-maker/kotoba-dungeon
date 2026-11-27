// Question-timer bookkeeping (pure). The clock stops while the page is hidden so a
// background tab cannot time out question after question.
export const RESUME_MIN_MS = 3000; // on return, at least this much time is left

export function startTimer(ui, ms, now) {
  return { ...ui, paused: false, remainMs: ms, deadline: now + ms };
}
export function pauseTimer(ui, now) {
  if (ui.paused) return ui;
  return { ...ui, paused: true, remainMs: Math.max(0, ui.deadline - now) };
}
export function resumeTimer(ui, now, minMs = RESUME_MIN_MS) {
  if (!ui.paused) return ui;
  const ms = Math.max(ui.remainMs, minMs);
  return { ...ui, paused: false, remainMs: ms, deadline: now + ms };
}
// A click after the deadline counts as a timeout; never while paused.
export const isLate = (ui, now) => !ui.paused && now > ui.deadline;

// Fraction of the question's limit used when answering, in [0, 1] (ui.limitMs is the full limit; the clock is
// frozen while paused). undefined without a valid limit. Feeds combat ctx.answerFrac (hermes_wings).
export function answerFrac(ui, now) {
  if (!ui || !(ui.limitMs > 0)) return undefined;
  const remain = ui.paused ? ui.remainMs : ui.deadline - now;
  if (!Number.isFinite(remain)) return undefined;
  return Math.max(0, Math.min(1, 1 - remain / ui.limitMs));
}

// How long feedback stays before auto-advancing; null = wait for 계속/Enter (timeouts).
export function feedbackDelayMs(result, chosen) {
  if (result.correct) return result.killed ? 1100 : 800;
  return chosen === null ? null : 6000;
}

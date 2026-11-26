import { test, assert, assertEq } from './harness.js';
import { startTimer, pauseTimer, resumeTimer, isLate, feedbackDelayMs, RESUME_MIN_MS } from '../js/qtimer.js';

test('qtimer: pause keeps remaining time, resume restarts from it', () => {
  let ui = startTimer({ phase: 'ask' }, 20000, 1000);
  assertEq(ui.deadline, 21000); assertEq(ui.phase, 'ask');
  ui = pauseTimer(ui, 6000);
  assert(ui.paused); assertEq(ui.remainMs, 15000);
  assertEq(pauseTimer(ui, 99999), ui, 'double pause is a no-op');
  assert(!isLate(ui, 10 ** 9), 'never late while paused');
  ui = resumeTimer(ui, 500000);
  assert(!ui.paused); assertEq(ui.deadline, 515000);
  assert(!isLate(ui, 514999)); assert(isLate(ui, 515001));
});
test('qtimer: resume grants a minimum', () => {
  let ui = pauseTimer(startTimer({}, 20000, 0), 19900);
  ui = resumeTimer(ui, 100000);
  assertEq(ui.deadline, 100000 + RESUME_MIN_MS);
  const running = startTimer({}, 5000, 0);
  assertEq(resumeTimer(running, 9), running, 'resume of a running timer is a no-op');
});
test('qtimer: timeouts wait for the player, wrong answers auto-advance', () => {
  assertEq(feedbackDelayMs({ correct: false }, null), null);
  assertEq(feedbackDelayMs({ correct: false }, 2), 6000);
  assertEq(feedbackDelayMs({ correct: true, killed: false }, 0), 800);
  assertEq(feedbackDelayMs({ correct: true, killed: true }, 0), 1100);
});

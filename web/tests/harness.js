const tests = [];
export function test(name, fn) { tests.push({ name, fn }); }
export function assert(cond, msg = 'assertion failed') { if (!cond) throw new Error(msg); }
export function assertEq(a, b, msg = '') {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error(`${msg} expected ${sb}, got ${sa}`.trim());
}
export async function run() {
  const failed = [];
  for (const t of tests) {
    try { await t.fn(); } catch (e) { failed.push({ name: t.name, message: e && e.message ? e.message : String(e) }); }
  }
  const result = document.getElementById('result');
  const log = document.getElementById('log');
  if (result) result.textContent = failed.length ? 'FAIL: ' + failed.map(f => f.name).join(', ') : `ALL PASS (${tests.length})`;
  if (log) log.textContent = failed.map(f => `${f.name}: ${f.message}`).join('\n');
}

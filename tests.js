/* Lancer : node tests.js */
const E = require('./engine.js'), assert = require('assert');
let id = 0, n = 0;
const A = (t, a, b) => ({ id: 'x' + id++, t, s: E.fromWall(a), e: E.fromWall(b) });
const run = (acts, o = {}) => { const st = { acts, meta: o.meta || {}, abs: o.abs || [], cfg: o.cfg || {} }; const r = E.analyse(st, E.fromWall(o.now || '2027-03-01T00:00')); return { st, r }; };
const has = (r, re) => r.alerts.some(a => re.test(a.msg));
const test = (name, f) => { f(); n++; console.log('ok', name); };
const day = d => '2026-12-' + String(d).padStart(2, '0');

test('pause 4h30 : 15 + 30 valide, 30 + 15 non', () => {
  const mk = (p1, p2) => run([A('D', '2026-12-07T06:00', '2026-12-07T08:00'), A('D', `2026-12-07T08:${p1}`, '2026-12-07T10:00'), A('D', `2026-12-07T10:${p2}`, '2026-12-07T12:30')]).r;
  assert(!has(mk('15', '30'), /Conduite continue/));
  assert(has(mk('30', '15'), /Conduite continue/));
});
test('conduite > 10 h et troisième journée > 9 h', () => {
  const j = d => [A('D', day(d) + 'T05:00', day(d) + 'T09:30'), A('D', day(d) + 'T10:15', day(d) + 'T14:45'), A('D', day(d) + 'T15:30', day(d) + 'T16:30')];
  assert(has(run([...j(7), ...j(8), ...j(9)]).r, /Plus de 2 journées/));
});
test('nuit : 10 h maxi si travail entre 0 h et 5 h', () => {
  const r = run([A('W', '2026-12-07T02:00', '2026-12-07T07:00'), A('W', '2026-12-07T08:00', '2026-12-07T13:30')]).r;
  assert(has(r, /max 10 h/)); assert.strictEqual(r.shifts[0].night, 240);
});
test('repos journalier insuffisant', () => {
  const r = run([A('W', '2026-12-07T06:00', '2026-12-07T10:00'), A('W', '2026-12-07T18:00', '2026-12-07T22:00'), A('W', '2026-12-08T07:30', '2026-12-08T09:00')]).r;
  assert(has(r, /Repos journalier/));
});
test('compensation du repos réduit', () => {
  const base = [A('W', '2026-12-04T08:00', '2026-12-04T17:00'), A('W', '2026-12-05T23:00', '2026-12-06T01:00')]; // 30 h de repos
  let r = run(base, { now: '2026-12-06T02:00' }).r;
  assert.strictEqual(r.weekly[0].owed, 15 * 60); assert.strictEqual(r.weekly[0].paidOn, null);
  r = run([...base, A('W', '2026-12-07T02:00', '2026-12-07T03:00')], { now: '2026-12-07T04:00' }).r; // 25 h : réduit, pas de compensation
  assert.strictEqual(r.weekly[0].paidOn, null);
  r = run([...base, A('W', '2026-12-08T13:00', '2026-12-08T14:00')], { now: '2026-12-08T15:00' }).r; // 60 h = 45 + 15
  assert(r.weekly[0].paidOn);
});
test('frais : repas, casse-croûte, découcher, ancien barème', () => {
  let s = run([A('D', '2026-12-07T04:30', '2026-12-07T08:00'), A('W', '2026-12-07T09:00', '2026-12-07T14:30')]).r.shifts[0];
  assert.strictEqual(s.fraisTotal, 25.99);
  const a = A('W', '2026-12-07T08:00', '2026-12-07T17:00');
  assert.strictEqual(run([a], { meta: { [a.id]: { away: true } } }).r.shifts[0].fraisTotal, 70.73);
  assert.strictEqual(run([A('W', '2026-11-09T08:00', '2026-11-09T17:00')]).r.shifts[0].fraisTotal, 16.36);
});
test('paie : heures garanties, dimanche, 2027', () => {
  const x = run([A('W', '2026-12-06T08:00', '2026-12-06T12:00')]);
  const p = E.paie(x.st, x.r, '2026-12');
  assert.strictEqual(p.taux, 12.51); assert.strictEqual(p.paid, 186);
  assert(p.lines.some(l => l[0] === 'Dimanches et fériés' && l[3] === 28.94));
  assert.strictEqual(E.paie(x.st, x.r, '2027-01').taux, 12.93);
});
test('heure d’été et jours fériés', () => {
  assert.strictEqual(E.fromWall('2026-07-01T12:00'), E.fromWall('2026-07-01T10:00', true));
  assert(E.holidays(2026).has(E.dayNum('2026-04-06')));
});
test('la compensation ne réduit pas un long repos journalier', () => {
  const r = run([A('W', '2026-12-04T08:00', '2026-12-04T17:00'), A('W', '2026-12-06T08:00', '2026-12-06T17:00'), A('W', '2026-12-08T10:00', '2026-12-08T12:00'), A('W', '2026-12-09T06:00', '2026-12-09T08:00')], { now: '2026-12-09T09:00' }).r;
  assert(r.weekly[0].paidOn); assert.strictEqual(r.shifts[2].restType, 'normal');
});
test('semaine civile : dimanche soir et lundi matin séparés, moyenne du trimestre', () => {
  const { r } = run([A('D', '2026-12-13T22:00', '2026-12-14T02:00')], { now: '2026-12-15T00:00' });
  const m = E.monday(E.dayNum('2026-12-14'));
  assert.strictEqual(r.weeks[m - 7].drive, 120); assert.strictEqual(r.weeks[m].drive, 120);
  assert.strictEqual(r.quarters['2026-T4'].n, 14);
});
test('repas unique de nuit : jamais avec un repas ni un grand déplacement', () => {
  const codes = (a, meta) => run([a], meta ? { meta: { [a.id]: meta } } : {}).r.shifts[0].frais.map(f => f.code).join();
  assert.strictEqual(codes(A('W', '2026-12-07T22:00', '2026-12-08T04:00')), 'NUIT');
  assert.strictEqual(codes(A('W', '2026-12-07T18:00', '2026-12-08T03:00')), 'REPAS');
  assert.strictEqual(codes(A('W', '2026-12-07T22:00', '2026-12-08T04:00'), { away: true }), 'GD1');
});
console.log(n + ' tests réussis');

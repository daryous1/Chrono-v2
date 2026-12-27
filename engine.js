/* Moteur de calcul Chrono SPL. Temps = minutes UTC depuis 1970. Fonctions pures. */
(function (g) {
'use strict';
const DAY = 1440, H = 60;

/* ---------- barèmes datés (à mettre à jour ici) ---------- */
const pick = (table, date) => table.filter(r => r[0] <= date).pop()?.[1] ?? table[0][1];
const SMIC = [['2026-01-01', 12.02], ['2026-06-01', 12.31], ['2026-12-01', 12.51]];
const GRILLE = [ // taux à l'embauche, TRM roulants
  ['2026-01-01', { '128M': 12.12, '138M': 12.14, '150M': 12.43 }],
  ['2027-01-01', { '128M': 12.60, '138M': 12.63, '150M': 12.93 }]];
const FRAIS = [
  ['2026-01-01', { REPAS: 16.36, UNIQUE: 10.07, NUIT: 9.81, SPEC: 4.42, CC: 8.87, GD1: 52.31, GD2: 68.67 }],
  ['2026-12-01', { REPAS: 16.85, UNIQUE: 10.37, NUIT: 10.10, SPEC: 4.55, CC: 9.14, GD1: 53.88, GD2: 70.73 }]];
const DIM = [['2026-01-01', [12.45, 28.94]], ['2027-01-01', [12.95, 30.10]]];
const NOMS = { REPAS: 'Repas', UNIQUE: 'Repas unique', NUIT: 'Repas unique de nuit', SPEC: 'Indemnité spéciale', CC: 'Casse-croûte', GD1: 'Découcher + 1 repas', GD2: 'Découcher + 2 repas' };

/* ---------- heure française ---------- */
const lastSunday = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0)); return (d.getTime() / 60000) - d.getUTCDay() * DAY + 60; };
const offset = t => { const y = new Date(t * 60000).getUTCFullYear(); return t >= lastSunday(y, 2) && t < lastSunday(y, 9) ? 120 : 60; };
const local = t => t + offset(t);
const fromWall = (str, utc) => { const w = Date.parse(str.slice(0, 16) + ':00Z') / 60000; if (utc) return w; return offset(w - 120) === 120 ? w - 120 : w - 60; };
const wall = (t, utc) => new Date((utc ? t : local(t)) * 60000).toISOString().slice(0, 16);
const dayIdx = t => Math.floor(local(t) / DAY);
const dayStr = d => new Date(d * DAY * 60000).toISOString().slice(0, 10);
const dayNum = s => Date.parse(s + 'T00:00Z') / 86400000;
const weekday = d => (d + 3) % 7;           // 0 = lundi
const monday = d => d - weekday(d);
const midnight = d => fromWall(dayStr(d) + 'T00:00');

const quarterKey = m => { const d = dayStr(m + 3); return d.slice(0, 4) + '-T' + Math.ceil(+d.slice(5, 7) / 3); };

/* minutes de [s,e] tombant chaque jour dans la plage locale [a,b] (b<=a : à cheval sur minuit) */
function inWindow(s, e, a, b) {
  const ls = local(s), le = ls + (e - s);
  const spans = b > a ? [[a, b]] : [[0, b], [a, DAY]];
  let n = 0;
  for (let d = Math.floor(ls / DAY); d * DAY < le; d++)
    for (const [x, y] of spans) n += Math.max(0, Math.min(le, d * DAY + y) - Math.max(ls, d * DAY + x));
  return n;
}
const covers = (s, e, a, b) => { const ls = local(s), le = local(e); for (let d = Math.floor(ls / DAY); d <= Math.floor(le / DAY); d++) if (ls <= d * DAY + a && le >= d * DAY + b) return true; return false; };

function holidays(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    gg = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - gg + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = Date.UTC(y, mo - 1, da) / 86400000;
  return new Set(['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].map(x => dayNum(y + '-' + x)).concat([easter + 1, easter + 39, easter + 50]));
}
const isHoliday = d => holidays(+dayStr(d).slice(0, 4)).has(d);

const DEFAUTS = { profil: 'long', coeff: '150M', anciennete: 0, taux: 0, garanties: 186, decompte: 'mois', dispo: true, utc: false, inter: false, majFrais: 0, primes: 0, cotis: 22, hAbs: 7 };

/* ---------- analyse complète ---------- */
function analyse(state, now) {
  const cfg = Object.assign({}, DEFAUTS, state.cfg);
  const segs = state.acts.filter(a => a.t !== 'R').map(a => ({ ...a, e: a.e ?? Math.max(now, a.s) })).filter(a => a.e > a.s).sort((a, b) => a.s - b.s);
  const svc = x => x.t !== 'A' || cfg.dispo;
  const shifts = [];
  for (const x of segs) {
    const cur = shifts[shifts.length - 1];
    if (cur && x.s - cur.end < 9 * H) { cur.segs.push(x); cur.end = Math.max(cur.end, x.e); }
    else shifts.push({ key: x.id, start: x.s, end: x.e, segs: [x] });
  }
  const alerts = [];
  const alert = (t, level, msg, tag) => alerts.push({ t, level, msg, tag });
  /* étiquette courte : [icône, texte « constaté/limite »] */
  const hh = m => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`;
  const tag = (icon, label, v, max) => [icon, `${label} ${hh(v)}/${hh(max)}`];

  /* repos = intervalles sans activité */
  const gaps = shifts.map((s, i) => {
    const next = shifts[i + 1];
    const end = next ? next.start : Math.max(now, s.end);
    return { i, start: s.end, end, dur: end - s.end, open: !next, used: 0, cap: 0 };
  });
  const weekly = gaps.filter(r => r.dur >= DAY).map(r => ({ ...r, reduced: r.dur < 45 * H, owed: Math.max(0, 45 * H - r.dur), deadline: midnight(monday(dayIdx(r.start)) + 28), paidOn: null }));
  gaps.forEach(r => r.cap = r.dur >= 45 * H ? r.dur - 45 * H : (r.dur >= 9 * H && r.dur < DAY ? r.dur - 9 * H : 0));
  for (const w of weekly) {
    if (w.open || !w.owed) continue;
    const r = gaps.find(r => r.i > w.i && r.cap >= w.owed && r.start < w.deadline);
    if (r) { (r.comps || (r.comps = [])).push(w); r.cap -= w.owed; r.used += w.owed; w.paidOn = r.start; }
  }
  weekly.forEach((w, k) => {
    const prev = weekly[k - 1];
    if (w.open) return;
    if (w.owed && !w.paidOn) alert(w.start, now > w.deadline ? 'bad' : 'warn', now > w.deadline ? 'Compensation de repos hebdomadaire réduit non prise dans le délai' : 'Compensation de repos à prendre');
    if (prev && prev.reduced && w.reduced && !cfg.inter) alert(w.start, 'bad', 'Deux repos hebdomadaires réduits consécutifs');
  });
  weekly.forEach((w, k) => { const prev = weekly[k - 1]; if (prev && w.start - prev.end > 144 * H) alert(w.start, 'bad', 'Repos hebdomadaire commencé après plus de 6 périodes de 24 h'); });

  /* journées */
  let reducedCount = 0, prevAway = false;
  shifts.forEach((s, i) => {
    const gap = gaps[i];
    const keys = [...new Set(s.segs.map(x => x.amp ?? x.id))], ms = keys.map(k => state.meta[k]).filter(Boolean);
    s.key = keys[0];
    s.drive = s.work = s.avail = s.service = s.night = s.early = 0;
    let acc = 0, had15 = false, last = s.start, run = 0, pauses = 0;
    s.maxCont = 0; s.maxRun = 0; s.split = false;
    for (const x of s.segs) {
      const d = x.e - x.s, p = x.s - last;
      if (p >= 45 || (p >= 30 && had15)) { acc = 0; had15 = false; } else if (p >= 15) had15 = true;
      if (p >= 15) { run = 0; pauses += p; }
      if (p >= 180) s.split = true;
      last = x.e;
      s[x.t === 'D' ? 'drive' : x.t === 'W' ? 'work' : 'avail'] += d;
      if (x.t === 'D') { acc += d; s.maxCont = Math.max(s.maxCont, acc); }
      if (svc(x)) { run += d; s.maxRun = Math.max(s.maxRun, run); s.service += d; s.night += inWindow(x.s, x.e, 21 * H, 6 * H); s.early += inWindow(x.s, x.e, 0, 5 * H); }
    }
    s.contNow = acc; s.had15 = had15;
    s.amplitude = s.end - s.start;
    s.maxService = s.early > 0 ? 10 * H : 12 * H;
    s.ongoing = gap.open && now - s.end < 9 * H;
    s.restIn24 = Math.min(gap.end, s.start + DAY) - s.end;
    const t = s.start;
    if (s.amplitude > 900) alert(t, 'bad', `Amplitude ${fmt(s.amplitude)} (seuil 15 h)`, ['am']);
    if (s.maxCont > 270) alert(t, 'bad', `Conduite continue ${fmt(s.maxCont)} sans pause réglementaire (max 4 h 30)`, tag('pause', 'Pause', s.maxCont, 270));
    if (s.drive > 600) alert(t, 'bad', `Conduite journalière ${fmt(s.drive)} (max 10 h)`, tag('drive', 'Cond.', s.drive, 600));
    if (s.service > s.maxService) alert(t, 'bad', `Temps de service ${fmt(s.service)} (max ${s.maxService / 60} h${s.early ? ', travail entre 0 h et 5 h' : ''})`, tag('work', 'TTE', s.service, s.maxService));
    if (s.maxRun > 360) alert(t, 'bad', 'Plus de 6 h de travail consécutives sans pause', tag('pause', 'Pause', s.maxRun, 360));
    else if (s.service > 540 && pauses < 45) alert(t, 'warn', 'Plus de 9 h de travail : 45 min de pause attendues', tag('pause', 'Pause prise', pauses, 45));
    else if (s.service > 360 && pauses < 30) alert(t, 'warn', 'Plus de 6 h de travail : 30 min de pause attendues', tag('pause', 'Pause prise', pauses, 30));
    /* repos journalier */
    const isWeekly = gap.dur >= DAY;
    const pending = gap.open && now < s.start + DAY;
    s.rest = { dur: gap.dur, open: gap.open, comps: gap.comps || [], weekly: weekly.find(w => w.i === i) };
    s.restType = isWeekly ? (gap.dur >= 45 * H ? 'hebdo normal' : 'hebdo réduit') : null;
    if (!isWeekly) {
      const eff = Math.min(s.restIn24, gap.dur - gap.used);
      if (pending && gap.dur < 11 * H) s.restType = 'en cours';
      else if (eff >= 11 * H || (s.split && eff >= 9 * H)) s.restType = 'normal';
      else if (eff >= 9 * H) { s.restType = 'réduit'; if (++reducedCount > 3) alert(t, 'bad', 'Plus de 3 repos journaliers réduits entre deux repos hebdomadaires', ['rest', `Repos réduits ${reducedCount}/3`]); }
      else { s.restType = 'insuffisant'; alert(t, 'bad', `Repos journalier de ${fmt(Math.max(0, s.restIn24))} dans les 24 h (min 9 h)`, tag('rest', 'Repos', Math.max(0, s.restIn24), 540)); }
    }
    s.reducedBefore = reducedCount;
    if (isWeekly) reducedCount = 0;
    /* frais */
    s.away = ms.some(m => m.away);
    const force = ms.find(m => typeof m.cc === 'boolean')?.cc;
    const other = ms.reduce((n, m) => n + (+m.other || 0), 0);
    const items = {};
    const add = (c, n = 1) => items[c] = (items[c] || 0) + n;
    const lunch = covers(s.start, s.end, 705, 855), dinner = covers(s.start, s.end, 1125, 1275);
    if (s.away) add(lunch ? 'GD2' : 'GD1');
    else {
      if (lunch) add('REPAS'); if (dinner) add('REPAS');
      const cc = force ?? (!prevAway && (local(s.start) % DAY) < 300);
      if (cc) add('CC');
      else if (!items.REPAS && s.segs.filter(svc).reduce((n, x) => n + inWindow(x.s, x.e, 22 * H, 7 * H), 0) >= 240) add('NUIT');
    }
    if (s.away && force) add('CC');
    const bar = pick(FRAIS, dayStr(dayIdx(s.start)));
    s.frais = Object.entries(items).filter(([, n]) => n > 0).map(([c, n]) => ({ code: c, nom: NOMS[c], n, eur: round(n * bar[c] * (1 + cfg.majFrais / 100)) }));
    if (other) s.frais.push({ code: 'AUTRE', nom: 'Autres frais', n: 1, eur: other });
    s.fraisTotal = round(s.frais.reduce((a, f) => a + f.eur, 0));
    prevAway = s.away;
  });

  /* semaines civiles */
  const days = {};   // jour local -> minutes
  for (const x of segs) {
    for (let d = dayIdx(x.s); midnight(d) < x.e; d++) {
      const a = Math.max(x.s, midnight(d)), b = Math.min(x.e, midnight(d + 1));
      if (b <= a) continue;
      const o = days[d] || (days[d] = { drive: 0, service: 0, night: 0 });
      if (x.t === 'D') o.drive += b - a;
      if (svc(x)) { o.service += b - a; o.night += inWindow(a, b, 21 * H, 6 * H); }
    }
  }
  const weeks = {};
  const wk = m => weeks[m] || (weeks[m] = { drive: 0, service: 0, ext: 0 });
  for (const d in days) { const w = wk(monday(+d)); w.drive += days[d].drive; w.service += days[d].service; }
  for (const s of shifts) if (s.drive > 540) { const m = monday(dayIdx(s.start)), w = wk(m); if (++w.ext > 2) alert(s.start, 'bad', 'Plus de 2 journées de conduite au-delà de 9 h dans la semaine', ['drive', `10h ${w.ext}/2`]); }
  const maxWeek = cfg.profil === 'long' ? 56 * H : 52 * H;
  for (const m in weeks) {
    const w = weeks[m], two = w.drive + (weeks[m - 7]?.drive || 0), t = midnight(+m);
    if (w.drive > 56 * H) alert(t, 'bad', `Conduite hebdomadaire ${fmt(w.drive)} (max 56 h)`);
    if (two > 90 * H) alert(t, 'bad', `Conduite sur deux semaines ${fmt(two)} (max 90 h)`);
    if (w.service > maxWeek) alert(t, 'bad', `Temps de service hebdomadaire ${fmt(w.service)} (max ${maxWeek / 60} h)`);
  }
  /* moyenne par trimestre : semaines du lundi au dimanche, rattachées au trimestre de leur jeudi */
  const avgWeek = cfg.profil === 'long' ? 53 * H : 50 * H;
  const quarters = {}, mondays = Object.keys(weeks).map(Number), first = Math.min(...mondays);
  for (const m of mondays) {
    const k = quarterKey(m);
    if (quarters[k]) continue;
    let from = m; while (quarterKey(from - 7) === k) from -= 7;
    const list = []; for (let w = from; quarterKey(w) === k; w += 7) list.push(w);
    const service = list.reduce((n, w) => n + (weeks[w]?.service || 0), 0);
    const elapsed = list.filter(w => w >= first && w <= monday(dayIdx(now))).length || 1;
    const q = quarters[k] = { n: list.length, service, elapsed, avg: service / elapsed, max: avgWeek * list.length };
    const t = midnight(list[list.length - 1]);
    if (service > q.max) alert(Math.min(t, now), 'bad', `Temps de service du trimestre ${fmt(service)} (moyenne max ${avgWeek / 60} h sur ${q.n} semaines, soit ${q.max / 60} h)`);
    else if (q.avg > avgWeek) alert(Math.min(t, now), 'warn', `Moyenne du trimestre ${fmt(q.avg)} par semaine (max ${avgWeek / 60} h)`);
  }
  alerts.sort((a, b) => b.t - a.t);
  return { cfg, shifts, weekly, weeks, days, alerts, maxWeek, quarters, avgWeek };
}

/* ---------- tableau de bord ---------- */
function status(r, now) {
  const last = r.shifts[r.shifts.length - 1];
  const active = last && now - last.end < 9 * H ? last : null;
  const m = monday(dayIdx(now)), w = r.weeks[m] || { drive: 0, service: 0, ext: 0 }, p = r.weeks[m - 7] || { drive: 0 };
  let cont = active ? active.contNow : 0;
  if (active && (now - active.end >= 45 || (now - active.end >= 30 && active.had15))) cont = 0;
  const lastWeekly = [...r.weekly].reverse().find(x => !x.open);
  const drive = active ? active.drive : 0;
  const extLeft = Math.max(0, 2 - (w.ext - (drive > 540 ? 1 : 0)));
  return {
    active, cont, contLeft: Math.max(0, 270 - cont),
    drive, driveMax: extLeft ? 600 : 540, extLeft,
    week: w.drive, weekLeft: Math.max(0, Math.min(56 * H - w.drive, 90 * H - p.drive - w.drive)), two: w.drive + p.drive,
    weekService: w.service, quarter: r.quarters[quarterKey(m)],
    service: active ? active.service : 0, serviceMax: active ? active.maxService : 12 * H,
    restBy: active ? { normal: active.start + 13 * H, reduit: active.start + 15 * H, reducedLeft: Math.max(0, 3 - active.reducedBefore) } : null,
    weeklyBy: lastWeekly ? lastWeekly.end + 144 * H : null,
    owed: r.weekly.filter(x => !x.open && x.owed && !x.paidOn)
  };
}

/* ---------- paie mensuelle ---------- */
function paie(state, r, ym) {
  const c = r.cfg, first = dayNum(ym + '-01');
  const next = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 1)).getTime() / 86400000;
  const date = ym + '-01';
  const anc = c.anciennete >= 15 ? 1.08 : c.anciennete >= 10 ? 1.06 : c.anciennete >= 5 ? 1.04 : c.anciennete >= 2 ? 1.02 : 1;
  const mini = Math.max(pick(SMIC, date), round(pick(GRILLE, date)[c.coeff] * anc));
  const taux = Math.max(+c.taux || 0, 0) || mini;
  const abs = state.abs.filter(a => a.d.startsWith(ym)).reduce((n, a) => n + +a.h, 0);
  let service = 0, night = 0, dim = 0, nDim = 0, mai = 0;
  const bar = pick(DIM, date);
  for (let d = first; d < next; d++) {
    const o = r.days[d]; if (!o || !o.service) continue;
    service += o.service; night += o.night;
    if (dayStr(d).endsWith('05-01')) mai += o.service;
    else if (weekday(d) === 6 || isHoliday(d)) { dim += bar[o.service < 180 ? 0 : 1]; nDim++; }
  }
  const worked = service / 60, total = worked + abs;
  let h25 = 0, h50 = 0, paid;
  if (c.decompte === 'mois') {
    paid = Math.max(total, +c.garanties);
    h25 = Math.max(0, Math.min(paid, 186) - 151.67); h50 = Math.max(0, paid - 186);
  } else {
    for (let m = monday(first); m + 6 < next; m += 7) {
      if (m + 6 < first) continue;
      let h = (r.weeks[m]?.service || 0) / 60;
      h += state.abs.filter(a => monday(dayNum(a.d)) === m).reduce((n, a) => n + +a.h, 0);
      h25 += Math.max(0, Math.min(h, 43) - 35); h50 += Math.max(0, h - 43);
    }
    paid = 151.67 + h25 + h50;
  }
  const lines = [
    ['Salaire de base', 151.67, taux, round(151.67 * taux)],
    ['Heures à 125 %', h25, round(taux * 1.25), round(h25 * taux * 1.25)],
    ['Heures à 150 %', h50, round(taux * 1.5), round(h50 * taux * 1.5)],
    ['Prime de nuit (21 h – 6 h)', night / 60, round(pick(GRILLE, date)['150M'] * .2), round(night / 60 * pick(GRILLE, date)['150M'] * .2)],
    ['Dimanches et fériés', nDim, null, round(dim)],
    ['1er mai travaillé (+100 %)', mai / 60, taux, round(mai / 60 * taux)],
    ['Primes fixes', null, null, round(+c.primes || 0)]
  ].filter((l, i) => i === 0 || l[3] > 0);
  const brut = round(lines.reduce((n, l) => n + l[3], 0));
  const frais = round(r.shifts.filter(s => dayStr(dayIdx(s.start)).startsWith(ym)).reduce((n, s) => n + s.fraisTotal, 0));
  const net = round(brut * (1 - c.cotis / 100));
  /* repos compensateur trimestriel */
  const qm = Math.floor((+ym.slice(5) - 1) / 3) * 3;
  const seuil = c.profil === 'long' ? 186 : 169;
  let ot = 0;
  for (let k = 0; k < 3; k++) {
    const key = ym.slice(0, 5) + String(qm + k + 1).padStart(2, '0');
    const h = Object.entries(r.days).filter(([d]) => dayStr(+d).startsWith(key)).reduce((n, [, o]) => n + o.service, 0) / 60;
    ot += Math.max(0, h - seuil);
  }
  const rcq = ot > 108 ? 2.5 : ot >= 80 ? 1.5 : ot >= 41 ? 1 : 0;
  return { taux, mini, worked, abs, paid, night: night / 60, nightRest: night / 60 > 50 ? night / 60 * .05 : 0, lines, brut, net, frais, total: round(net + frais), ot, rcq };
}

const round = x => Math.round(x * 100) / 100;
const fmt = m => { m = Math.round(m); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

const api = { analyse, status, paie, fromWall, wall, local, dayIdx, dayStr, dayNum, monday, midnight, fmt, holidays, DEFAUTS, NOMS };
if (typeof module !== 'undefined') module.exports = api; else g.Engine = api;
})(this);

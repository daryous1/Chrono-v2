'use strict';
/* Saisie chrono (modèle v2.6) : une amplitude, puis des lignes conduite / autres tâches / repos en durées. */
const openSet = new Set();
const newRow = () => ({ startTime: '', autoStart: true, drive: '', other: '', rest: '' });
const parseDur = v => { const s = String(v ?? '').trim(); if (!s) return 0; const m = s.match(/^(\d{1,3})[.:,h]([0-5]\d)$/i); return m ? +m[1] * 60 + +m[2] : null; };
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function calcAmp(amp, utc) {
  const start = Engine.fromWall(`${amp.date}T${amp.startTime}`, utc);
  let cur = start, drive = 0, other = 0, invalid = false;
  const rows = amp.rows.map((r, i) => {
    let s = cur;
    if (r.autoStart === false && r.startTime) {
      s = Engine.fromWall(`${Engine.wall(cur, utc).slice(0, 10)}T${r.startTime}`, utc);
      if (i > 0 && s < cur) s += 1440;
    }
    const v = [r.drive, r.other, r.rest].map(parseDur);
    if (v.includes(null)) invalid = true;
    const [d, o, p] = v.map(x => x || 0);
    drive += d; other += o; cur = s + d + o + p;
    return { s, d, o, p, e: cur };
  });
  return { start, end: cur, drive, other, invalid, rows };
}

/* Transforme les amplitudes en activités pour le moteur de calcul. */
function derive(S) {
  const utc = !!S.cfg.utc;
  S.acts = []; S.meta = {};
  /* les semaines archivées sont repérées par leur lundi */
  S.archives.weeks = Object.fromEntries(Object.entries(S.archives.weeks).map(([k, v]) => [Engine.dayStr(Engine.monday(Engine.dayNum(k))), v]));
  for (const amp of S.amplitudes) {
    calcAmp(amp, utc).rows.forEach((r, i) => {
      if (r.d) S.acts.push({ id: `${amp.id}-${i}d`, amp: amp.id, t: 'D', s: r.s, e: r.s + r.d });
      if (r.o) S.acts.push({ id: `${amp.id}-${i}w`, amp: amp.id, t: 'W', s: r.s + r.d, e: r.s + r.d + r.o });
    });
    const al = amp.allowances || {};
    S.meta[amp.id] = { away: !!al.overnight, cc: al.snack, other: +al.other || 0 };
  }
}

/* Reprend une sauvegarde ou les données enregistrées de la v2.6. */
function reprise(d) {
  const id = x => /^[\w]+$/.test(x) ? x : uid();
  const txt = x => String(x ?? '').slice(0, 8);
  const s = d.settings || {};
  const cfg = d.cfg || { garanties: +s.normalHoursMonth || 169, taux: +s.hourlyRate > 12.51 ? +s.hourlyRate : 0 };
  const amplitudes = d.amplitudes.filter(a => /^\d{4}-\d\d-\d\d$/.test(a.date) && /^\d\d:\d\d$/.test(a.startTime)).map(a => ({
    id: id(a.id), date: a.date, startTime: a.startTime,
    rows: (a.rows?.length ? a.rows : [newRow()]).map(r => ({ startTime: txt(r.startTime), autoStart: r.autoStart !== false, drive: txt(r.drive), other: txt(r.other), rest: txt(r.rest) })),
    allowances: { snack: a.allowances?.snack, overnight: !!a.allowances?.overnight, other: +a.allowances?.other || 0 }
  }));
  const abs = (d.abs || []).filter(a => /^\w+$/.test(a.id) && /^\d{4}-\d\d-\d\d$/.test(a.d) && Number.isFinite(a.h));
  return { cfg, amplitudes, abs, acts: [], meta: {}, archives: { weeks: { ...d.archives?.weeks }, months: { ...d.archives?.months } } };
}

function vSaisie(r) {
  const utc = cfg().utc;
  const list = S.amplitudes.map(a => ({ a, c: calcAmp(a, utc) })).sort((x, y) => x.c.start - y.c.start);
  /* suivi 4 h 30, ligne par ligne */
  let cont = 0, had15 = false, last = 0;
  const pause = p => { if (p >= 45 || (p >= 30 && had15)) { cont = 0; had15 = false; } else if (p >= 15) had15 = true; };
  for (const x of list) {
    /* semaine civile : lundi 00 h à dimanche 24 h */
    x.week = Engine.dayStr(Engine.monday(Engine.dayNum(x.a.date)));
    x.cont = x.c.rows.map(row => {
      if (row.d + row.o === 0) return 0;
      pause(row.s - last);
      cont += row.d; const v = cont;
      last = row.s + row.d + row.o;
      return v;
    });
  }
  const months = {};
  for (const x of [...list].reverse()) ((months[x.a.date.slice(0, 7)] ||= {})[x.week] ||= []).push(x);
  const details = (key, cls, first, summary, body) => `<details class="${cls}" data-open="${key}" ${openSet.has(key) || (first && !openSet.has('!' + key)) ? 'open' : ''}><summary>${summary}</summary>${body}</details>`;
  const today = E.wall(now(), utc);
  const html = Object.entries(months).sort((a, b) => b[0].localeCompare(a[0])).map(([m, weeks], mi) => {
    const mLock = !!S.archives.months[m];
    const body = Object.entries(weeks).sort((a, b) => b[0].localeCompare(a[0])).map(([w, amps], wi) => {
      const lock = mLock || !!S.archives.weeks[w];
      return details('w' + m + w, 'week', !lock && mi === 0 && wi === 0, weekHead(w, r),
        `<button class="small" data-act="arch-weeks" data-key="${w}">${S.archives.weeks[w] ? 'Réouvrir la semaine' : 'Archiver la semaine (payée)'}</button>` +
        amps.map(x => ampHtml(x, r, lock) + restHtml(x, r)).join(''));
    }).join('');
    const label = new Date(m + '-01T00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return details('m' + m, 'month', mi === 0, `<b class="cap">${label}</b>${mLock ? ' <span class="mute">archivé</span>' : ''}`,
      `<button class="small" data-act="arch-months" data-key="${m}">${mLock ? 'Réouvrir le mois' : 'Archiver le mois (payé)'}</button>${body}`);
  }).join('');
  return `<section><h2>Nouvelle amplitude</h2><form class="newamp">
    <label>Date de début<input type="date" name="d" value="${today.slice(0, 10)}" required></label>
    <label>Heure de début${utc ? ' (UTC)' : ''}<input type="time" name="h" required></label>
    <button class="primary">＋ Créer l'amplitude</button></form></section>
    ${html || '<p class="mute">Aucune amplitude. Créez la première avec la date et l\'heure de début.</p>'}`;
}

/* heure de fin, précédée de (+1) si elle tombe le lendemain */
function endTxt(c, utc) {
  const a = Engine.wall(c.start, utc), b = Engine.wall(c.end, utc);
  const days = Engine.dayNum(b.slice(0, 10)) - Engine.dayNum(a.slice(0, 10));
  return (days ? `(+${days}) ` : '') + b.slice(11);
}

function ampHtml({ a, c, cont }, r, lock) {
  const utc = cfg().utc, dis = lock ? 'disabled' : '', al = a.allowances;
  const clock = t => E.wall(t, utc).slice(11);
  const shift = r.shifts.find(s => s.segs.some(x => x.amp === a.id));
  const mine = shift && shift.key === a.id;
  const al_ = mine ? r.alerts.filter(x => x.t === shift.start) : [];
  const cc = al.snack ?? !!shift?.frais.some(f => f.code === 'CC');
const inp = (i, f, label, value, type, iconName) =>
  `<label>${iconName
    ? `<svg class="field-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[iconName]}</svg>`
    : label}
  <input ${type === 'time' ? 'type="time"' : 'type="text" inputmode="decimal" placeholder="00.00" autocomplete="off"'}
  aria-label="${label}" title="${label}"
  data-amp="${a.id}" data-row="${i}" data-f="${f}"
  id="${a.id}-${i}-${f}" value="${esc(value)}" ${dis}></label>`;
  const rows = a.rows.map((row, i) => `<div class="line">
${inp(i, 'startTime', 'Début activité', clock(c.rows[i].s), 'time')}
${inp(i, 'drive', 'Conduite', row.drive, null, 'drive')}
${inp(i, 'other', 'Autres tâches', row.other, null, 'work')}
${inp(i, 'rest', 'Repos', row.rest, null, 'rest')}    <div class="row foot"><span class="mute">Fin ${clock(c.rows[i].e)}</span>${cont[i] > 270 ? `<span class="bad">4 h 30 dépassées : ${fmt(cont[i])}</span>` : ''}<button class="small" data-act="rmrow" data-id="${a.id}" data-row="${i}" ${dis} aria-label="Supprimer la ligne">×</button></div></div>`).join('');
  const chk = (f, label, on) => `<label class="check"><input type="checkbox" data-amp="${a.id}" data-al="${f}" id="${a.id}-${f}" ${on ? 'checked' : ''} ${dis}> ${label}</label>`;
  return `<details class="amp" data-open="${a.id}" ${openSet.has(a.id) ? 'open' : ''}><summary><b>${dateTxt(c.start)} · ${clock(c.start)} → ${endTxt(c, utc)}</b>
<span class="chips">
  ${chip('', ['am', hhmm(c.end - c.start).replace(':', 'h')])}
  ${chip('', ['drive', hhmm(c.drive).replace(':', 'h')])}
  ${chip('', ['work', hhmm(c.drive + c.other).replace(':', 'h')])}
</span>
    ${chips(c, al_)}</summary>
    <p class="mute">Durées au format HH.MM (01.25 = 1 h 25).</p>${rows}
    <p class="bad">${c.invalid ? 'Format invalide : utilisez HH.MM (ex. 01.25).' : ''}</p>
    <button class="small" data-act="addrow" data-id="${a.id}" ${dis}>＋ Ajouter une ligne</button>
    ${al_.map(x => `<p class="${x.level}">${x.msg}</p>`).join('')}
    <h2 class="frais">Frais de déplacement</h2>${chk('snack', 'Casse-croûte', cc)}${chk('overnight', 'Découcher', al.overnight)}
    <label>Autres frais (€)<input type="number" min="0" step="0.01" data-amp="${a.id}" data-al="other" id="${a.id}-other-fee" value="${al.other || ''}" ${dis}></label>
    <p>${mine ? `Total : <b>${eur(shift.fraisTotal)}</b> <span class="mute">${shift.frais.map(f => (f.n > 1 ? f.n + ' × ' : '') + f.nom).join(', ')}</span>` : shift ? '<span class="mute">Frais comptés avec l\'amplitude précédente (moins de 9 h de repos entre les deux).</span>' : ''}</p>
    <button class="small bad" data-act="del" data-id="${a.id}" ${dis}>Supprimer l'amplitude</button></details>`;
}

/* totaux de la semaine civile, journées à cheval sur minuit comprises */
function weekHead(w, r) {
  const m = Engine.dayNum(w), t = r.weeks[m] || { drive: 0, service: 0 };
  const two = t.drive + (r.weeks[m - 7]?.drive || 0);
  const item = (label, v, max) => `<span class="${v > max ? 'bad' : ''}">${label} ${fmt(v)} / ${max / 60} h</span>`;
  const short = d => Engine.dayStr(d).split('-').reverse().slice(0, 2).join('/');
  const q = Object.entries(r.quarters).find(([k]) => k === Engine.dayStr(m + 3).slice(0, 4) + '-T' + Math.ceil(+Engine.dayStr(m + 3).slice(5, 7) / 3))?.[1];
  return `<b>Semaine du lun. ${short(m)} au dim. ${short(m + 6)}</b>${S.archives.weeks[w] ? ' <span class="mute">archivée</span>' : ''}
    <span class="totals">${item('Conduite', t.drive, 3360)}${item('Conduite 2 sem.', two, 5400)}${item('Service', t.service, r.maxWeek)}${q ? item('Moy. trimestre', q.avg, r.avgWeek) : ''}</span>`;
}

/* repos précédant l'amplitude, affiché sous sa carte (liste du plus récent au plus ancien) */
function restHtml({ a, c }, r) {
  const i = r.shifts.findIndex(s => s.segs.some(x => x.amp === a.id));
  if (i < 0) return '';
  const day = t => dateTxt(t);
  const line = (cls, title, details) => `<div class="rest ${cls}"><b>${title}</b>${details.map(d => `<span>${d}</span>`).join('')}</div>`;
  /* coupure de moins de 9 h entre deux amplitudes d'une même journée */
  const before = S.amplitudes.map(x => calcAmp(x, cfg().utc)).filter(x => x.start < c.start).sort((x, y) => y.start - x.start)[0];
  if (r.shifts[i].key !== a.id) return before ? line('bad', `Coupure de ${fmt(Math.max(0, c.start - before.end))}`, ['Moins de 9 h : ne compte pas comme repos journalier']) : '';
  const prev = r.shifts[i - 1];
  if (!prev) return '';
  const { rest, restType } = prev;
  const comps = rest.comps.map(w => `<span class="ok">Inclut la compensation de ${fmt(w.owed)} (repos réduit du ${day(w.start)})</span>`);
  const w = rest.weekly;
  if (w) {
    const comp = !w.owed ? [] : [w.paidOn
      ? `<span class="ok">Réduction de ${fmt(w.owed)} compensée le ${day(w.paidOn)}</span>`
      : `<span class="${now() > w.deadline ? 'bad' : 'warn'}">${fmt(w.owed)} à compenser avant le ${day(w.deadline - 1)}${now() > w.deadline ? ' : délai dépassé' : ''}</span>`];
    return line(w.reduced ? 'warn' : 'ok', `Repos hebdomadaire ${w.reduced ? 'réduit' : 'normal'} · ${fmt(rest.dur)}`, [...comp, ...comps, 'Compteur des repos journaliers réduits remis à 0']);
  }
  const type = { normal: ['ok', 'normal'], 'réduit': ['warn', 'réduit'], insuffisant: ['bad', 'insuffisant'] }[restType] || ['', restType];
  const notes = [];
  if (restType === 'normal' && prev.split && prev.restIn24 < 660) notes.push('Fractionné (3 h + 9 h)');
  if (prev.restIn24 < rest.dur && restType !== 'normal') notes.push(`${fmt(Math.max(0, prev.restIn24))} dans les 24 h suivant la prise de service`);
  const n = prev.reducedBefore;
  notes.push(`<span class="${n > 3 ? 'bad' : n === 3 ? 'warn' : ''}">Repos journaliers réduits depuis le repos hebdo : ${n} / 3</span>`);
  return line(type[0], `Repos journalier ${type[1]} · ${fmt(rest.dur)}`, [...notes, ...comps]);
}

const ICONS = {
  am: '<path d="M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3"/>',
  work: '<path d="M5 19 17 7M19 19 7 7M14 4l6 6M10 4 4 10"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  drive: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M3 11h7M14 11h7M12 15v6"/>',
  rest: '<path d="M3 6v13M3 15h18v4M21 15v-3a3 3 0 0 0-3-3H9v6"/><circle cx="6.5" cy="11.5" r="1.5"/>'
};
const chip = (level, [icon, text]) => `<span class="chip ${level}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>${text}</span>`;
/* l'amplitude affichée sur la carte sert aussi à son alerte */
function chips(c, list) {
  const amp = c.end - c.start, h = m => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
  const out = (amp > 900 ? [chip('bad', ['am', `${h(amp)}/15h00`])] : []).concat(list.filter(x => x.tag && x.tag[0] !== 'am').map(x => chip(x.level, x.tag
)));
  return out.length ? `<span class="chips">${out.join('')}</span>` : '';
}

/* redessine en gardant le champ actif */
function redraw() {
  setTimeout(() => { const id = document.activeElement?.id; save(); if (id) document.getElementById(id)?.focus({ preventScroll: true }); }, 0);
}
function saisieSubmit(ev) {
  if (!ev.target.matches('.newamp')) return;
  ev.preventDefault();
  const f = ev.target.elements, date = f.d.value, w = 'w' + date.slice(0, 7);
  if (S.archives.months[date.slice(0, 7)]) return toast('Ce mois est archivé : réouvrez-le.');
  const amp = { id: uid(), date, startTime: f.h.value, rows: [newRow()], allowances: { overnight: false, other: 0 } };
  S.amplitudes.push(amp);
  openSet.add(amp.id).add('m' + date.slice(0, 7));
  save();
  const card = document.querySelector(`[data-open="${amp.id}"]`);
  if (card) { for (let p = card; p; p = p.parentElement?.closest('details')) p.open = true; card.scrollIntoView({ block: 'start' }); }
}
function saisieChange(el) {
  const amp = S.amplitudes.find(a => a.id === el.dataset.amp);
  if (!amp) return;
  if (el.dataset.al) amp.allowances[el.dataset.al] = el.type === 'checkbox' ? el.checked : +el.value || 0;
  else {
    const i = +el.dataset.row, row = amp.rows[i], f = el.dataset.f;
    if (f === 'startTime') { row.startTime = el.value; row.autoStart = !el.value; }
    else {
      const m = parseDur(el.value);
      row[f] = m === null || !el.value.trim() ? el.value : hhmm(m);
      el.value = row[f];
      if (m && i === amp.rows.length - 1) amp.rows.push(newRow());
    }
  }
  redraw();
}
function saisieClick(b) {
  const { act, id, key } = b.dataset;
  const sure = () => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = 'Confirmer ?'; return false; };
  if (act.startsWith('arch-')) {
    const bucket = S.archives[act.slice(5)];
    if (bucket[key]) delete bucket[key]; else if (sure()) bucket[key] = new Date().toISOString(); else return;
  } else {
    const amp = S.amplitudes.find(a => a.id === id);
    if (act === 'addrow') amp.rows.push(newRow());
    else if (act === 'rmrow') { if (amp.rows.length < 2) return toast('Une amplitude garde au moins une ligne.'); if (!sure()) return; amp.rows.splice(+b.dataset.row, 1); }
    else if (act === 'del') { if (!sure()) return; S.amplitudes = S.amplitudes.filter(a => a !== amp); }
  }
  save();
}
document.addEventListener('toggle', ev => {
  const k = ev.target.dataset?.open; if (!k) return;
  if (ev.target.open) { openSet.add(k); openSet.delete('!' + k); } else { openSet.delete(k); openSet.add('!' + k); }
}, true);

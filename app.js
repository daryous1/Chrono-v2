'use strict';
const E = Engine, KEY = 'chronoSPL.v31', OLD = 'chrono-spl-v1';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const eur = n => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const fmt = E.fmt, now = () => Math.floor(Date.now() / 60000), uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const VIDE = () => ({ cfg: { garanties: 169 }, amplitudes: [], archives: { weeks: {}, months: {} }, abs: [], acts: [], meta: {} });
let S = VIDE(), tab = 'saisie', month = E.dayStr(E.dayIdx(now())).slice(0, 7);
try {
  const mine = localStorage.getItem(KEY), old = localStorage.getItem(OLD);
  if (mine) S = Object.assign(VIDE(), JSON.parse(mine));
  else if (old) S = reprise(JSON.parse(old));
} catch (e) { setTimeout(() => toast('Lecture des données impossible sur ce navigateur.'), 0); }
const cfg = () => Object.assign({}, E.DEFAUTS, S.cfg);
function save() {
  derive(S);
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Enregistrement impossible : exportez une sauvegarde.'); }
  render();
}
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3500); }

const hm = t => E.wall(t, cfg().utc).slice(11);
const dateTxt = t => new Date(E.dayIdx(t) * 864e5).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const when = t => `${dateTxt(t)} à ${hm(t)}${cfg().utc ? ' UTC' : ''}`;
function editAbs() {
  dialog(`<h2>Absence payée</h2>
  <label>Date<input type="date" name="d" value="${E.dayStr(E.dayIdx(now()))}" required></label>
  <label>Motif<select name="k"><option>Congé payé</option><option>Maladie</option><option>Férié chômé</option><option>Repos compensateur</option><option>Formation</option></select></label>
  <label>Heures payées<input type="number" name="h" value="${cfg().hAbs}" step="0.25" min="0" max="12"></label>`, f => { S.abs.push({ id: uid(), d: f.d.value, k: f.k.value, h: +f.h.value }); });
}
function dialog(html, ok, del) {
  const d = $('#dlg');
  d.innerHTML = `<form>${html}<p class="bad" id="err"></p><div class="row">${del ? '<button type="button" id="del" class="bad">Supprimer</button>' : '<span></span>'}<span><button type="button" id="no">Annuler</button> <button class="primary">Enregistrer</button></span></div></form>`;
  const f = d.querySelector('form');
  f.onsubmit = ev => { ev.preventDefault(); const err = ok(f.elements); if (err) return $('#err').textContent = err; d.close(); save(); };
  $('#no').onclick = () => d.close();
  if (del) $('#del').onclick = ev => { if (ev.target.dataset.sure) { del(); d.close(); save(); } else { ev.target.dataset.sure = 1; ev.target.textContent = 'Confirmer la suppression'; } };
  d.showModal();
}

/* ---------- vues ---------- */
const gauge = (label, val, max, txt) => { const p = max ? Math.min(100, val / max * 100) : 0; return `<div class="gauge"><div><span>${label}</span><b>${txt}</b></div><div class="track"><i class="${val > max ? 'bad' : p > 85 ? 'warn' : ''}" style="width:${p}%"></i></div></div>`; };
const alertList = (list, empty) => list.length ? `<ul>${list.map(a => `<li><span><span class="${a.level}">${a.level === 'bad' ? '● Infraction' : '▲ À surveiller'}</span> ${a.msg}<br><span class="mute">${dateTxt(a.t)}</span></span></li>`).join('')}</ul>` : `<p class="mute">${empty}</p>`;

function vJour(r) {
  const st = E.status(r, now()), rest = st.restBy;
  return `<section><h2>Ce qu'il vous reste</h2>
  ${gauge('Conduite avant pause', st.cont, 270, fmt(st.contLeft))}
  ${gauge(`Conduite du jour (max ${st.driveMax / 60} h)`, st.drive, st.driveMax, fmt(Math.max(0, st.driveMax - st.drive)))}
  ${gauge(`Temps de service (max ${st.serviceMax / 60} h)`, st.service, st.serviceMax, fmt(Math.max(0, st.serviceMax - st.service)))}
  ${gauge('Conduite de la semaine', st.week, 56 * 60, fmt(st.weekLeft))}
  ${gauge('Conduite sur 2 semaines', st.two, 90 * 60, fmt(Math.max(0, 90 * 60 - st.two)))}
  ${gauge('Service de la semaine', st.weekService, r.maxWeek, fmt(Math.max(0, r.maxWeek - st.weekService)))}
  ${st.quarter ? gauge(`Moyenne de service du trimestre (max ${r.avgWeek / 60} h)`, st.quarter.avg, r.avgWeek, fmt(st.quarter.avg)) : ''}
  ${st.quarter ? `<p class="mute">Trimestre : ${fmt(st.quarter.service)} sur ${st.quarter.max / 60} h (${st.quarter.n} semaines)</p>` : ''}
  <p class="mute">Semaines comptées du lundi 0 h au dimanche 24 h.</p>
  <p class="mute">Extensions à 10 h restantes cette semaine : ${st.extLeft}</p></section>
  <section><h2>Échéances de repos</h2><ul>
  ${rest ? `<li><span>Commencer le repos normal (11 h) avant</span><b>${when(rest.normal)}</b></li>
  <li><span>Au plus tard en repos réduit (9 h), ${rest.reducedLeft} restant(s)</span><b>${rest.reducedLeft ? when(rest.reduit) : 'épuisé'}</b></li>` : '<li class="mute">Pas de journée en cours.</li>'}
  ${st.weeklyBy ? `<li><span>Prochain repos hebdomadaire avant</span><b class="${now() > st.weeklyBy ? 'bad' : ''}">${when(st.weeklyBy)}</b></li>` : ''}
  ${st.owed.map(o => `<li><span>Compensation de ${fmt(o.owed)} avant</span><b class="${now() > o.deadline ? 'bad' : 'warn'}">${dateTxt(o.deadline - 1)}</b></li>`).join('')}</ul></section>
  <section><h2>Dernières alertes</h2>${alertList(r.alerts.filter(a => now() - a.t < 14 * 1440), 'Aucune alerte sur les 14 derniers jours.')}</section>`;
}

function vRepos(r) {
  return `<section><h2>Repos hebdomadaires</h2>${r.weekly.length ? `<ul>${[...r.weekly].reverse().map(w => {
    const state = w.open ? '<span class="mute">en cours</span>' : !w.owed ? '<span class="ok">complet</span>' : w.paidOn ? `<span class="ok">compensé le ${dateTxt(w.paidOn)}</span>` : `<span class="${now() > w.deadline ? 'bad' : 'warn'}">${fmt(w.owed)} à rendre avant le ${dateTxt(w.deadline - 1)}</span>`;
    return `<li><span><b>${fmt(w.dur)}</b> ${w.reduced ? 'réduit' : 'normal'}<br><span class="mute">depuis le ${when(w.start)}</span></span>${state}</li>`;
  }).join('')}</ul>` : '<p class="mute">Les repos de 24 h et plus entre deux activités apparaîtront ici.</p>'}
  <p class="mute">La compensation est prise en une fois, accolée à un repos d'au moins 9 h. Le repos normal de 45 h ne se prend pas en cabine.</p></section>
  <section><h2>Toutes les alertes</h2>${alertList(r.alerts.slice(0, 60), 'Aucune alerte.')}</section>`;
}

function vPaie(r) {
  const p = E.paie(S, r, month);
  return `<label>Mois<input type="month" id="month" value="${month}"></label>
  <section><h2>Estimation du mois</h2><div class="total num">${eur(p.total)}</div><p class="mute">Net estimé ${eur(p.net)} + frais ${eur(p.frais)}</p></section>
  <section><h2>Heures</h2><table><tr><td>Temps de service saisi</td><td>${fmt(p.worked * 60)}</td></tr><tr><td>Absences payées</td><td>${fmt(p.abs * 60)}</td></tr><tr><td>Heures payées</td><td>${fmt(p.paid * 60)}</td></tr><tr><td>Heures de nuit</td><td>${fmt(p.night * 60)}</td></tr>
  ${p.nightRest ? `<tr><td>Repos compensateur de nuit (5 %)</td><td>${fmt(p.nightRest * 60)}</td></tr>` : ''}<tr><td>Repos compensateur du trimestre</td><td>${p.rcq} jour(s)</td></tr></table></section>
  <section><h2>Brut</h2><table>${p.lines.map(l => `<tr><td>${l[0]}${l[1] != null && l[2] != null ? `<br><span class="mute">${(+l[1].toFixed(2)).toLocaleString('fr-FR')} h × ${eur(l[2])}</span>` : ''}</td><td>${eur(l[3])}</td></tr>`).join('')}<tr><td><b>Total brut</b></td><td><b>${eur(p.brut)}</b></td></tr></table>
  <p class="mute">Taux utilisé ${eur(p.taux)}. ${p.taux < p.mini ? `<span class="bad">Inférieur au minimum de ${eur(p.mini)}.</span>` : ''} Estimation à comparer avec votre bulletin : un accord d'entreprise peut changer ces règles.</p></section>
  ${S.abs.length ? `<section><h2>Absences</h2><ul>${[...S.abs].sort((a, b) => b.d.localeCompare(a.d)).map(a => `<li><span>${a.d.split('-').reverse().join('/')} · ${esc(a.k)} · ${a.h} h</span><button class="small noprint" data-rmabs="${a.id}">Retirer</button></li>`).join('')}</ul></section>` : ''}
  <div class="row noprint"><button data-abs>Ajouter une absence</button><button data-print>Imprimer</button><button data-csv>Exporter le mois (CSV)</button></div>`;
}

function vReglages() {
  const c = cfg();
  const num = (k, l, step = 1) => `<label>${l}<input type="number" data-cfg="${k}" value="${c[k]}" step="${step}" min="0"></label>`;
  const sel = (k, l, o) => `<label>${l}<select data-cfg="${k}">${o.map(([v, t]) => `<option value="${v}" ${String(c[k]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const chk = (k, l) => `<label class="check"><input type="checkbox" data-cfg="${k}" ${c[k] ? 'checked' : ''}> ${l}</label>`;
  return `<section><h2>Contrat</h2>
  ${sel('profil', 'Catégorie', [['long', 'Grand routier / longue distance'], ['court', 'Courte distance']])}
  ${sel('coeff', 'Coefficient', [['128M', '128M'], ['138M', '138M'], ['150M', '150M']])}
  ${num('anciennete', 'Ancienneté (années)')}
  ${num('taux', 'Taux horaire brut (0 = minimum légal ou conventionnel)', 0.01)}
  ${num('garanties', 'Heures garanties par mois', 0.01)}
  ${sel('decompte', 'Décompte des heures supplémentaires', [['mois', 'Au mois'], ['sem', 'À la semaine (35 h / 43 h)']])}
  ${num('primes', 'Primes fixes brutes par mois (€)', 0.01)}
  ${num('cotis', 'Cotisations salariales estimées (%)', 0.1)}
  ${num('hAbs', 'Heures comptées par jour d\'absence', 0.25)}</section>
  <section><h2>Calculs</h2>
  ${chk('dispo', 'Compter la disponibilité dans le temps de service')}
  ${chk('utc', 'Je saisis les heures en UTC (tickets chrono)')}
  ${chk('inter', 'Transport international : autoriser 2 repos hebdo réduits consécutifs')}
  ${num('majFrais', 'Majoration des frais (%)')}</section>
  <section><h2>Sauvegarde</h2><p class="mute">Les données restent sur cet appareil. Exportez une sauvegarde chaque semaine.</p>
  <div class="row"><button data-export>Exporter</button><label style="margin:0">Restaurer un fichier<input type="file" id="import" accept=".json"></label></div></section>`;
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function csv(r) {
  const n = x => String(x).replace('.', ',');
  const rows = [['Date', 'Début', 'Fin', 'Amplitude', 'Conduite', 'Service', 'Nuit', 'Repos', 'Frais']]
    .concat(r.shifts.filter(s => E.dayStr(E.dayIdx(s.start)).startsWith(month)).map(s => [E.dayStr(E.dayIdx(s.start)), hm(s.start), hm(s.end), fmt(s.amplitude), fmt(s.drive), fmt(s.service), fmt(s.night), s.restType || '', n(s.fraisTotal)]));
  download(`chrono-spl-${month}.csv`, '\ufeff' + rows.map(x => x.join(';')).join('\n'), 'text/csv');
}

const TABS = [['saisie', 'Saisie chrono', vSaisie], ['jour', 'Suivi', vJour], ['repos', 'Repos', vRepos], ['paie', 'Paie', vPaie], ['reg', 'Réglages', vReglages]];
let R;
function render() {
  R = E.analyse(S, now());
  $('#view').innerHTML = TABS.find(t => t[0] === tab)[2](R);
  $('#tabs').innerHTML = TABS.map(t => `<button data-tab="${t[0]}" ${t[0] === tab ? 'aria-current="page"' : ''}>${t[1]}</button>`).join('');
  $('#clock').textContent = hm(now()) + (cfg().utc ? ' UTC' : '');
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b || b.closest('dialog')) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; render(); scrollTo(0, 0); }
  else if (d.act) saisieClick(b);
  else if ('print' in d) print();
  else if (d.rmabs) { if (d.sure) { S.abs = S.abs.filter(a => a.id !== d.rmabs); save(); } else { d.sure = 1; b.textContent = 'Confirmer'; } }
  else if ('abs' in d) editAbs();
  else if ('csv' in d) csv(R);
  else if ('export' in d) download(`chrono-spl-sauvegarde-${E.dayStr(E.dayIdx(now()))}.json`, JSON.stringify(S), 'application/json');
});
document.addEventListener('change', async ev => {
  const t = ev.target;
  if (t.closest('dialog')) return;
  if (t.id === 'month') { if (t.value) month = t.value; render(); }
  else if (t.dataset.amp) saisieChange(t);
  else if (t.dataset.cfg) {
    const k = t.dataset.cfg;
    S.cfg[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? +t.value : t.value;
    if (k === 'profil') S.cfg.garanties = t.value === 'long' ? 186 : 169;
    save();
  } else if (t.id === 'import' && t.files[0]) {
    try {
      const d = JSON.parse(await t.files[0].text());
      if (!d || !Array.isArray(d.amplitudes)) throw 0;
      S = reprise(d); save(); toast('Sauvegarde restaurée.');
    } catch (e) { toast('Ce fichier n\'est pas une sauvegarde Chrono SPL.'); }
  }
});
setInterval(() => { if (tab !== 'saisie' && !$('#dlg').open && !/INPUT|SELECT/.test(document.activeElement.tagName)) render(); }, 30000);
$('#view').addEventListener('submit', saisieSubmit);
derive(S);
render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');

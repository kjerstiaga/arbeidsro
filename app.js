/* Arbeidsro – grensesnitt og lagring. Regnereglene ligger i core.js. */
"use strict";
const { pad, iso, parseD, addDays, dow, mondayOf, isoWeek, tm, mt, sum, range, parseDur, holiday, TOL } = TFCore;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => iso(new Date());
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const DN = ["Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag", "Søndag"];
const MN = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];
const nf = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 2 });
const H = m => nf.format(Math.round(m / 60 * 100) / 100);
const HS = m => { const v = Math.round(m / 60 * 100) / 100; return (v > 0 ? "+" : v < 0 ? "−" : "") + nf.format(Math.abs(v)); };
const dm = s => { const d = parseD(s); return d.getDate() + ". " + MN[d.getMonth()].slice(0, 3); };
const dmy = s => { const d = parseD(s); return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." + d.getFullYear(); };
const dlong = s => { const d = parseD(s); return DN[dow(s)] + " " + d.getDate() + ". " + MN[d.getMonth()] + " " + d.getFullYear(); };

const CATS = ["Kunde-relatert arbeid", "Prosjekt / leveranse", "Support / eskalering", "Interne møter", "Administrasjon", "Annet"];
const INTERN = ["Interne møter", "Administrasjon"];
const ABS = { ferie: "Ferie", syk: "Sykdom", avspas: "Avspasering", fri: "Permisjon / fri (lønnet)" };
const DEF = { customers: [], normMin: 450, startBal: 0, lunchMin: 30, sick: [], role: "", gtd: { items: [], reviewed: "" } };
const S = { tab: "today", days: {}, settings: { ...DEF }, storageOk: true, saveErr: false, weekStart: mondayOf(today()), month: today().slice(0, 7), range: "month", sickId: null, pendingOut: false };
const C = TFCore.makeCore(S, { today, nowMin });
const { sickGrad, norm, openSeg, calc, dayEmpty, agg, flexTotal, sickWeeks } = C;
let E = null;   // dagen som redigeres
let M = null;   // åpen dialog: {type:"edit"|"copy"|"import", ...}
let shownDay = today();

/* ---------- lagring (localStorage på denne enheten) ---------- */
const K_DAY = "tf:d:", K_SET = "tf:settings", K_BACKUP = "tf:lastBackup", K_ST = "tf:stamps";
let ST = { d: {}, s: {} }, setSnap = {};   // tidsstempler for synk, og innstillingene slik de sist ble lagret
const stampNow = prev => Math.max(Date.now(), (prev || 0) + 1);
const snapSettings = () => { setSnap = {}; for (const k in S.settings) setSnap[k] = JSON.stringify(S.settings[k]); };
const saveStamps = () => lsSet(K_ST, JSON.stringify(ST));
const syncSoon = () => { if (window.Sync) Sync.soon(); };
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); S.saveErr = false; return true; } catch (e) { S.saveErr = true; return false; } }
function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { S.saveErr = true; } }
function loadAll() {
  const days = {}; let st = null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      try {
        if (k.startsWith(K_DAY)) days[k.slice(K_DAY.length)] = JSON.parse(localStorage.getItem(k));
        else if (k === K_SET) st = JSON.parse(localStorage.getItem(k));
      } catch (e) { /* hopp over skadet post */ }
    }
    S.storageOk = true;
  } catch (e) { S.storageOk = false; }
  S.days = days; S.settings = { ...DEF, ...(st || {}) };
  let j = null; try { j = JSON.parse(lsGet(K_ST) || "null"); } catch (e) { /* skadet: start på nytt */ }
  ST = { d: TFCore.cleanStamps(j && j.d), s: TFCore.cleanStamps(j && j.s) };
  snapSettings();
}
function persistDay(s) { const v = S.days[s]; if (v) lsSet(K_DAY + s, JSON.stringify(v)); else lsDel(K_DAY + s); ST.d[s] = stampNow(ST.d[s]); saveStamps(); paintSync(); syncSoon(); }
function persistSettings() {
  lsSet(K_SET, JSON.stringify(S.settings));
  for (const k of new Set([...Object.keys(S.settings), ...Object.keys(setSnap)])) { const v = JSON.stringify(S.settings[k]); if (v !== setSnap[k]) { ST.s[k] = stampNow(ST.s[k]); setSnap[k] = v; } }
  saveStamps(); paintSync(); syncSoon();
}
/* Tar imot flettet data fra Disk og skriver bare det som er endret */
function applyMerged(m) {
  for (const k of new Set([...Object.keys(S.days), ...Object.keys(m.days)])) {
    const a = S.days[k], b = m.days[k];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if (b) lsSet(K_DAY + k, JSON.stringify(b)); else lsDel(K_DAY + k);
  }
  S.days = m.days; S.settings = { ...DEF, ...m.settings }; ST = m.st;
  lsSet(K_SET, JSON.stringify(S.settings)); saveStamps(); snapSettings(); render();
}
function mutate(s, fn) {
  const cur = JSON.parse(JSON.stringify(S.days[s] || {})); fn(cur); cur.date = s;
  if (dayEmpty(cur)) delete S.days[s]; else S.days[s] = cur;
  persistDay(s); render();
}
function setSettings(p) { S.settings = { ...S.settings, ...p }; persistSettings(); render(); }
window.addEventListener("storage", e => { if (e.key && (e.key.startsWith("tf:"))) { loadAll(); render(); } });

/* ---------- fokus bevares når visningen tegnes på nytt ---------- */
function focusKey(el) {
  if (!el || el === document.body) return null;
  if (el.id) return "#" + CSS.escape(el.id);
  const a = [...el.attributes].filter(x => x.name.startsWith("data-"));
  return a.length ? el.tagName.toLowerCase() + a.map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join("") : null;
}
function keepFocus(fn, fallback) {
  const k = focusKey(document.activeElement);
  fn();
  if (!k) return;
  const n = document.querySelector(k);
  if (n) { if (n !== document.activeElement) n.focus({ preventScroll: true }); }
  else if (fallback) { const f = $(fallback); if (f) f.focus({ preventScroll: true }); }
}

/* ---------- visninger ---------- */
const GROUPS = [["I dag", [["today", "I dag"]]], ["Timer", [["week", "Uke"], ["month", "Måned"], ["alloc", "Fordeling"], ["sick", "Gradert fravær"]]], ["Oppgaver", [["gtd", "GTD"], ["boundary", "Grenser"]]], ["Innstillinger", [["settings", "Innstillinger"]]]];
const lastView = {};
function render() {
  shownDay = today();
  keepFocus(() => {
    $("#dateLine").textContent = dlong(today()) + " · uke " + isoWeek(today());
    const cur = GROUPS.find(g => g[1].some(v => v[0] === S.tab)); lastView[cur[0]] = S.tab;
    const btn = (k, l, on, extra) => `<button type="button" ${on ? 'aria-current="page"' : ""} data-act="tab" data-k="${k}" ${extra}>${l}</button>`;
    $("#tabs").innerHTML = GROUPS.map(g => btn(lastView[g[0]] || g[1][0][0], g[0], g === cur, `data-grp="${g[0]}"`)).join("");
    $("#subtabs").hidden = cur[1].length < 2;
    $("#subtabs").innerHTML = cur[1].length < 2 ? "" : cur[1].map(v => btn(v[0], v[1], v[0] === S.tab, "data-sub")).join("");
    $("#kundeList").innerHTML = kunder().map(k => `<option value="${esc(k)}">`).join("");
    const v = { today: vToday, week: vWeek, month: vMonth, alloc: vAlloc, sick: vSick, boundary: vBoundary, gtd: vGtd, settings: vSettings }[S.tab]();
    $("#view").innerHTML = v; paintSync(); tick();
  }, "#view .hero .actions .btn");
}
function paintSync() {
  const el = $("#sync"); if (!el) return;
  let t = "Lagret på denne enheten", c = "sync";
  const sy = window.Sync && Sync.label();
  if (sy) { t = sy[0]; if (sy[1]) c = "sync " + sy[1]; }
  if (!S.storageOk) { t = "Lagrer ikke: nettleseren blokkerer lagring"; c = "sync bad"; }
  else if (S.saveErr) { t = "Kunne ikke lagre siste endring"; c = "sync bad"; }
  if (el.textContent !== t) el.textContent = t;
  el.className = c;
  const b = $("#syncBtn"); if (b) { const hide = !(window.Sync && Sync.button()); if (hide && document.activeElement === b) $("#view").focus({ preventScroll: true }); b.hidden = hide; }
}
function tick() {
  if (document.hidden) return;
  if (today() !== shownDay) { render(); return; }   // ny dag (midnatt)
  const c = $("#clock"); if (!c) return;
  const d = new Date(); c.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  const k = calc(today()), n = $("#liveNet"); if (n) n.textContent = Math.floor(k.net / 60) + ":" + pad(k.net % 60);
  const b = $("#liveBal"); if (b) { b.textContent = HS(k.bal) + " t"; b.className = "v num " + (k.bal >= 0 ? "pos" : "neg"); }
}
setInterval(tick, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (today() !== shownDay) render(); else tick(); } });

const kunder = () => { const set = new Set((S.settings.customers || []).map(k => k.trim()).filter(Boolean)); for (const s in S.days) for (const a of S.days[s].al || []) if (a.k) set.add(a.k); return [...set].sort((a, b) => a.localeCompare(b, "nb")); };
function tile(k, v, s, extra) { return `<div class="tile"><div class="k">${k}</div><div class="v num">${v}</div><div class="s">${s || ""}</div>${extra || ""}</div>`; }
function bar(p, over) { return `<div class="bar${over ? " over" : ""}" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`; }
const daysSinceBackup = () => { const b = lsGet(K_BACKUP); return b ? Math.floor((Date.parse(today()) - Date.parse(b)) / 864e5) : Infinity; };

function vToday() {
  const s = today(), d = S.days[s] || {}, c = calc(s), open = openSeg(s), lunching = !!d.lunchStart;
  const forgot = Object.keys(S.days).filter(k => k < s && openSeg(k)).sort().pop();
  const wk = agg(range(mondayOf(s), addDays(mondayOf(s), 6))); const g = sickGrad(s);
  let state = "Ikke innlogget", sub = "";
  if (lunching) { state = "På lunsj"; sub = "siden " + d.lunchStart; }
  else if (open) { state = "Innlogget"; sub = "siden " + d.seg.find(x => !x.o).i; }
  else if (d.seg && d.seg.length) { state = "Utlogget"; sub = "kl " + d.seg[d.seg.length - 1].o; }
  let btns;
  if (S.pendingOut) btns = `<div class="banner" role="group" aria-labelledby="noLunchQ"><p id="noLunchQ"><b>Ingen lunsj er registrert i dag.</b></p><div class="actions"><button type="button" class="btn pri" data-act="outChoice" data-c="trekk">Trekk ${S.settings.lunchMin} min lunsj</button><button type="button" class="btn" data-act="outChoice" data-c="ingen">Ingen lunsj</button><button type="button" class="btn ghost" data-act="outCancel">Avbryt</button></div></div>`;
  else if (!open && !lunching) btns = `<button type="button" class="btn pri xl" data-act="login">Logg inn</button><button type="button" class="btn" data-act="openDay" data-s="${s}">Fravær / rediger dag</button>`;
  else btns = (lunching ? `<button type="button" class="btn pri xl" data-act="lunchOff">Slutt lunsj</button>` : `<button type="button" class="btn xl" data-act="lunchOn">Start lunsj</button>`) + `<button type="button" class="btn dark xl" data-act="logout">Logg ut</button><button type="button" class="btn" data-act="openDay" data-s="${s}">Rediger dag</button>`;
  const absTxt = (d.abs || []).map(a => `<span class="pill warn">${ABS[a.t] || esc(a.t)} ${H(a.min)} t</span>`).join("");
  const log = [];
  for (const x of d.seg || []) log.push(`<li><span>Arbeidstid</span><span class="num">${x.i} – ${x.o || "pågår"}</span></li>`);
  if (c.lunch || d.lunchStart) log.push(`<li><span>Lunsj</span><span class="num">${c.lunch} min${d.lunchStart ? " (pågår)" : ""}</span></li>`);
  else if (d.noLunch) log.push(`<li><span>Lunsj</span><span class="mut">Ingen lunsj</span></li>`);
  for (const x of d.brk || []) log.push(`<li><span>Pause: ${esc(x.why || "privat")}</span><span class="num">−${H(x.min)} t</span></li>`);
  for (const x of d.ext || []) log.push(`<li><span>Ekstra: ${esc(x.why || "arbeid")}</span><span class="num">+${H(x.min)} t</span></li>`);
  for (const x of d.abs || []) log.push(`<li><span>${ABS[x.t] || esc(x.t)}</span><span class="num">${H(x.min)} t</span></li>`);
  const al = (d.al || []).map((a, i) => `<li><span>${esc(a.k || "—")} <span class="pill grey">${esc(a.c)}</span>${a.ref ? ` <span class="mut">${esc(a.ref)}</span>` : ""}${a.n ? ` <span class="mut">${esc(a.n)}</span>` : ""}</span><span class="num">${H(a.min)} t <button type="button" class="btn ghost sm" data-act="allocDel" data-s="${s}" data-i="${i}" aria-label="Fjern linjen ${esc(a.k || a.c)}, ${H(a.min)} timer">×</button></span></li>`).join("");
  const un = Math.max(0, c.net - c.al);
  return `
  <h2 class="sr">I dag</h2>
  ${forgot ? `<div class="banner bad"><span>Mangler utlogging for ${dm(forgot)}. Dagen teller ikke i flextid før utloggingen er satt.</span><button type="button" class="btn sm" data-act="openDay" data-s="${forgot}">Rett opp</button></div>` : ""}
  ${!S.storageOk ? `<div class="banner bad" role="alert"><span>Nettleseren blokkerer lagring. Det du registrerer nå forsvinner når du lukker siden.</span></div>` : ""}
  ${S.storageOk && Object.keys(S.days).length > 5 && daysSinceBackup() > 30 ? `<div class="banner"><span>Husk sikkerhetskopi. Dataene lagres bare på denne enheten.</span><button type="button" class="btn sm" data-act="backup">Last ned sikkerhetskopi</button></div>` : ""}
  <section class="card hero" aria-label="Stempelur">
    <div><div class="clock" id="clock" aria-hidden="true"></div><div class="state">${state} <span class="mut sub">${sub}</span></div>
    <div class="big num" id="liveNet" role="timer" aria-label="Arbeidet i dag">0:00</div><div class="biglab">arbeidet i dag (timer:minutter)</div><div class="pills">${absTxt}${d.home ? '<span class="pill">Hjemmekontor</span>' : ""}${holiday(s) ? `<span class="pill ok">${holiday(s)}</span>` : ""}</div></div>
    <div class="actions">${btns}</div>
  </section>
  <section class="tiles" aria-label="Oversikt">
    ${tile(g ? `Beregnet ramme denne uka (${100 - g} %)` : "Denne uka", `${H(wk.net)} <span class="mut small">/ ${H(wk.target)} t</span>`, wk.rem >= 0 ? `Gjenstår ${H(wk.rem)} t` : `Over med ${H(-wk.rem)} t`, bar(wk.target ? wk.net / wk.target * 100 : 0, wk.rem < -TOL))}
    ${tile("Flextid totalt", `<span class="${flexTotal() >= 0 ? "pos" : "neg"}">${HS(flexTotal())} t</span>`, "Til og med i går, pluss i dag når du er utlogget")}
    <div class="tile"><div class="k">Saldo i dag</div><div class="v num" id="liveBal"></div><div class="s">Normtid i dag: ${H(c.norm)} t</div></div>
  </section>
  <section class="card"><h2>Dagens logg</h2>${log.length ? `<ul class="log">${log.join("")}</ul>` : '<div class="empty">Ingen registreringer.</div>'}</section>
  <section class="card"><h2>Tidsfordeling</h2>
    <ul class="log">${al || '<li class="empty">Ingen timer fordelt ennå.</li>'}</ul>
    <p class="note">${c.net ? `Fordelt ${H(c.al)} t av ${H(c.net)} t. Ufordelt ${H(un)} t.` : ""}</p>
    <form class="row" data-form="alloc" novalidate>
      <label class="f">Kategori<select id="qCat">${CATS.map(x => `<option>${x}</option>`).join("")}</select></label>
      <label class="f">Kunde<input id="qKunde" list="kundeList" size="14" placeholder="Kundenavn" autocomplete="off"></label>
      <label class="f">Timer<input id="qH" class="num" size="5" inputmode="decimal" placeholder="0,5" aria-describedby="qErr"></label>
      <label class="f">Sak / epic<input id="qRef" size="12" placeholder="ABC-123" autocomplete="off"></label>
      <label class="f grow">Notat<input id="qN" autocomplete="off"></label>
      <button type="submit" class="btn pri">Legg til</button>
    </form>
    <p class="err" id="qErr" role="alert"></p>
  </section>`;
}

function dayRows(list) {
  const td = today();
  return list.map(s => {
    const d = S.days[s] || {}, c = calc(s), h = holiday(s), we = dow(s) >= 5, miss = s < td && !we && !h && !c.has;
    const io = (d.seg || []).map(x => `${x.i}–${x.o || "…"}`).join(", ");
    const ab = (d.abs || []).map(a => `<span class="pill warn">${ABS[a.t] || esc(a.t)} ${H(a.min)}</span>`).join("");
    const tags = (h ? `<span class="pill ok">${h}</span>` : "") + (d.home ? '<span class="pill">Hjemme</span>' : "") + (c.brk ? `<span class="pill grey">Pause ${H(c.brk)}</span>` : "") + (c.extra ? `<span class="pill grey">Ekstra ${H(c.extra)}</span>` : "") + (miss ? '<span class="pill bad">Mangler</span>' : "") + (d.note ? ` <span class="mut">${esc(d.note.length > 60 ? d.note.slice(0, 57) + "…" : d.note)}</span>` : "");
    const bal = c.has && !(s === td && openSeg(s)) ? `<span class="${c.bal >= 0 ? "pos" : "neg"}">${HS(c.bal)}</span>` : "";
    const lbl = DN[dow(s)] + " " + dm(s);
    return `<tr class="${we || h ? "off" : ""} ${s === td ? "today" : ""}"><th scope="row" class="num nowrap"${s === td ? ' aria-current="date"' : ""}>${DN[dow(s)].slice(0, 3)} ${dm(s)}</th><td class="num">${io}</td><td class="r num">${c.lunch ? c.lunch + " min" : (d.noLunch ? "–" : "")}</td><td class="r num">${c.has ? H(c.net) : ""}</td><td>${ab}</td><td>${tags}</td><td class="r num">${bal}</td><td class="r"><button type="button" class="btn ghost sm" data-act="openDay" data-s="${s}" aria-label="Rediger ${lbl}">Rediger</button></td></tr>`;
  }).join("");
}
const dayHead = `<thead><tr><th scope="col">Dag</th><th scope="col">Inn – ut</th><th scope="col" class="r">Lunsj</th><th scope="col" class="r">Registrert (t)</th><th scope="col">Fravær</th><th scope="col">Merknad</th><th scope="col" class="r">Saldo (t)</th><th scope="col"><span class="sr">Handling</span></th></tr></thead>`;
const jump = () => `<form class="row" data-form="jump"><label class="f">Legg til en annen dag<input type="date" id="jumpDate" value="${today()}"></label><button type="submit" class="btn">Åpne dag</button></form>`;

function vWeek() {
  const a = S.weekStart, list = range(a, addDays(a, 6)), w = agg(list), td = today();
  const openD = list.filter(s => s >= td && norm(s) > 0 && !calc(s).has);
  let tip = ""; if (w.rem > 0 && openD.length) tip = `${H(w.rem / openD.length)} t per gjenstående arbeidsdag.`; else if (w.rem < -TOL) tip = `${H(-w.rem)} t over ukemålet.`;
  const g = Math.max(...list.map(sickGrad));
  return `<div class="nav"><button type="button" class="btn sm" data-act="weekNav" data-n="-7" aria-label="Forrige uke">←</button><h2>Uke ${isoWeek(a)} <span class="mut small">${dm(a)} – ${dm(addDays(a, 6))}</span></h2><button type="button" class="btn sm" data-act="weekNav" data-n="7" aria-label="Neste uke">→</button><button type="button" class="btn sm" data-act="weekNow">Denne uka</button><span class="sp"></span>${jump()}</div>
  <section class="tiles" aria-label="Ukesammendrag">
    ${tile("Registrert", H(w.net) + " t", "")}
    ${tile(g ? `Beregnet ramme (${100 - g} %)` : "Ukemål", H(w.target) + " t", "Normtid minus fravær", bar(w.target ? w.net / w.target * 100 : 0, w.rem < -TOL))}
    ${tile(w.rem >= 0 ? "Gjenstår" : "Over", H(Math.abs(w.rem)) + " t", tip)}
    ${tile("Saldo hittil", `<span class="${w.bal >= 0 ? "pos" : "neg"}">${HS(w.bal)} t</span>`, "Registrerte dager")}
  </section>
  <section class="card scroll" tabindex="0" role="region" aria-label="Dager i uke ${isoWeek(a)}"><table><caption class="sr">Dager i uke ${isoWeek(a)}</caption>${dayHead}<tbody>${dayRows(list)}</tbody></table></section>`;
}
function vMonth() {
  const [y, m] = S.month.split("-").map(Number), first = S.month + "-01", last = iso(new Date(y, m, 0)), list = range(first, last), w = agg(list);
  const abs = Object.entries(w.absT).map(([t, v]) => `${ABS[t] || t} ${H(v)} t`).join(" · ") || "Ingen fravær";
  const name = MN[m - 1][0].toUpperCase() + MN[m - 1].slice(1) + " " + y;
  return `<div class="nav"><button type="button" class="btn sm" data-act="monthNav" data-n="-1" aria-label="Forrige måned">←</button><h2>${name}</h2><button type="button" class="btn sm" data-act="monthNav" data-n="1" aria-label="Neste måned">→</button><button type="button" class="btn sm" data-act="monthNow">Denne måneden</button><span class="sp"></span><button type="button" class="btn" data-act="exportMonth">Eksporter CSV</button></div>
  <section class="tiles" aria-label="Månedssammendrag">
    ${tile("Registrert", H(w.net) + " t", "")}
    ${tile("Normtid", H(w.target) + " t", "Etter fravær og helligdager")}
    ${tile("Saldo i måneden", `<span class="${w.bal >= 0 ? "pos" : "neg"}">${HS(w.bal)} t</span>`, "Registrerte dager")}
    ${tile("Fravær", "", abs)}
  </section>
  <section class="card scroll" tabindex="0" role="region" aria-label="Dager i ${name}"><table><caption class="sr">Dager i ${name}</caption>${dayHead}<tbody>${dayRows(list)}</tbody></table></section>`;
}

function allocRange() {
  const t = today(), mo = t.slice(0, 7);
  if (S.range === "week") return [mondayOf(t), addDays(mondayOf(t), 6)];
  if (S.range === "lastweek") { const m = addDays(mondayOf(t), -7); return [m, addDays(m, 6)]; }
  if (S.range === "lastmonth") { const d = parseD(mo + "-01"); d.setMonth(d.getMonth() - 1); const f = iso(d); return [f, iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))]; }
  if (S.range === "90") return [addDays(t, -89), t];
  const [y, m] = mo.split("-").map(Number); return [mo + "-01", iso(new Date(y, m, 0))];
}
function allocData() {
  const [a, b] = allocRange(); let worked = 0, al = 0, ref = 0; const cat = {}, kun = {};
  for (const s of range(a, b)) { const c = calc(s); worked += c.net; for (const x of (S.days[s] || {}).al || []) { const v = +x.min || 0; al += v; cat[x.c] = (cat[x.c] || 0) + v; const k = x.k || "(uten kunde)"; kun[k] = (kun[k] || 0) + v; if (x.ref) ref += v; } }
  return { a, b, worked, al, ref, cat, kun, un: Math.max(0, worked - al) };
}
const pct = (v, t) => t ? Math.round(v / t * 100) + " %" : "–";
function vAlloc() {
  const d = allocData(), opt = [["week", "Denne uka"], ["lastweek", "Forrige uke"], ["month", "Denne måneden"], ["lastmonth", "Forrige måned"], ["90", "Siste 90 dager"]];
  const catRows = CATS.map(c => `<tr><th scope="row">${c}</th><td class="r num">${H(d.cat[c] || 0)}</td><td class="r num">${pct(d.cat[c] || 0, d.worked)}</td></tr>`).join("") + `<tr><th scope="row">Ufordelt</th><td class="r num">${H(d.un)}</td><td class="r num">${pct(d.un, d.worked)}</td></tr>`;
  const kRows = Object.entries(d.kun).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td class="r num">${H(v)}</td><td class="r num">${pct(v, d.worked)}</td></tr>`).join("") || `<tr><td colspan="3" class="empty">Ingen fordelte timer i perioden.</td></tr>`;
  const intern = INTERN.reduce((x, c) => x + (d.cat[c] || 0), 0);
  const th = `<thead><tr><th scope="col">NAME</th><th scope="col" class="r">Timer</th><th scope="col" class="r">% av arbeidet</th></tr></thead>`;
  return `<div class="nav"><label class="f">Periode<select id="rangeSel" data-sel="range">${opt.map(([k, l]) => `<option value="${k}"${S.range === k ? " selected" : ""}>${l}</option>`).join("")}</select></label><span class="mut">${dm(d.a)} – ${dm(d.b)}</span><span class="sp"></span><button type="button" class="btn" data-act="copyAlloc">Kopier tabell</button><button type="button" class="btn" data-act="exportAlloc">Eksporter CSV</button></div>
  <section class="tiles" aria-label="Fordelingssammendrag">
    ${tile("Registrert", H(d.worked) + " t", "")}
    ${tile("Ufordelt", pct(d.un, d.worked), H(d.un) + " t uten kunde eller kategori")}
    ${tile("Intern tid", pct(intern, d.worked), "Interne møter og administrasjon")}
    ${tile("Koblet til sak/epic", pct(d.ref, d.worked), H(d.ref) + " t med referanse")}
  </section>
  <section class="card scroll"><h2>Per kategori</h2><table><caption class="sr">Timer per kategori</caption>${th.replace("NAME", "Kategori")}<tbody>${catRows}</tbody></table></section>
  <section class="card scroll"><h2>Per kunde</h2><table><caption class="sr">Timer per kunde</caption>${th.replace("NAME", "Kunde")}<tbody>${kRows}</tbody></table></section>`;
}

function vSick() {
  const ps = S.settings.sick || []; if (!S.sickId || !ps.find(p => p.id === S.sickId)) S.sickId = (ps[0] || {}).id || null;
  const p = ps.find(x => x.id === S.sickId);
  const list = ps.map(x => `<tr><td><input type="date" value="${esc(x.from)}" data-sick="${x.id}.from" aria-label="Fra, periode ${dmy(x.from)}"></td><td><input type="date" value="${esc(x.to)}" data-sick="${x.id}.to" aria-label="Til, periode ${dmy(x.from)}"></td><td><input class="num w70" inputmode="numeric" value="${esc(x.grad)}" data-sick="${x.id}.grad" aria-label="Grad i prosent, periode ${dmy(x.from)}"> %</td><td class="r"><button type="button" class="btn sm" data-act="sickSel" data-id="${x.id}"${x.id === S.sickId ? ' aria-pressed="true"' : ' aria-pressed="false"'} aria-label="Vis uke for uke, periode ${dmy(x.from)}">${x.id === S.sickId ? "Vist" : "Vis"}</button> <button type="button" class="btn ghost sm" data-act="sickDel" data-id="${x.id}" aria-label="Slett periode ${dmy(x.from)}">Slett</button></td></tr>`).join("");
  let tbl = "";
  if (p && p.from && p.to && p.from <= p.to) {
    const ws = sickWeeks(p); let tw = 0, tt = 0, ts = 0;
    const rows = ws.map(x => { tw += x.w.net; tt += x.w.target; ts += x.sy; const rem = x.w.rem; return `<tr><th scope="row" class="num">Uke ${isoWeek(x.m)}</th><td class="num">${dm(x.from)} – ${dm(x.to)}</td><td class="r num">${H(x.w.target)}</td><td class="r num">${H(x.w.net)}</td><td class="r num ${rem < -TOL ? "neg" : ""}">${rem >= 0 ? H(rem) + " igjen" : H(-rem) + " over"}</td><td class="r num">${H(x.sy)}</td><td class="r num">${x.full ? Math.round(x.w.net / x.full * 100) + " %" : ""}</td><td><span class="pill ${x.st[0]}">${x.st[1]}</span></td></tr>`; }).join("");
    tbl = `<section class="card scroll"><div class="nav tight"><h2>Uke for uke: ${dmy(p.from)} – ${dmy(p.to)}, beregnet ramme ${100 - p.grad} %</h2><span class="sp"></span><button type="button" class="btn" data-act="sickCopy">Kopier oppsummering</button><button type="button" class="btn" data-act="sickCsv">Eksporter CSV</button></div><table><caption class="sr">Arbeidstid uke for uke i valgt periode</caption><thead><tr><th scope="col">Uke</th><th scope="col">Dager</th><th scope="col" class="r">Beregnet ramme (t)</th><th scope="col" class="r">Registrert (t)</th><th scope="col" class="r">Differanse</th><th scope="col" class="r">Fravær (t)</th><th scope="col" class="r">Arbeidsgrad</th><th scope="col">Status</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th scope="row">Sum</th><td></td><td class="r num">${H(tt)}</td><td class="r num">${H(tw)}</td><td class="r num">${tt - tw >= 0 ? H(tt - tw) + " igjen" : H(tw - tt) + " over"}</td><td class="r num">${H(ts)}</td><td></td><td></td></tr></tfoot></table><p class="note">Beregnet ramme er normtid minus fraværsgrad, uke for uke. Ferie og avspasering reduserer rammen. Beregningen bygger på det du har registrert, og er ikke en vurdering av hva du har lov til å jobbe. «Over beregnet ramme» betyr mer enn ${TOL} min over.</p></section>`;
  } else tbl = `<section class="card"><div class="empty">Legg inn en periode for å følge arbeidstiden uke for uke.</div></section>`;
  return `<section class="card"><h2>Perioder med gradert fravær</h2>
    ${ps.length ? `<div class="scroll"><table><caption class="sr">Perioder med gradert fravær</caption><thead><tr><th scope="col">Fra</th><th scope="col">Til</th><th scope="col">Fraværsgrad</th><th scope="col"><span class="sr">Handlinger</span></th></tr></thead><tbody>${list}</tbody></table></div>` : '<div class="empty">Ingen perioder lagt inn.</div>'}
    <form class="row top-gap" data-form="sick" novalidate><label class="f">Fra<input type="date" id="sFrom" aria-describedby="sErr"></label><label class="f">Til<input type="date" id="sTo" aria-describedby="sErr"></label><label class="f">Fraværsgrad (%)<input id="sGrad" class="num" inputmode="numeric" placeholder="60" size="6" aria-describedby="sErr"></label><button type="submit" class="btn pri">Legg til periode</button></form>
    <p class="err" id="sErr" role="alert"></p>
    <p class="note">I perioden settes normtiden ned med fraværsgraden, og flextid regnes mot den beregnede rammen.</p></section>${tbl}`;
}
function vSettings() {
  const s = S.settings, lb = lsGet(K_BACKUP);
  return `<section class="card"><h2>Innstillinger</h2><div class="row">
    <label class="f">Normal arbeidsdag (timer)<input class="num" data-set="normH" value="${H(s.normMin)}" size="8" inputmode="decimal"></label>
    <label class="f">Standard lunsj (minutter)<input class="num" data-set="lunch" value="${s.lunchMin}" size="8" inputmode="numeric"></label>
    <label class="f">Startsaldo flextid (timer, kan være negativ)<input class="num" data-set="start" value="${H(s.startBal || 0)}" size="8" inputmode="decimal"></label></div>
    <p class="note">Norske helligdager regnes ut automatisk og har normtid 0. Dager uten registrering teller ikke i flextid, men vises som «Mangler».</p></section>
  <section class="card"><h2>Kunder</h2>
    <label class="f">Kundenavn, ett per linje<textarea id="custList" class="tall">${esc((s.customers || []).join("\n"))}</textarea></label>
    <p class="note">Forslag når du fordeler timer.</p></section>
  ${window.Sync ? Sync.card() : ""}
  <section class="card"><h2>Sikkerhetskopi</h2>
    <p class="note first">Dataene lagres i denne nettleseren${window.Sync && lsGet("tf:sync") === "on" ? " og på Google Disk" : ""}. Ta sikkerhetskopi jevnlig. Filen kan også flytte dataene til en annen enhet.</p>
    <div class="row top-gap"><button type="button" class="btn" data-act="backup">Last ned sikkerhetskopi</button>
    <div class="file"><input type="file" id="importFile" accept="application/json,.json"><label for="importFile" class="btn">Importer sikkerhetskopi</label></div></div>
    <p class="note">${lb ? "Siste sikkerhetskopi: " + dmy(lb) + "." : "Du har ikke tatt sikkerhetskopi ennå."}</p></section>
  <section class="card"><h2>Eksport</h2><div class="row"><button type="button" class="btn" data-act="exportAll">Alle dager som CSV</button><button type="button" class="btn" data-act="exportAlloc">Fordeling i valgt periode som CSV</button></div>
    <p class="note">Filene bruker semikolon og komma som desimaltegn, så de åpnes riktig i norsk Excel.</p></section>`;
}

/* ---------- handlinger i dag ---------- */
function logIn() { mutate(today(), d => { d.seg = d.seg || []; if (!d.seg.some(x => !x.o)) d.seg.push({ i: mt(nowMin()), o: null }); }); }
function logOut(choice) {
  const s = today(), d = S.days[s] || {};
  if (!choice && !d.lunch && !d.noLunch && !d.lunchStart) { S.pendingOut = true; render(); const b = $('[data-act="outChoice"]'); if (b) b.focus(); return; }
  S.pendingOut = false;
  mutate(s, x => {
    if (choice === "trekk") x.lunch = S.settings.lunchMin;
    if (choice === "ingen") x.noLunch = true;
    if (x.lunchStart) { x.lunch = (x.lunch || 0) + Math.max(0, nowMin() - tm(x.lunchStart)); x.lunchStart = null; }
    for (const g of x.seg || []) if (!g.o) g.o = mt(Math.max(nowMin(), tm(g.i)));
  });
}
const lunchOn = () => mutate(today(), d => { d.lunchStart = mt(nowMin()); d.noLunch = false; });
const lunchOff = () => mutate(today(), d => { if (!d.lunchStart) return; d.lunch = (d.lunch || 0) + Math.max(0, nowMin() - tm(d.lunchStart)); d.lunchStart = null; });

/* ---------- dialog (native <dialog>: fokusfelle, Esc og fokus tilbake følger med) ---------- */
function openDlg() { const dlg = $("#dlg"); if (!dlg.open) { dlg.showModal(); document.body.classList.add("noscroll"); } }
function closeDlg() { const dlg = $("#dlg"); M = null; E = null; if (dlg.open) dlg.close(); }
$("#dlg").addEventListener("close", () => { document.body.classList.remove("noscroll"); M = null; E = null; $("#dlg").innerHTML = ""; });

function openEditor(s) {
  const d = S.days[s] || {};
  E = { s, keep: d.lunchStart || null, d: { seg: (d.seg || []).map(x => ({ i: x.i, o: x.o || "" })), lunch: String(d.lunch || 0), noLunch: !!d.noLunch, brk: (d.brk || []).map(x => ({ h: H(x.min), w: x.why || "" })), ext: (d.ext || []).map(x => ({ h: H(x.min), w: x.why || "" })), abs: (d.abs || []).map(x => ({ t: x.t, h: H(x.min) })), al: (d.al || []).map(x => ({ c: x.c, k: x.k || "", h: H(x.min), r: x.ref || "", n: x.n || "" })), home: !!d.home, note: d.note || "" }, confirmDel: false, err: "" };
  M = { type: "edit" }; renderModal(); openDlg();
  $("#dlgT").focus();
}
const optSel = (list, cur) => list.map(x => `<option${x === cur ? " selected" : ""}>${esc(x)}</option>`).join("");
function renderModal() {
  const dlg = $("#dlg");
  if (!M) { dlg.innerHTML = ""; return; }
  keepFocus(() => {
    if (M.type === "edit") dlg.innerHTML = editorHtml();
    else if (M.type === "copy") dlg.innerHTML = `<div class="dlg"><header><h2 id="dlgT" tabindex="-1">Kopier teksten</h2><button type="button" class="btn ghost" data-act="dlgClose">Lukk</button></header><div class="dbody"><label class="f">Tekst<textarea id="copyBox" class="tall" readonly>${esc(M.text)}</textarea></label></div></div>`;
    else if (M.type === "import") dlg.innerHTML = `<div class="dlg"><header><h2 id="dlgT" tabindex="-1">Importer sikkerhetskopi</h2><button type="button" class="btn ghost" data-act="dlgClose">Lukk</button></header><div class="dbody"><p>Filen inneholder <b>${M.count}</b> dager${M.exported ? ", eksportert " + esc(M.exported) : ""}. Dager med samme dato blir overskrevet, og innstillingene erstattes. Dager som ikke står i filen beholdes.</p></div><footer><button type="button" class="btn" data-act="dlgClose">Avbryt</button><button type="button" class="btn pri" data-act="importGo">Importer</button></footer></div>`;
  }, "#dlgT");
}
function editorHtml() {
  const d = E.d, rm = (arr, i, what) => `<button type="button" class="btn ghost sm" data-act="edDel" data-arr="${arr}" data-i="${i}" aria-label="Fjern ${what} ${i + 1}">×</button>`;
  const absOpt = t => Object.entries(ABS).map(([k, l]) => `<option value="${k}"${k === t ? " selected" : ""}>${l}</option>`).join("");
  return `<div class="dlg"><header><h2 id="dlgT" tabindex="-1">${dlong(E.s)}</h2><button type="button" class="btn ghost" data-act="edCancel">Lukk</button></header>
  <div class="dbody">
   <div class="sec"><h3>Arbeidstid</h3>${d.seg.map((x, i) => `<div class="er"><label class="f">Inn<input type="time" data-p="seg.${i}.i" value="${esc(x.i)}"></label><label class="f">Ut<input type="time" data-p="seg.${i}.o" value="${esc(x.o)}"></label>${rm("seg", i, "periode")}</div>`).join("")}<button type="button" class="btn sm" data-act="edAdd" data-arr="seg">+ Legg til periode</button></div>
   <div class="sec"><h3>Lunsj</h3><div class="er"><label class="f">Minutter<input class="h num" data-p="lunch" value="${esc(d.lunch)}" inputmode="numeric"></label><label class="chk"><input type="checkbox" data-p="noLunch"${d.noLunch ? " checked" : ""}> Ingen lunsj</label></div></div>
   <div class="sec"><h3>Pause i arbeidstiden (trekkes)</h3><p class="hint">Legetime, fysio og annet du ikke jobbet.</p>${d.brk.map((x, i) => `<div class="er"><label class="f">Timer<input class="h num" data-p="brk.${i}.h" value="${esc(x.h)}" inputmode="decimal"></label><label class="f grow">Hva<input class="w" list="whyList" data-p="brk.${i}.w" value="${esc(x.w)}" autocomplete="off"></label>${rm("brk", i, "pause")}</div>`).join("")}<button type="button" class="btn sm" data-act="edAdd" data-arr="brk">+ Legg til pause</button></div>
   <div class="sec"><h3>Ekstra arbeid (legges til)</h3><p class="hint">Kveldsarbeid eller helg uten faste klokkeslett.</p>${d.ext.map((x, i) => `<div class="er"><label class="f">Timer<input class="h num" data-p="ext.${i}.h" value="${esc(x.h)}" inputmode="decimal"></label><label class="f grow">Hva<input class="w" data-p="ext.${i}.w" value="${esc(x.w)}" autocomplete="off"></label>${rm("ext", i, "ekstra arbeid")}</div>`).join("")}<button type="button" class="btn sm" data-act="edAdd" data-arr="ext">+ Legg til ekstra</button></div>
   <div class="sec"><h3>Fravær</h3><p class="hint">Heldag: ${H(norm(E.s) || S.settings.normMin)} t. Delvis fravær: skriv færre timer.</p>${d.abs.map((x, i) => `<div class="er"><label class="f">Type<select data-p="abs.${i}.t">${absOpt(x.t)}</select></label><label class="f">Timer<input class="h num" data-p="abs.${i}.h" value="${esc(x.h)}" inputmode="decimal"></label>${rm("abs", i, "fravær")}</div>`).join("")}<button type="button" class="btn sm" data-act="edAdd" data-arr="abs">+ Legg til fravær</button></div>
   <div class="sec"><h3>Fordeling på kunde og kategori</h3>${d.al.map((x, i) => `<div class="er"><label class="f">Kategori<select data-p="al.${i}.c">${optSel(CATS, x.c)}</select></label><label class="f">Kunde<input class="w" list="kundeList" data-p="al.${i}.k" value="${esc(x.k)}" autocomplete="off"></label><label class="f">Timer<input class="h num" data-p="al.${i}.h" value="${esc(x.h)}" inputmode="decimal"></label><label class="f">Sak / epic<input class="w" data-p="al.${i}.r" value="${esc(x.r)}" autocomplete="off"></label><label class="f grow">Notat<input class="w" data-p="al.${i}.n" value="${esc(x.n)}" autocomplete="off"></label>${rm("al", i, "linje")}</div>`).join("")}<button type="button" class="btn sm" data-act="edAdd" data-arr="al">+ Legg til linje</button></div>
   <div class="sec"><label class="chk"><input type="checkbox" data-p="home"${d.home ? " checked" : ""}> Hjemmekontor</label><label class="f top-gap">Notat<textarea data-p="note">${esc(d.note)}</textarea></label></div>
  </div>
  <p class="err pad" id="edErr" role="alert">${esc(E.err)}</p>
  <footer><button type="button" class="btn ${E.confirmDel ? "dark" : ""}" data-act="edDelete">${E.confirmDel ? "Sikker? Slett hele dagen" : "Slett dag"}</button><span class="row"><button type="button" class="btn" data-act="edCancel">Avbryt</button><button type="button" class="btn pri" data-act="edSave">Lagre</button></span></footer></div>`;
}
function setPath(o, path, v) { const k = path.split("."); let t = o; for (let i = 0; i < k.length - 1; i++) t = t[k[i]]; t[k[k.length - 1]] = v; }
function saveEditor() {
  const d = E.d, s = E.s, out = { date: s };
  for (const x of d.seg) if (x.i && x.o && tm(x.o) < tm(x.i)) { E.err = "Ut-tid er før inn-tid. Rett opp tidene og lagre på nytt."; renderModal(); return; }
  const seg = d.seg.filter(x => x.i).map(x => ({ i: x.i, o: x.o || null })); if (seg.length) out.seg = seg;
  const l = Math.max(0, Math.round(parseFloat(String(d.lunch).replace(",", ".")) || 0)); if (l) out.lunch = l;
  if (d.noLunch) out.noLunch = true; if (E.keep) out.lunchStart = E.keep;
  const brk = d.brk.map(x => ({ min: parseDur(x.h), why: x.w.trim() })).filter(x => x.min); if (brk.length) out.brk = brk;
  const ext = d.ext.map(x => ({ min: parseDur(x.h), why: x.w.trim() })).filter(x => x.min); if (ext.length) out.ext = ext;
  const abs = d.abs.map(x => ({ t: x.t, min: parseDur(x.h) })).filter(x => x.min); if (abs.length) out.abs = abs;
  const al = d.al.map(x => ({ c: x.c, k: x.k.trim(), min: parseDur(x.h), ref: x.r.trim(), n: x.n.trim() })).filter(x => x.min); if (al.length) out.al = al;
  if (d.home) out.home = true; if (d.note.trim()) out.note = d.note.trim();
  if (dayEmpty(out)) delete S.days[s]; else S.days[s] = out;
  persistDay(s); closeDlg(); render();
}
const NEW = { seg: () => ({ i: "", o: "" }), brk: () => ({ h: "", w: "" }), ext: () => ({ h: "", w: "" }), abs: () => ({ t: "ferie", h: H(norm(E.s) || S.settings.normMin) }), al: () => ({ c: CATS[0], k: "", h: "", r: "", n: "" }) };

/* ---------- eksport, sikkerhetskopi ---------- */
const dec = m => String(Math.round(m / 60 * 100) / 100).replace(".", ",");
const tx = v => { v = String(v == null ? "" : v); return /^[=+\-@]/.test(v) ? "'" + v : v; };
function csv(rows) { return "﻿" + rows.map(r => r.map(v => { v = String(v == null ? "" : v); return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(";")).join("\r\n"); }
function dayCsv(keys) {
  const rows = [["Dato", "Ukedag", "Uke", "Inn", "Ut", "Lunsj (min)", "Pause (t)", "Ekstra (t)", "Arbeidet (t)", "Fravær", "Fravær (t)", "Norm (t)", "Saldo (t)", "Hjemmekontor", "Notat"]];
  for (const s of keys.sort()) { const d = S.days[s], c = calc(s), sg = d.seg || []; rows.push([dmy(s), DN[dow(s)], isoWeek(s), sg.length ? sg[0].i : "", sg.length && sg[sg.length - 1].o || "", c.lunch, dec(c.brk), dec(c.extra), dec(c.net), (d.abs || []).map(a => ABS[a.t] || a.t).join(" + "), dec(sum(d.abs)), dec(c.norm), dec(c.bal), d.home ? "Ja" : "", tx(d.note)]); }
  return csv(rows);
}
function saveFile(name, data, mime) {
  try {
    const url = URL.createObjectURL(new Blob([data], { type: mime || "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000); toast("Filen er lastet ned"); return true;
  } catch (e) { toast("Kunne ikke lage filen"); return false; }
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast("Kopiert"); return; } catch (e) { /* faller tilbake til dialog */ }
  M = { type: "copy", text: t }; renderModal(); openDlg(); const b = $("#copyBox"); if (b) { b.focus(); b.select(); }
}
function allocCsv() {
  const [a, b] = allocRange(), rows = [["Dato", "Kategori", "Kunde", "Timer", "Sak / epic", "Notat"]];
  for (const s of range(a, b)) for (const x of (S.days[s] || {}).al || []) rows.push([dmy(s), x.c, tx(x.k), dec(x.min), tx(x.ref), tx(x.n)]);
  return csv(rows);
}
function sickText(p) {
  const ws = sickWeeks(p), L = [`Gradert fravær ${dmy(p.from)} – ${dmy(p.to)} (${p.grad} % fravær, beregnet ramme ${100 - p.grad} %)`];
  for (const x of ws) L.push(`Uke ${isoWeek(x.m)} (${dm(x.from)} – ${dm(x.to)}): registrert ${H(x.w.net)} t, beregnet ramme ${H(x.w.target)} t. ${x.st[1]}.`);
  return L.join("\n");
}
function backup() {
  const data = { app: "timeforing", version: 1, exported: today(), settings: S.settings, days: S.days };
  if (saveFile("arbeidsro-sikkerhetskopi-" + today() + ".json", JSON.stringify(data, null, 1), "application/json")) { lsSet(K_BACKUP, today()); render(); }
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function readBackup(text) {
  let j; try { j = JSON.parse(text); } catch (e) { return null; }
  if (!j || j.app !== "timeforing" || typeof j.days !== "object" || !j.days) return null;
  const days = {}; for (const k in j.days) if (DATE_RE.test(k) && j.days[k] && typeof j.days[k] === "object") days[k] = j.days[k];
  const st = j.settings && typeof j.settings === "object" ? j.settings : {};
  const settings = { ...DEF, customers: Array.isArray(st.customers) ? st.customers.filter(k => typeof k === "string").slice(0, 200).map(k => k.slice(0, 100)) : [], gtd: TFCore.cleanGtd(st.gtd), role: typeof st.role === "string" ? st.role.slice(0, 4000) : "", normMin: +st.normMin > 0 ? +st.normMin : DEF.normMin, lunchMin: +st.lunchMin >= 0 ? +st.lunchMin : DEF.lunchMin, startBal: +st.startBal || 0, sick: Array.isArray(st.sick) ? st.sick.filter(p => p && DATE_RE.test(p.from) && DATE_RE.test(p.to)).map(p => ({ id: String(p.id || "p" + Math.random().toString(36).slice(2, 8)), from: p.from, to: p.to, grad: Math.max(0, Math.min(100, +p.grad || 0)) })) : [] };
  return { days, settings, exported: DATE_RE.test(j.exported || "") ? dmy(j.exported) : "" };
}
let pendingImport = null;
let tt = null; function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 3200); }
function showErr(id, msg, focusSel) { const e = $(id); if (e) e.textContent = msg; const f = focusSel && $(focusSel); if (f) { f.setAttribute("aria-invalid", "true"); f.focus(); } }

/* ---------- hendelser ---------- */
const ACT = {
  tab: el => { S.tab = el.dataset.k; S.pendingOut = false; render(); },
  login: () => logIn(), logout: () => logOut(), outChoice: el => logOut(el.dataset.c), outCancel: () => { S.pendingOut = false; render(); },
  lunchOn, lunchOff,
  openDay: el => openEditor(el.dataset.s),
  weekNav: el => { S.weekStart = addDays(S.weekStart, +el.dataset.n); render(); }, weekNow: () => { S.weekStart = mondayOf(today()); render(); },
  monthNav: el => { const d = parseD(S.month + "-01"); d.setMonth(d.getMonth() + +el.dataset.n); S.month = iso(d).slice(0, 7); render(); }, monthNow: () => { S.month = today().slice(0, 7); render(); },
  allocDel: el => mutate(el.dataset.s, d => { d.al.splice(+el.dataset.i, 1); if (!d.al.length) delete d.al; }),
  edAdd: el => { E.d[el.dataset.arr].push(NEW[el.dataset.arr]()); renderModal(); },
  edDel: el => { E.d[el.dataset.arr].splice(+el.dataset.i, 1); renderModal(); },
  edSave: () => saveEditor(), edCancel: () => closeDlg(), dlgClose: () => closeDlg(),
  edDelete: () => { if (!E.confirmDel) { E.confirmDel = true; renderModal(); return; } const s = E.s; delete S.days[s]; persistDay(s); closeDlg(); render(); },
  exportMonth: () => { const f = S.month; saveFile("timer-" + f + ".csv", dayCsv(Object.keys(S.days).filter(s => s.startsWith(f) && calcHas(s)))); },
  exportAll: () => saveFile("timer-alle.csv", dayCsv(Object.keys(S.days).filter(calcHas))),
  exportAlloc: () => saveFile("fordeling-" + allocRange()[0] + ".csv", allocCsv()),
  backup,
  importGo: () => { if (!pendingImport) return; for (const k in pendingImport.days) { S.days[k] = pendingImport.days[k]; persistDay(k); } S.settings = pendingImport.settings; persistSettings(); const n = Object.keys(pendingImport.days).length; pendingImport = null; closeDlg(); render(); toast(n + " dager importert"); },
  copyAlloc: () => { const d = allocData(), L = ["Kategori\tTimer\t% av arbeidet"]; for (const c of CATS) L.push(`${c}\t${H(d.cat[c] || 0)}\t${pct(d.cat[c] || 0, d.worked)}`); L.push(`Ufordelt\t${H(d.un)}\t${pct(d.un, d.worked)}`); L.push(""); L.push("Kunde\tTimer\t% av arbeidet"); for (const [k, v] of Object.entries(d.kun).sort((x, y) => y[1] - x[1])) L.push(`${k}\t${H(v)}\t${pct(v, d.worked)}`); copyText(L.join("\n")); },
  gCopy: el => copyText(gDrafts(TFCore.advise(GB))[+el.dataset.i][2]),
  gPrompt: () => copyText(gPrompt()),
  gtdDel: el => { const id = el.dataset.id; if (gtdConfirm !== id) { gtdConfirm = id; render(); return; } gtdConfirm = null; gtdSave({ items: gtd().items.filter(x => x.id !== id) }, true); $("#gtdText").focus(); },
  gtdReview: () => { gtdSave({ reviewed: today() }, true); toast("Ukesgjennomgang registrert"); },
  gFollow: () => { gtdNew("Følg opp: " + G_TYPES.find(t => t[0] === GB.type)[1], "waiting", GB.who.trim()); toast("Lagt i «Venter på» under GTD"); },
  sickDel: el => setSettings({ sick: S.settings.sick.filter(p => p.id !== el.dataset.id) }),
  sickSel: el => { S.sickId = el.dataset.id; render(); },
  sickCopy: () => { const p = S.settings.sick.find(x => x.id === S.sickId); if (p) copyText(sickText(p)); },
  sickCsv: () => { const p = S.settings.sick.find(x => x.id === S.sickId); if (!p) return; const r = [["Uke", "Fra", "Til", "Beregnet ramme (t)", "Registrert (t)", "Differanse (t)", "Fravær (t)", "Status"]]; for (const x of sickWeeks(p)) r.push([isoWeek(x.m), dmy(x.from), dmy(x.to), dec(x.w.target), dec(x.w.net), dec(x.w.target - x.w.net), dec(x.sy), x.st[1]]); saveFile("gradert-fravaer-" + p.from + ".csv", csv(r)); }
};
const calcHas = s => { const d = S.days[s]; return d && (calc(s).has || d.note || d.home); };
const FORMS = {
  gtd: () => { const t = $("#gtdText").value.trim(); if (!t) { showErr("#gtdErr", "Skriv hva oppgaven gjelder.", "#gtdText"); return; } gtdNew(t.slice(0, 300), "inbox"); $("#gtdText").value = ""; $("#gtdText").focus(); },
  boundary: () => { GB.done = true; render(); const h = $("#gRes"); if (h) h.focus(); },
  alloc: () => {
    const m = parseDur($("#qH").value);
    if (!m) { showErr("#qErr", "Skriv inn timer, for eksempel 0,5.", "#qH"); return; }
    const x = { c: $("#qCat").value, k: $("#qKunde").value.trim(), min: m, ref: $("#qRef").value.trim(), n: $("#qN").value.trim() };
    mutate(today(), d => { d.al = d.al || []; d.al.push(x); }); $("#qKunde").focus();
  },
  jump: () => { const v = $("#jumpDate").value; if (v) openEditor(v); },
  sick: () => {
    const f = $("#sFrom").value, t = $("#sTo").value, g = parseInt($("#sGrad").value, 10);
    if (!f || !t) { showErr("#sErr", "Fyll inn både fra- og til-dato.", f ? "#sTo" : "#sFrom"); return; }
    if (f > t) { showErr("#sErr", "Til-datoen kan ikke være før fra-datoen.", "#sTo"); return; }
    if (!(g > 0 && g <= 100)) { showErr("#sErr", "Fraværsgraden må være mellom 1 og 100.", "#sGrad"); return; }
    const id = "p" + Date.now().toString(36); S.sickId = id; setSettings({ sick: [...(S.settings.sick || []), { id, from: f, to: t, grad: g }] });
  }
};
document.addEventListener("click", e => { const el = e.target.closest("[data-act]"); if (!el || el.disabled) return; const f = ACT[el.dataset.act]; if (f) f(el, e); });
document.addEventListener("submit", e => { const f = e.target.dataset.form; if (f && FORMS[f]) { e.preventDefault(); FORMS[f](); } });
document.addEventListener("input", e => { const el = e.target; if (E && el.dataset.p && el.closest("#dlg")) setPath(E.d, el.dataset.p, el.type === "checkbox" ? el.checked : el.value); if (el.getAttribute("aria-invalid")) el.removeAttribute("aria-invalid"); });
document.addEventListener("input", e => { const el = e.target; if (el.dataset.g) GB[el.dataset.g] = el.type === "checkbox" ? el.checked : el.value; if (el.id === "gRole") { S.settings.role = el.value.slice(0, 4000); persistSettings(); } });
document.addEventListener("input", e => { if (e.target.id === "custList") { S.settings.customers = e.target.value.split("\n").slice(0, 200); persistSettings(); $("#kundeList").innerHTML = kunder().map(k => `<option value="${esc(k)}">`).join(""); } });
document.addEventListener("change", e => {
  const el = e.target;
  if (E && el.dataset.p && el.closest("#dlg")) { setPath(E.d, el.dataset.p, el.type === "checkbox" ? el.checked : el.value); return; }
  if (el.id === "importFile") {
    const file = el.files && el.files[0]; if (!file) return;
    file.text().then(t => { const r = readBackup(t); el.value = ""; if (!r) { toast("Filen er ikke en sikkerhetskopi fra Arbeidsro"); return; } pendingImport = r; M = { type: "import", count: Object.keys(r.days).length, exported: r.exported }; renderModal(); openDlg(); $("#dlgT").focus(); });
    return;
  }
  if (el.dataset.gtd) { const [id, f] = el.dataset.gtd.split("."); gtdSave({ items: gtd().items.map(x => x.id === id ? { ...x, [f]: el.value } : x) }, f === "list"); return; }
  if (el.dataset.sel === "range") { S.range = el.value; render(); return; }
  if (el.dataset.set) {
    const k = el.dataset.set, v = el.value;
    if (k === "normH") { const m = parseDur(v); if (m > 0) setSettings({ normMin: m }); else render(); }
    if (k === "lunch") { const n = parseInt(v, 10); if (n >= 0) setSettings({ lunchMin: n }); else render(); }
    if (k === "start") { const neg = /^\s*[-−]/.test(v); const m = parseDur(v.replace(/^\s*[-−]/, "")); setSettings({ startBal: neg ? -m : m }); }
    return;
  }
  if (el.dataset.sick) { const [id, f] = el.dataset.sick.split("."); setSettings({ sick: S.settings.sick.map(p => p.id === id ? { ...p, [f]: f === "grad" ? Math.max(0, Math.min(100, parseInt(el.value, 10) || 0)) : el.value } : p) }); }
});

loadAll();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
render();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

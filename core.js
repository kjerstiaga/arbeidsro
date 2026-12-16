/* Arbeidsro – regnekjernen. Ren logikk uten tilgang til DOM eller lagring, så den kan testes (tests.html).
   makeCore(S, clock) får tilstanden S og en klokke {today(), nowMin()}, så testene kan sette tiden selv. */
(function (root) {
"use strict";
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parseD = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return iso(d); };
const dow = s => (parseD(s).getDay() + 6) % 7;            // 0 = mandag
const mondayOf = s => addDays(s, -dow(s));
const tm = s => { const [h, m] = String(s).split(":").map(Number); return h * 60 + m; };
const mt = m => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
const sum = (a, k = "min") => (a || []).reduce((x, y) => x + (+y[k] || 0), 0);
function range(a, b) { const o = []; for (let s = a; s <= b; s = addDays(s, 1)) o.push(s); return o; }

function isoWeek(s) {
  const d = parseD(s), t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 864e5 + 1) / 7);
}

/* "1,5" → 90, "1:30" → 90, "0.25" → 15 */
function parseDur(v) {
  v = String(v == null ? "" : v).trim(); if (!v) return 0;
  const m = v.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1] * 60 + +m[2];
  const n = parseFloat(v.replace(",", ".")); return isFinite(n) ? Math.round(n * 60) : 0;
}

function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(new Date(y, mo - 1, da));
}
const holCache = {};
function holidays(y) {
  if (holCache[y]) return holCache[y];
  const e = easter(y), m = {};
  m[y + "-01-01"] = "Nyttårsdag"; m[addDays(e, -3)] = "Skjærtorsdag"; m[addDays(e, -2)] = "Langfredag";
  m[e] = "1. påskedag"; m[addDays(e, 1)] = "2. påskedag"; m[y + "-05-01"] = "Arbeidernes dag";
  m[y + "-05-17"] = "Grunnlovsdagen"; m[addDays(e, 39)] = "Kristi himmelfartsdag";
  m[addDays(e, 49)] = "1. pinsedag"; m[addDays(e, 50)] = "2. pinsedag";
  m[y + "-12-25"] = "1. juledag"; m[y + "-12-26"] = "2. juledag";
  return holCache[y] = m;
}
const holiday = s => holidays(+s.slice(0, 4))[s] || null;

const TOL = 5; // minutters toleranse mot grensen ved gradert fravær

function makeCore(S, clock) {
  const sickGrad = s => { for (const p of S.settings.sick || []) if (p.from && p.to && p.from <= s && s <= p.to) return +p.grad || 0; return 0; };
  const norm = s => (dow(s) >= 5 || holiday(s)) ? 0 : Math.round(S.settings.normMin * (1 - sickGrad(s) / 100));
  const openSeg = s => ((S.days[s] || {}).seg || []).some(x => !x.o);

  function calc(s) {
    const d = S.days[s] || {}, isT = s === clock.today();
    let seg = 0;
    for (const x of d.seg || []) {
      if (x.o) seg += Math.max(0, tm(x.o) - tm(x.i));
      else if (isT) seg += Math.max(0, clock.nowMin() - tm(x.i));
    }
    let lunch = d.lunch || 0;
    if (d.lunchStart && isT) lunch += Math.max(0, clock.nowMin() - tm(d.lunchStart));
    const brk = sum(d.brk), extra = sum(d.ext), net = Math.max(0, seg - lunch - brk + extra);
    const nm = norm(s), credit = Math.min(nm, (d.abs || []).filter(a => a.t !== "avspas").reduce((a, b) => a + (+b.min || 0), 0));
    const has = !!((d.seg && d.seg.length) || (d.abs && d.abs.length) || extra > 0);
    return { seg, lunch, brk, extra, net, credit, norm: nm, bal: net + credit - nm, has, al: sum(d.al) };
  }

  const dayEmpty = d => !((d.seg && d.seg.length) || d.lunch || d.lunchStart || d.noLunch || (d.brk && d.brk.length) ||
    (d.ext && d.ext.length) || (d.abs && d.abs.length) || (d.al && d.al.length) || d.home || d.note);

  function agg(list) {
    let net = 0, credit = 0, nrm = 0, bal = 0; const absT = {};
    for (const s of list) {
      const c = calc(s); net += c.net; credit += c.credit; nrm += c.norm;
      if (c.has && s <= clock.today()) bal += c.bal;
      for (const a of (S.days[s] || {}).abs || []) absT[a.t] = (absT[a.t] || 0) + (+a.min || 0);
    }
    const target = Math.max(0, nrm - credit);
    return { net, credit, norm: nrm, target, rem: target - net, bal, absT };
  }

  function flexTotal() {
    let t = +S.settings.startBal || 0; const td = clock.today();
    for (const s in S.days) {
      if (s > td) continue;
      if (s === td && openSeg(s)) continue;
      const c = calc(s); if (c.has) t += c.bal;
    }
    return t;
  }

  function sickWeeks(p) {
    const out = [], td = clock.today();
    for (let m = mondayOf(p.from); m <= p.to; m = addDays(m, 7)) {
      const list = range(m, addDays(m, 6)).filter(s => s >= p.from && s <= p.to), w = agg(list);
      const sy = list.reduce((x, s) => x + (dow(s) < 5 && !holiday(s) ? Math.round(S.settings.normMin * (+p.grad || 0) / 100) : 0), 0);
      const cur = list.includes(td), past = list[list.length - 1] < td, any = list.some(s => calc(s).has);
      const st = past && !any ? ["warn", "Mangler timeregistrering"]
        : past || (!cur && list[0] < td) ? (w.net > w.target + TOL ? ["bad", "Over beregnet ramme"] : ["ok", "Innenfor"])
        : cur ? (w.net > w.target + TOL ? ["bad", "Over beregnet ramme"] : ["", "Pågår"]) : ["grey", "Kommer"];
      out.push({ m, from: list[0], to: list[list.length - 1], w, sy, st, full: S.settings.normMin * list.filter(s => dow(s) < 5 && !holiday(s)).length });
    }
    return out;
  }

  return { sickGrad, norm, openSeg, calc, dayEmpty, agg, flexTotal, sickWeeks };
}

/* ---------- fletting mellom enheter ----------
   Hver side: { days, settings, st: { d: {dato: tid}, s: {innstilling: tid} } }.
   En dag eller innstilling med nyere tidsstempel vinner. En slettet dag har stempel, men ingen data.
   Ved likt stempel vinner det som ligger på Disk, men en dag som bare finnes på én side beholdes. */
const cleanStamps = m => { const o = {}; if (m && typeof m === "object") for (const k in m) if (+m[k] > 0) o[k] = +m[k]; return o; };
function mergeData(L, R) {
  const out = { days: {}, settings: {}, st: { d: {}, s: {} } };
  let toLocal = false, toRemote = false;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pick = (lHas, rHas, lt, rt) => (rt > lt || (rt === lt && rHas)) ? "r" : "l";   // likt stempel: Disk vinner, så enhetene blir like
  const side = (lo, ro, lst, rst, put, stamp) => {
    const keys = new Set([...Object.keys(lo), ...Object.keys(lst), ...Object.keys(ro), ...Object.keys(rst)]);
    for (const k of keys) {
      const lHas = k in lo, rHas = k in ro, lt = lst[k] || 0, rt = rst[k] || 0;
      const w = pick(lHas, rHas, lt, rt);
      const has = w === "r" ? rHas : lHas, v = w === "r" ? ro[k] : lo[k], t = Math.max(lt, rt);
      if (has) put[k] = v; if (t) stamp[k] = t;
      if (lHas !== has || (has && !same(lo[k], v)) || (lst[k] || 0) !== t) toLocal = true;
      if (rHas !== has || (has && !same(ro[k], v)) || (rst[k] || 0) !== t) toRemote = true;
    }
  };
  side(L.days || {}, R.days || {}, cleanStamps(L.st && L.st.d), cleanStamps(R.st && R.st.d), out.days, out.st.d);
  side(L.settings || {}, R.settings || {}, cleanStamps(L.st && L.st.s), cleanStamps(R.st && R.st.s), out.settings, out.st.s);
  out.toLocal = toLocal; out.toRemote = toRemote;
  return out;
}

/* Fanen «Grenser»: hvem eier kundeoppfølgingen, og hvem utfører arbeidet?
   type: commercial|followup|coordination|support|delivery|decision|sensitive. doer: self|other|unclear|leader */
function advise({ type, risk, take, time, who }) {
  const known = !!String(who || "").trim(), notes = [];
  const r = (kind, title, why, doer) => ({ kind, title, why, doer, notes });
  let a;
  if (type === "sensitive") a = r("sensitive", "Avklar før du svarer", "Ikke ta på deg nytt ansvar før omfang og ansvar er avklart. Skill mellom det du vet og det du antar.", "unclear");
  else if (type === "decision") a = r("decision", "Avklar med leder", "Beslutningen ligger utenfor det du kan bestemme alene.", "leader");
  else if (type === "commercial") a = r("own", "Dette ligger innenfor rollen din", "Kommersiell oppfølging er ditt ansvar.", "self");
  else if (type === "followup") a = known
    ? r("followup", risk ? "Følg opp kunden tett" : "Følg opp kunden", "Du eier kundeoppfølgingen. Selve arbeidet ligger hos andre.", "other")
    : r("clarify", "Følg opp kunden og avklar ansvar", "Du eier kundeoppfølgingen, men det er ikke avklart hvem som gjør selve arbeidet.", "unclear");
  else if (!known) a = r("clarify", "Avklar hvem som eier saken", "Det er ikke avklart hvem som skal gjøre arbeidet. Avklar det før du lover noe.", "unclear");
  else if (type === "coordination") a = r("coord", "Prioriter og koordiner", "Du kan prioritere og følge opp uten å løse saken selv.", "other");
  else a = r("forward", "Send videre til riktig team", type === "delivery" ? "Leveransen ligger hos andre." : "Teknisk support ligger hos andre.", "other");
  if (risk && !["own", "followup", "sensitive"].includes(a.kind)) notes.push("Kritisk for kunden: hold kontakten mens andre jobber med saken.");
  if (time && a.kind !== "own") notes.push("Vurder om dette skal prioriteres foran salgsarbeidet.");
  if (take && a.doer !== "self") notes.push("Du kan følge opp kunden uten å overta oppgaven.");
  return a;
}

/* GTD: slipp bare gjennom gyldige oppgaver fra en sikkerhetskopi */
function cleanGtd(g) {
  const lists = ["inbox", "next", "waiting", "project", "someday", "done"], date = v => /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
  const items = (g && Array.isArray(g.items) ? g.items : []).filter(x => x && typeof x.t === "string" && x.t.trim()).map((x, i) => ({ id: /^[a-z0-9]+$/.test(x.id) ? x.id : "g" + i, t: x.t.slice(0, 300), list: lists.includes(x.list) ? x.list : "inbox", note: typeof x.note === "string" ? x.note.slice(0, 300) : "", due: date(x.due) }));
  return { items, reviewed: date(g && g.reviewed) };
}

root.TFCore = { pad, iso, parseD, addDays, dow, mondayOf, isoWeek, tm, mt, sum, range, parseDur, easter, holidays, holiday, TOL, makeCore, advise, cleanGtd, mergeData, cleanStamps };
})(typeof window !== "undefined" ? window : globalThis);

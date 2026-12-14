/* Timeføring – fanen «GTD»: fang opp, avklar, organiser, gjennomgå, gjør. Lagres i innstillingene (og dermed i sikkerhetskopien). */
"use strict";
const GTD_LISTS = [["inbox", "Innboks", "Tom innboks. Alt er avklart."], ["next", "Neste handlinger", "Ingen neste handlinger."], ["waiting", "Venter på", "Du venter ikke på noen."], ["project", "Prosjekter", "Ingen prosjekter. Et prosjekt er alt som krever mer enn ett steg."], ["someday", "Kanskje en gang", "Ingenting på vent."], ["done", "Ferdig", "Ingenting ferdig ennå."]];
const GTD_REVIEW = ["Tøm innboksen", "Gå gjennom kalenderen, forrige og neste uke", "Har hvert prosjekt en neste handling?", "Purr på det du venter på", "Se over «Kanskje en gang»"];
let gtdConfirm = null;
const gtd = () => S.settings.gtd || { items: [], reviewed: "" };
const gtdSave = (p, redraw) => { S.settings.gtd = { ...gtd(), ...p }; persistSettings(); if (redraw) render(); };
function gtdNew(title, list, note) { gtdSave({ items: [...gtd().items, { id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: title, list, note: note || "", due: "" }] }, true); }

function gtdItem(x) {
  const name = esc(x.t), late = x.due && x.due < today() && x.list !== "done";
  return `<li class="gtd"><div class="gtd-t"><b>${name}</b>${late ? ' <span class="pill bad">Forfalt</span>' : ""}</div>
    <div class="row"><label class="f">Liste<select data-gtd="${x.id}.list" aria-label="Liste for ${name}">${GTD_LISTS.map(([k, l]) => `<option value="${k}"${k === x.list ? " selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="f grow">${x.list === "waiting" ? "Venter på hvem" : "Neste steg / notat"}<input data-gtd="${x.id}.note" value="${esc(x.note)}" aria-label="Notat for ${name}" autocomplete="off"></label>
    <label class="f">Frist<input type="date" data-gtd="${x.id}.due" value="${esc(x.due)}" aria-label="Frist for ${name}"></label>
    <button type="button" class="btn ghost sm" data-act="gtdDel" data-id="${x.id}" aria-label="${gtdConfirm === x.id ? "Bekreft sletting av" : "Slett"} ${name}">${gtdConfirm === x.id ? "Sikker?" : "Slett"}</button></div></li>`;
}

function vGtd() {
  const g = gtd();
  const sections = GTD_LISTS.map(([k, label, empty]) => {
    const items = g.items.filter(x => x.list === k).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
    const body = items.length ? `<ul class="log">${items.map(gtdItem).join("")}</ul>` : `<div class="empty">${empty}</div>`;
    if (k === "done") return `<details class="card"${items.some(x => x.id === gtdConfirm) ? " open" : ""}><summary>${label} (${items.length})</summary>${body}</details>`;
    return `<section class="card"><h2>${label} (${items.length})</h2>${k === "inbox" && items.length ? '<p class="note first">Kan det gjøres på under to minutter? Gjør det nå. Hvis ikke: velg en liste.</p>' : ""}${body}</section>`;
  }).join("");
  return `<section class="card"><h2>Fang opp</h2><form class="row" data-form="gtd" novalidate><label class="f grow">Hva har du i hodet?<input id="gtdText" autocomplete="off" aria-describedby="gtdErr"></label><button type="submit" class="btn pri">Legg i innboksen</button></form><p class="err" id="gtdErr" role="alert"></p></section>
  ${sections}
  <section class="card"><h2>Ukentlig gjennomgang</h2><ul>${GTD_REVIEW.map(t => `<li>${t}</li>`).join("")}</ul>
    <p class="note">${g.reviewed ? "Sist gjort " + dmy(g.reviewed) + "." : "Ikke gjort ennå."}</p>
    <button type="button" class="btn" data-act="gtdReview">Jeg har gjort gjennomgangen</button></section>`;
}

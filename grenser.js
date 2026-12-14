/* Timeføring – fanen «Grenser»: vurder en forespørsel og få svarutkast. Regelen ligger i core.js (advise).
   Rolleteksten skriver brukeren selv; den lagres bare på enheten, aldri i koden. */
"use strict";
const GB = { type: "core", csm: "unknown", risk: false, time: false, reflex: false, who: "", when: "", leader: "", done: false };
const G_TYPES = [["core", "Salg, retention, kontoutvikling eller forecast"], ["priority", "Prioritering eller eskalering"], ["support", "Supportfeil eller feilsøking"], ["other", "Opplæring, leveranse eller annet"]];
const G_CSM = [["unknown", "Vet ikke"], ["no", "Nei"], ["yes", "Ja"]];
const G_RULES = `NÅR JEG LIMER INN EN FORESPØRSEL:
1. Si om den er min kjerne, midlertidig min eller noen andres. Har kontoen egen CSM? Spør hvis du ikke vet.
2. Spør: Tar dette tid fra salg eller retention? Er det fare for avtalen? Svarer jeg ja av refleks?
3. Anbefal: gjør selv, ta imot og send videre, eller si nei. Vet du ikke hvem som eier saken, si det, ikke gjett.
4. Gi tre korte svarutkast: direkte, videresending og avgrensing med tidspunkt.

REGLER FOR SVAR:
- Si hva som skjer videre, hvem som tar det, og når kunden kan vente svar. Lov aldri en frist jeg ikke har oppgitt.
- Informer alltid kunden når noe sendes videre, og hvilken leder de kan ta det opp med.
- Ingen lange unnskyldninger og ingen «kanskje senere» jeg ikke mener.
- Ved kritisk feil eller fare for tap av avtalen tar jeg eierskap til eskaleringen.`;
const gRole = () => (S.settings.role || "").trim();
const gPrompt = () => `Du hjelper meg å vurdere forespørsler og svare tydelig og vennlig. Svar på norsk, eller på engelsk hvis forespørselen er på engelsk.\n\nMIN ROLLE OG MINE KJERNEOPPGAVER:\n${gRole() || "[skriv rollen og kjerneoppgavene dine her]"}\n\n${G_RULES}`;

function gDrafts(kind) {
  const who = GB.who.trim() || "[hvem]", when = GB.when.trim() || "[når]", leader = GB.leader.trim() || "[navn/rolle]";
  if (kind === "do") return [["Bekreft", `Takk, dette tar jeg. Du hører fra meg ${when}.`]];
  if (kind === "own") return [["Ta eierskap", `Takk for at du sier fra. Jeg tar eierskap til eskaleringen og henter inn ${who}. Du hører fra meg ${when}.`], ["Ledernivå", `Jeg følger dette opp. Vil du ta det opp på ledernivå, er det ${leader}.`]];
  if (kind === "prio") return [["Bekreft og avgrens", `Takk, jeg prioriterer saken og følger den opp. Selve feilsøkingen gjøres av ${who}, og du hører fra oss ${when}.`], ["Ledernivå", `Jeg har sendt dette til ${who}. Vil du ta det opp på ledernivå, er det ${leader}.`]];
  return [["Direkte", `Takk for at du ringer. Dette tar ${who} videre. Du hører fra dem ${when}.`], ["Videresending", `Godt du sier fra. Jeg sender dette til ${who}, så det blir fulgt opp ordentlig. Vil du ta det opp på ledernivå, er det ${leader}.`], ["Avgrensing", `Jeg kan ikke løse dette selv, men jeg sørger for at ${who} får det. Du hører fra dem ${when}.`]];
}

function gResult() {
  if (!GB.done) return "";
  const a = TFCore.advise(GB);
  const d = gDrafts(a.kind).map(([l, t], i) => `<li><span><b>${l}</b><br>${esc(t)}</span><button type="button" class="btn sm" data-act="gCopy" data-i="${i}" aria-label="Kopier utkastet ${l}">Kopier</button></li>`).join("");
  return `<section class="card"><h2 id="gRes" tabindex="-1">${a.title}</h2><p>${a.why}</p>${a.notes.map(n => `<p class="note">${n}</p>`).join("")}<ul class="log">${d}</ul>${a.kind === "do" ? "" : '<button type="button" class="btn top-gap" data-act="gFollow">Noter oppfølging i GTD</button>'}</section>`;
}

function vBoundary() {
  const opts = (list, cur) => list.map(([k, l]) => `<option value="${k}"${k === cur ? " selected" : ""}>${l}</option>`).join("");
  const chk = (k, l) => `<label class="chk"><input type="checkbox" data-g="${k}"${GB[k] ? " checked" : ""}> ${l}</label>`;
  const txt = (k, l, ph) => `<label class="f grow">${l}<input data-g="${k}" value="${esc(GB[k])}" placeholder="${ph}" autocomplete="off"></label>`;
  return `<section class="card"><h2>Vurder en forespørsel</h2>
    <form data-form="boundary">
      <div class="row"><label class="f">Hva gjelder det?<select data-g="type">${opts(G_TYPES, GB.type)}</select></label><label class="f">Har kontoen egen CSM?<select data-g="csm">${opts(G_CSM, GB.csm)}</select></label></div>
      <div class="top-gap">${chk("risk", "Kritisk feil eller fare for å miste avtalen")}${chk("time", "Det tar tid fra salg eller retention")}${chk("reflex", "Jeg har lyst til å si ja bare for å slippe ubehaget")}</div>
      <div class="row top-gap">${txt("who", "Hvem tar det?", "Support")}${txt("when", "Når hører kunden noe?", "innen fredag")}${txt("leader", "Leder ved eskalering", "Rolle")}</div>
      <p class="top-gap"><button type="submit" class="btn pri">Vis anbefaling</button></p>
    </form></section>
  ${gResult()}
  <section class="card"><h2>Min rolle</h2>
    <label class="f">Rolle og kjerneoppgaver<textarea id="gRole" class="tall">${esc(S.settings.role || "")}</textarea></label>
    <p class="note">Teksten lagres bare på denne enheten og følger med i sikkerhetskopien. «Kopier instruks» gir deg en ferdig instruks til en AI-assistent. Appen sender ingenting selv.</p>
    <button type="button" class="btn" data-act="gPrompt">Kopier instruks</button></section>
  <section class="card"><h2>Avklar med lederen din</h2><ul>
    <li>Når slutter det midlertidige ansvaret, og hvem overtar?</li>
    <li>Hvem skal ha hva: support, drift, leveranse og ledereskalering?</li>
    <li>Hvilke kontoer har egen CSM?</li>
    <li>Hva måles du på hvis support spiser salgstiden?</li></ul></section>`;
}

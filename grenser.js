/* Arbeidsro – fanen «Grenser»: vurder en forespørsel og få svarutkast. Regelen ligger i core.js (advise).
   Rolleteksten skriver brukeren selv; den lagres bare på enheten, aldri i koden. */
"use strict";
const GB = { type: "commercial", risk: false, time: false, take: false, who: "", when: "", done: false };
const G_TYPES = [
  ["commercial", "Salg, avtale, fornyelse eller forecast"],
  ["followup", "Kundeoppfølging eller status"],
  ["coordination", "Prioritering eller koordinering mellom team"],
  ["support", "Teknisk feil eller feilsøking"],
  ["delivery", "Leveranse eller implementering"],
  ["decision", "Beslutning utover det du kan bestemme"],
  ["sensitive", "Nye oppgaver, omorganisering eller fravær"]
];
const G_DOER = { self: "deg", unclear: "ikke avklart", leader: "leder" };
const G_RULES = `SLIK JEG SKRIVER:
Kort, direkte, uformelt og saklig. Tydelig på hva som må gjøres, hvem som skal gjøre det, og hva som må avklares.
Typiske formuleringer: «Hei, jeg følger opp denne.» «Kan du sjekke dette?» «Hva er status?» «Denne må vi få avklart.» «Fint om du kan følge opp.» «Jeg sender denne videre til …» «Såvidt jeg vet …» «Gi meg beskjed når dette er avklart.»
Unngå: «Takk for at du sier fra», «Godt du sier fra», «Jeg tar eierskap til eskaleringen», «så det blir fulgt opp ordentlig», «Jeg sørger for at», høflighetsfraser, empatifraser og lange forklaringer.

NÅR JEG LIMER INN EN FORESPØRSEL:
1. Skill mellom kommersielt ansvar, kundeoppfølging, koordinering, teknisk support, leveranse og beslutninger.
2. Skill mellom hvem som eier kundeoppfølgingen og hvem som utfører arbeidet. Jeg kan følge opp kunden uten å overta det operative ansvaret.
3. Er det ukjent hvem som er ansvarlig: foreslå å avklare det. Ikke gjett.
4. Ikke anbefal at jeg overtar en oppgave bare fordi kunden er viktig, og ikke anta hvorfor jeg vurderer å si ja.
5. Gi tre svar som er tydelig forskjellige: A) slik jeg ville svart, kort og direkte, B) litt mer diplomatisk, C) tydelig avgrensing av ansvar og neste steg.

INGEN OPPDIKTEDE LØFTER:
- Ingen frister, navn eller løfter jeg ikke har oppgitt. Mangler tidspunkt, skriv «Jeg gir beskjed når jeg vet mer.»
- Ikke foreslå eskalering til leder med mindre saken krever en beslutning jeg ikke kan ta.

SENSITIVE SAKER (nye arbeidsoppgaver, omorganisering, konflikt, fravær):
- Ikke foreslå at jeg tar på meg nytt ansvar før det er avklart, og ikke foreslå oppsigelse.
- Ingen unødvendige personopplysninger. Skill mellom det jeg vet og det jeg antar.
- Kort og saklig tone.`;
const gRole = () => (S.settings.role || "").trim();
const gPrompt = () => `Du hjelper meg å vurdere forespørsler på jobb og foreslå svar. Svar på norsk, eller på engelsk hvis forespørselen er på engelsk.\n\nMIN ROLLE OG MINE KJERNEOPPGAVER:\n${gRole() || "[skriv rollen og kjerneoppgavene dine her]"}\n\n${G_RULES}`;

/* Tre tydelig forskjellige svar: [etikett, mottaker, tekst]. Ingen navn eller frister som ikke er fylt inn. */
function gDrafts(a) {
  const who = GB.who.trim(), when = GB.when.trim();
  const fb = when ? `gir tilbakemelding ${when}` : "gir beskjed når jeg vet mer";
  const A = "A. Slik du ville svart", B = "B. Litt mer diplomatisk", C = "C. Tydelig avgrensing";
  switch (a.kind) {
    case "own": return [
      [A, "kunden", `Hei, jeg følger opp denne og ${fb}.`],
      [B, "kunden", `Hei, jeg ser på dette og ${fb}. Si fra hvis det er noe mer jeg bør vite.`],
      [C, "kunden", who ? `Hei, jeg tar avtaledelen, og ${who} følger opp resten. Jeg ${fb}.` : `Hei, dette tar jeg, og jeg ${fb}. Gi meg beskjed om noe av det må løses av andre.`]];
    case "followup": return [
      [A, "kunden", `Hei, jeg følger opp denne med ${who} og ${fb}.`],
      [B, "kunden", `Hei, jeg har tatt dette videre med ${who} og følger med på det. Jeg ${fb}.`],
      [C, "kunden", `Hei, ${who} tar selve saken. Jeg holder kontakten med deg og ${fb}.`]];
    case "coord": return [
      [A, "kunden", `Hei, jeg har satt denne som prioritert hos ${who}. Jeg ${fb}.`],
      [B, "kunden", `Hei, jeg har bedt ${who} prioritere denne og følger med på status. Jeg ${fb}.`],
      [C, who, "Hei, denne må prioriteres. Kan dere sjekke den og gi meg beskjed når den er avklart?"]];
    case "forward": return [
      [A, "kunden", `Hei, denne må ${who} følge opp. Jeg sender den videre.`],
      [B, "kunden", `Hei, jeg sender denne videre til ${who}, som har dette. Gi meg beskjed om det står stille.`],
      [C, who, "Hei, dette må håndteres av dere. Kan dere ta den videre og gi meg beskjed når den er avklart?"]];
    case "decision": return [
      [A, "lederen", "Hei, denne må vi få avklart. Har du tid til en kort prat?"],
      [B, "kunden", `Hei, dette må jeg avklare internt før jeg kan svare. Jeg ${fb}.`],
      [C, "lederen", "Hei, jeg trenger en beslutning på dette før jeg går videre. Hva tenker du?"]];
    case "sensitive": return [
      [A, "den som spør", "Hei, dette må jeg få avklart før jeg svarer. Kommer tilbake til deg."],
      [B, "den som spør", "Hei, jeg trenger litt mer informasjon før jeg kan svare. Hva er det konkret du ser for deg?"],
      [C, "den som spør", "Hei, jeg tar ikke på meg dette før ansvar og omfang er avklart. Kan vi ta en prat om det?"]];
    default: return [ // clarify
      [A, "internt", "Hei, hvem tar denne? Denne må vi få avklart."],
      [B, "kunden", `Hei, jeg sjekker hvem som har ansvaret for dette og ${fb}.`],
      [C, "den som spør", "Hei, såvidt jeg vet ligger ikke denne hos meg. Kan du sjekke hvem som skal ha den?"]];
  }
}

function gResult() {
  if (!GB.done) return "";
  const a = TFCore.advise(GB);
  const doer = a.doer === "other" ? GB.who.trim() : G_DOER[a.doer];
  const resp = a.kind === "sensitive" ? "" : `<p class="note first"><b>Kundeoppfølging:</b> deg · <b>${a.doer === "leader" ? "Beslutning" : "Utførelse"}:</b> ${esc(doer)}</p>`;
  const d = gDrafts(a).map(([l, to, t], i) => `<li><span><b>${l}</b> <span class="mut">· til ${esc(to)}</span><br>${esc(t)}</span><button type="button" class="btn sm" data-act="gCopy" data-i="${i}" aria-label="Kopier utkast ${l.slice(0, 1)}">Kopier</button></li>`).join("");
  return `<section class="card"><h2 id="gRes" tabindex="-1">${a.title}</h2>${resp}<p>${a.why}</p>${a.notes.map(n => `<p class="note">${n}</p>`).join("")}<ul class="log">${d}</ul>${a.kind === "own" ? "" : '<button type="button" class="btn top-gap" data-act="gFollow">Noter oppfølging i GTD</button>'}</section>`;
}

function vBoundary() {
  const opts = (list, cur) => list.map(([k, l]) => `<option value="${k}"${k === cur ? " selected" : ""}>${l}</option>`).join("");
  const chk = (k, l) => `<label class="chk"><input type="checkbox" data-g="${k}"${GB[k] ? " checked" : ""}> ${l}</label>`;
  const txt = (k, l, ph) => `<label class="f grow">${l}<input data-g="${k}" value="${esc(GB[k])}" placeholder="${ph}" autocomplete="off"></label>`;
  return `<section class="card"><h2>Vurder en forespørsel</h2>
    <form data-form="boundary">
      <div class="row"><label class="f grow">Hva gjelder det?<select data-g="type">${opts(G_TYPES, GB.type)}</select></label></div>
      <div class="top-gap">${chk("risk", "Kritisk for kunden eller avtalen")}${chk("time", "Tar tid fra salgsarbeidet")}${chk("take", "Jeg vurderer å ta oppgaven selv")}</div>
      <div class="row top-gap">${txt("who", "Hvem utfører? (valgfritt)", "Team eller rolle")}${txt("when", "Når kan du gi svar? (valgfritt)", "i morgen")}</div>
      <p class="note">Tomme felt gir svar uten navn og frister.</p>
      <p><button type="submit" class="btn pri">Vis anbefaling</button></p>
    </form></section>
  ${gResult()}
  <section class="card"><h2>Min rolle</h2>
    <label class="f">Rolle og kjerneoppgaver<textarea id="gRole" class="tall">${esc(S.settings.role || "")}</textarea></label>
    <p class="note">Lagres bare på denne enheten. «Kopier instruks» lager en instruks til en AI-assistent. Appen sender ingenting.</p>
    <button type="button" class="btn" data-act="gPrompt">Kopier instruks</button></section>
  <section class="card"><h2>Avklar med lederen din</h2><ul>
    <li>Når slutter det midlertidige ansvaret, og hvem overtar?</li>
    <li>Hvem eier kundeoppfølgingen, og hvem utfører arbeidet?</li>
    <li>Hvem har support, drift og leveranse?</li>
    <li>Hva måles du på hvis support tar tid fra salg?</li></ul></section>`;
}

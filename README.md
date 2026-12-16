# Arbeidsro

Timeføring, oppgaver og grenser i én app: logg inn og ut med ett trykk, start og stopp lunsj, registrer fravær (ferie, sykdom, avspasering, permisjon), følg flextid mot 7,5 timer per dag, se uke og måned, fordel timer på kunde og kategori, følg gradert fravær uke for uke og eksporter til CSV for norsk Excel.

Åpnes på <https://kjerstiaga.github.io/arbeidsro/> og kan legges til på startskjermen.

Fanen **Grenser** hjelper med å vurdere forespørsler i jobben: hva du gjør selv, hva du sender videre, og korte svarutkast. Rolleteksten skriver du selv i appen, og den ligger ikke i koden.

Fanen **GTD** (Getting Things Done) har innboks, neste handlinger, venter på, prosjekter, kanskje en gang og ukentlig gjennomgang.

Appen har fire faner: **I dag**, **Timer** (uke, måned, fordeling, gradert fravær), **Oppgaver** (GTD og Grenser) og **Innstillinger**.

## Data
Alt lagres i `localStorage` i nettleseren på enheten. Uten synk sendes ingenting til noen server. Bruk **Innstillinger → Sikkerhetskopi** til å laste ned en JSON-fil og til å flytte dataene til en annen enhet. Appen minner deg på sikkerhetskopi etter 30 dager.

## Teknikk
- Ren HTML, CSS og JavaScript uten rammeverk eller byggesteg.
- `core.js` er regnekjernen (dato, helligdager, flextid, gradert fravær) uten DOM. `tests.html` kjører 75 tester av den: åpne siden via en lokal webserver og se at det står «Alle … tester består».
- `sw.js` gjør appen tilgjengelig uten nett. Øk `VERSION` når filene endres.
- Skriftene ligger i `fonts/` (ingen forespørsler til Google). Bricolage Grotesque og Atkinson Hyperlegible er under SIL Open Font License.
- Innholdssikkerhetspolicy i `index.html` tillater bare egne filer.

## Design og tilgjengelighet
- Kraft-designsystemet fra Løft og løp (som i [Kompass](https://github.com/kjerstiaga/kompass)): varm palett, lys og mørk etter enhetens innstilling.
- Mål: WCAG 2.2 AA (WCAG 3.0 er fortsatt et arbeidsutkast). Hopp-lenke, synlig fokusring, trykkflater på minst 44 px, kontrast på tekst og kontroller, innebygd `<dialog>` med fokusfelle og fokus tilbake, fokus bevares når visningen oppdateres, tabeller med `caption` og `scope`, feilmeldinger knyttet til feltene med `role="alert"`, `prefers-reduced-motion`.
- Kontrast og navn på kontroller er målt i lys og mørk modus. Kjør gjerne axe-core i tillegg før større endringer.

## Flyttet fra Claude-artifact
Den første versjonen lagret data i Claude-artifacts. Disse dataene følger ikke automatisk med. Start med blanke ark her, eller legg inn gamle dager manuelt via «Legg til en annen dag».

## Synk mellom enheter (Google Disk)

Synken er valgfri og ligger i `sync.js`. Appen lagrer en kopi av dataene i en skjult appmappe (`appDataFolder`) på brukerens egen Google Disk. Mappen vises ikke blant filene, og bare denne appen kan lese den. Det finnes ingen egen server, og Google-biblioteket lastes bare når synk er slått på.

- Hver dag og hver innstilling får et tidsstempel når den endres. Det nyeste vinner, og slettede dager huskes, så de ikke kommer tilbake. Flettingen (`mergeData` i `core.js`) er testet i `tests.html`.
- Tilgangen fra Google varer omtrent en time. Etter det viser appen «Ikke synket: trykk Synk».

**Oppsett (én gang):**

1. Gå til [console.cloud.google.com](https://console.cloud.google.com) og opprett et prosjekt, for eksempel «Arbeidsro».
2. Velg **APIs & Services → Library**, søk opp **Google Drive API** og trykk **Enable**.
3. Velg **Google Auth Platform → Branding** (OAuth consent screen):
   - Appnavn «Arbeidsro», e-post for brukerstøtte og kontakt-e-post.
   - Målgruppe: **External**.
4. Under **Audience** lar du appen stå i **Testing** og legger til din egen Google-konto under **Test users**.
5. Under **Data access** trykker du **Add or remove scopes** og legger til `https://www.googleapis.com/auth/drive.appdata`.
6. Under **Clients** velger du **Create client**:
   - Type: **Web application**.
   - Under **Authorized JavaScript origins** legger du til `https://kjerstiaga.github.io`.
   - Redirect-URI trengs ikke.
7. Kopier **Client ID** (slutter på `.apps.googleusercontent.com`) og lim den inn som `CLIENT_ID` øverst i `sync.js`. Øk `VERSION` i `sw.js`, og publiser.

Klient-ID-en er ikke en hemmelighet. Den virker bare fra adressen i steg 6.

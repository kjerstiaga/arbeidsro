/* Arbeidsro – synk mellom enheter via en skjult appmappe på brukerens egen Google Disk.
   Ingen server: appen snakker direkte med Google. Uten tilkobling fungerer alt lokalt som før.
   Google-biblioteket lastes bare når synk er slått på. */
"use strict";
(() => {
  const CLIENT_ID = "";   // OAuth-klient-ID fra Google Cloud (offentlig, ikke en hemmelighet)
  const SCOPE = "https://www.googleapis.com/auth/drive.appdata", FILE = "arbeidsro.json";
  const K_ON = "tf:sync", K_AT = "tf:syncAt";
  const API = "https://www.googleapis.com/drive/v3/files", UP = "https://www.googleapis.com/upload/drive/v3/files";
  let token = null, exp = 0, client = null, lib = null, state = "idle", msg = "", timer = null, running = false, again = false, fileId = null;

  const on = () => !!CLIENT_ID && lsGet(K_ON) === "on";
  const hasToken = () => token && Date.now() < exp;
  const typing = () => { const a = document.activeElement; return a && a.matches("#view input, #view textarea, #view select"); };
  const set = (s, m) => { state = s; msg = m || ""; paintSync(); if (S.tab === "settings" && !typing()) render(); };
  const hm = t => { const d = new Date(+t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };

  function loadLib() {
    if (lib) return lib;
    lib = new Promise((ok, bad) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client"; s.async = true;
      s.onload = () => {
        client = google.accounts.oauth2.initTokenClient({
          client_id: CLIENT_ID, scope: SCOPE,
          callback: r => {
            if (r && r.access_token) { token = r.access_token; exp = Date.now() + ((+r.expires_in || 3600) - 60) * 1000; run(); }
            else set("login", "Innloggingen ble ikke fullført.");
          },
          error_callback: e => set("login", e && e.type === "popup_failed_to_open" ? "Nettleseren stoppet innloggingsvinduet. Trykk Synk igjen." : "Innloggingen ble avbrutt.")
        });
        ok();
      };
      s.onerror = () => { lib = null; bad(); };
      document.head.appendChild(s);
    });
    return lib;
  }

  async function login(first) {
    try { await loadLib(); } catch (e) { set("err", navigator.onLine ? "Får ikke kontakt med Google." : "Uten nett. Dataene er lagret på enheten."); return; }
    set("busy");
    client.requestAccessToken({ prompt: first ? "consent" : "" });
  }

  async function api(url, opt) {
    const r = await fetch(url, { ...opt, headers: { ...(opt && opt.headers), Authorization: "Bearer " + token } });
    if (r.status === 401) { token = null; throw { login: true }; }
    if (!r.ok) throw { status: r.status };
    return r;
  }

  async function run() {
    if (!on() || !hasToken()) return;
    if (running) { again = true; return; }
    running = true; again = false; set("busy");
    try {
      if (!fileId) {
        const q = encodeURIComponent(`name='${FILE}'`);
        const j = await (await api(`${API}?spaces=appDataFolder&q=${q}&fields=files(id)`)).json();
        fileId = j.files && j.files[0] ? j.files[0].id : null;
      }
      let remote = { days: {}, settings: {}, st: { d: {}, s: {} } };
      if (fileId) {
        const text = await (await api(`${API}/${fileId}?alt=media`)).text();
        const b = readBackup(text); let j = null; try { j = JSON.parse(text); } catch (e) { /* tom fil */ }
        if (b) remote = { days: b.days, settings: b.settings, st: { d: TFCore.cleanStamps(j.st && j.st.d), s: TFCore.cleanStamps(j.st && j.st.s) } };
      }
      // Flettes med det som ligger lokalt akkurat nå, uten pause før det lagres
      const m = TFCore.mergeData({ days: S.days, settings: S.settings, st: ST }, remote);
      if (m.toLocal) applyMerged(m);
      if (m.toRemote || !fileId) {
        const body = JSON.stringify({ app: "timeforing", version: 2, exported: today(), settings: m.settings, days: m.days, st: m.st });
        if (fileId) await api(`${UP}/${fileId}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
        else {
          const f = new FormData();
          f.append("metadata", new Blob([JSON.stringify({ name: FILE, parents: ["appDataFolder"] })], { type: "application/json" }));
          f.append("file", new Blob([body], { type: "application/json" }));
          fileId = (await (await api(`${UP}?uploadType=multipart&fields=id`, { method: "POST", body: f })).json()).id;
        }
      }
      lsSet(K_AT, String(Date.now())); set("ok");
    } catch (e) {
      if (e && e.login) set("login", "Google ber deg logge inn på nytt.");
      else set("err", navigator.onLine ? "Synk feilet. Dataene er lagret på enheten." : "Uten nett. Dataene er lagret på enheten.");
    } finally {
      running = false;
      if (again && hasToken()) setTimeout(run, 500);
    }
  }

  window.Sync = {
    soon() { if (!on()) return; if (!hasToken()) { if (state === "ok") set("login"); return; } clearTimeout(timer); timer = setTimeout(run, 2000); },
    label() {
      if (!on()) return null;
      if (state === "busy") return ["Synker …", ""];
      if (state === "err") return [msg.split(".")[0], "bad"];
      if (state === "ok" && hasToken()) return ["Synket kl. " + hm(lsGet(K_AT)), ""];
      return ["Ikke synket: trykk Synk", ""];
    },
    button: () => on() && state !== "busy" && !(state === "ok" && hasToken()),
    card() {
      if (!CLIENT_ID) return `<section class="card"><h2>Synk mellom enheter</h2><p class="note first">Synk med Google Disk er ikke satt opp ennå. Til da kan du flytte data med sikkerhetskopien under.</p></section>`;
      const at = lsGet(K_AT);
      const body = !on()
        ? `<p class="note first">Lagre dataene i en skjult appmappe på din egen Google Disk, så mobil og datamaskin viser det samme. Mappen vises ikke blant filene dine, og bare Arbeidsro kan lese den.</p>
           <div class="row top-gap"><button type="button" class="btn pri" data-act="syncOn">Koble til Google Disk</button></div>`
        : `<p class="note first">Koblet til Google Disk. ${at ? "Sist synket " + dmy(iso(new Date(+at))) + " kl. " + hm(at) + "." : "Ikke synket ennå."}</p>
           ${msg ? `<p class="note" role="alert">${esc(msg)}</p>` : ""}
           <div class="row top-gap"><button type="button" class="btn pri" data-act="syncNow">Synk nå</button><button type="button" class="btn" data-act="syncOff">Koble fra</button></div>`;
      return `<section class="card"><h2>Synk mellom enheter</h2>${body}
        <p class="note">Appen synker når du gjør endringer. Google ber om ny innlogging omtrent hver time, og da trykker du Synk. Ved endringer på samme dag fra to enheter vinner den siste.</p></section>`;
    }
  };

  Object.assign(ACT, {
    syncOn: () => { lsSet(K_ON, "on"); login(true); },
    syncNow: () => { if (hasToken()) run(); else login(false); },
    syncOff: () => {
      if (token && window.google) try { google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* ignorer */ }
      token = null; fileId = null; lsDel(K_ON); set("idle"); toast("Koblet fra. Dataene er fortsatt lagret på enheten og på Disk.");
    }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && on() && hasToken()) run(); });
  window.addEventListener("online", () => { if (on() && hasToken()) run(); });

  if (on()) loadLib().catch(() => {});   // klar før første trykk, så innloggingsvinduet ikke blokkeres
  render();
})();

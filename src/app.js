import "./presentation-mobile.css";
import {repSignIn,personalLoginRequired} from './rep-access.js';
import {eventSubtitle} from "./event-subtitle.js";
import "./rep-navigation.css";
import {keepQRScreenAwake} from "./qr-wake-lock.js";
import {reportManagement} from "./report-management.js";
import "./report-management.css";
import {guestCommunications} from "./communications.js";
import "./communications.css";
import {salesDashboard} from "./sales.js";
import "./sales.css";
import brand from "./brands/rimari.json";
const QUESTIONS = brand.questions;
import { qrcode } from "./qr.js";
import { database, api, queueGuest, downloads } from "./db.js";
import "./prototype.css";
import "./routes.css";
const theme = document.createElement("style");
theme.textContent = brand.themeCSS;
document.head.append(theme);
const REP_VIEW = location.pathname.startsWith("/admin/rep");
const route = location.pathname.startsWith("/admin/card")
  ? "card"
  : location.pathname.startsWith("/admin")
    ? "admin"
    : "guest";
async function start() {
  const session =
    route === "guest"
      ? null
      : await api("/api/admin/session").catch(() => null);
  if (route !== "guest" && !session) {
    if(REP_VIEW&&await personalLoginRequired()){
      document.body.innerHTML=brand.symbols+'<main class="login"><svg class="mark" aria-hidden="true"><use href="#mark"/></svg><div id="individualSignIn"></div></main>';
      repSignIn(document.getElementById('individualSignIn'));return;
    }
    document.body.innerHTML =
      brand.symbols +
      `<main class="login"><svg class="mark"><use href="#mark"/></svg><h1>Rimari</h1><p>Sign In to your event dashboard.</p><form id="login"><label for="password">Dashboard password</label><input id="password" type="password" autocomplete="current-password" required maxlength="512"><button class="btn">Sign In</button><p id="loginError" role="alert"></p></form></main>`;
    document.getElementById("login").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api("/api/admin/login", {
          method: "POST",
          body: { password: document.getElementById("password").value, ...(REP_VIEW ? {access:"viewer"} : {}) },
        });
        location.reload();
      } catch (error) {
        document.getElementById("loginError").textContent = error.status === 429
          ? `Too many sign-in attempts. Please try again in ${Math.ceil(error.retryAfter / 60)} minutes.`
          : error.status === 401
            ? "That password wasn't recognized. Please check it and try again."
            : "Can't connect to the dashboard. Check your connection and try again.";
      }
    };
    if(REP_VIEW){const link=document.createElement('a');link.href='/rep/';link.textContent='Individual Rep Sign In';link.className='rep-access-brand';link.onclick=event=>{event.preventDefault();repSignIn(document.querySelector('.login'));};document.querySelector('.login').append(link);}
  } else {
    if (route === "card" && session?.role !== "admin") { location.replace("/admin"); return; }
    if(session?.role==='rep'){
      const mine=await api('/api/rep-account/events'),requested=new URLSearchParams(location.search).get('e');
      if(!mine.events.length||requested&&!mine.events.some(e=>e.id===requested)){location.replace('/rep/'+location.search);return;}
    }
    await boot(session);
  }
}
start();
async function boot(session) {
  if(REP_VIEW) document.title="Rimari Rep Dashboard";
  const CAN_MANAGE = session?.role === "admin" && !REP_VIEW;
  const stash = document.createElement("div");
  stash.hidden = true;
  stash.id = "prototype-support";
  stash.innerHTML = `<div class="viewswitch"><button id="tabGuest"></button><button id="tabReport"></button></div><div class="stage" id="guestView"></div><ol id="steps"></ol><pre id="json"></pre>`;
  document.body.replaceChildren();
  document.body.insertAdjacentHTML("beforeend", brand.symbols);
  document.body.append(stash);
  const host = document.createElement("main");
  host.className = "route-" + route;
  document.body.append(host);
  document.body.dataset.route = route;
  const place = (html, active) => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    const node = holder.firstElementChild;
    (active ? host : stash).append(node);
  };
  place(brand.guestHTML, route === "guest");
  place(brand.reportHTML, route === "admin");
  place(brand.cardHTML, route === "card");
  const legal = document.createElement("p");
  legal.className = "legal";
  legal.textContent = brand.privacy;
  document.querySelector("#welcome .legal").after(legal);
  const trap = document.createElement("input");
  trap.name = "website";
  trap.id = "website";
  trap.tabIndex = -1;
  trap.autocomplete = "off";
  trap.className = "honeypot";
  trap.setAttribute("aria-hidden", "true");
  document.getElementById("welcome").append(trap);
  if (route !== "guest") {
    const nav = document.createElement("nav");
    nav.className = "admin-nav";
    nav.innerHTML =
      '<a href="/admin">Dashboard</a>' + (CAN_MANAGE ? '<a href="/admin/card" target="_blank">Share QR Code</a>' : '<span class="tag">Rep Access</span>') + '<div class="admin-nav-controls">' + (route === 'admin' ? '<button id="refreshDashboard" class="chip" type="button">Refresh</button>' : '') + '<button id="logout" class="chip">Log Out</button></div>';
    if(CAN_MANAGE){const team=document.createElement('a');team.href='/admin/reps/';team.textContent='Reps & Ambassadors';nav.insertBefore(team,nav.querySelector('.admin-nav-controls'));}
    if (!CAN_MANAGE) {
      nav.classList.add('rep-nav');
      const home=document.createElement('a');home.className='rep-home-link';home.textContent='‹ Rep Home';home.href='/rep/'+location.search;
      const top=document.createElement('div');top.className='rep-top-row';top.append(home,nav.querySelector('.tag'));nav.querySelector('a').replaceWith(top);

      const share=document.createElement('button');share.className='chip';share.textContent='Share Results';
      share.onclick=async()=>{const url=new URL('/admin/rep',location.origin);const event=new URLSearchParams(location.search).get('e');if(event)url.searchParams.set('e',event);try{if(navigator.share)await navigator.share({title:'Rimari Insights',url:url.href});else{await navigator.clipboard.writeText(url.href);toast(session?.role==='rep'?'Dashboard link copied. Sign in to view assigned events.':'Dashboard link copied. View-only password required.');}}catch(error){if(error.name!=='AbortError')toast('Could not share. Copy the dashboard link from your browser.');}};
      nav.querySelector('.admin-nav-controls').insertBefore(share,nav.querySelector('#refreshDashboard'));
    }
    host.prepend(nav);
    document.getElementById("logout").onclick = async () => {
      await api("/api/admin/logout", { method: "POST", body: {} });
      location.href = session?.role==='rep'?'/rep/':"/admin";
    };
  }
  if (route === "card") {
    const btn = document.createElement("button");
    btn.className = "btn print-action";
    btn.textContent = "Print QR Code";
    btn.onclick = () => print();
    const actions = document.createElement("div");
    actions.className = "qr-sign-actions";
    const share = document.createElement("button");
    share.id = "shareQRSign";
    share.type = "button";
    share.className = "btn print-action";
    share.textContent = "Share QR Code";
    share.disabled = true;
    actions.append(btn, share);
    host.append(actions);
  }

  const $ = (id) => document.getElementById(id);
  const CHECK =
    '<svg class="chk" viewBox="0 0 20 20" width="20" height="20"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  let state, step;

  function reset() {
    if (typeof sub !== "undefined") sub = null;
    state = {
      name: "",
      email: "",
      phone: "",
      venue: "",
      answers: {},
      other: "",
    };
    step = 0;
    ["name", "email", "phone", "venue"].forEach((k) => {
      $(k).value = "";
      $("r-" + k).classList.remove("bad");
    });
    setMsg("");
    $("survey").hidden = true;
    $("done").hidden = true;
    $("shade").style.opacity = 1;
    $("welcome").classList.add("down");
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        $("welcome").classList.remove("down");
        if (typeof setSheet === "function") {setSheet("peek");}
      }),
    );
    sync();
  }
  function first() {
    return state.name.split(" ")[0];
  }
  function display(key) {
    const a = state.answers[key];
    if (key === "favorite_cocktail" && a === "Other")
      return state.other ? state.other : "Other";
    return a;
  }
  function sync() {
    document.querySelectorAll("#steps li").forEach((li) => {
      const s = +li.dataset.s;
      li.classList.toggle("on", s === step);
      li.classList.toggle("done", s < step);
    });
    const rec = {
      guest: {
        name: state.name || null,
        email: state.email || null,
        phone: state.phone || null,
        venue: state.venue || null,
      },
      survey: Object.fromEntries(
        QUESTIONS.map((q) => [q.key, display(q.key) || null]),
      ),
      brand: "Tequila Rimari",
      source: "qr_tasting_table",
      shown_retailer: step === QUESTIONS.length + 1 ? "Kenny 18 Bottle Shop, Atlanta GA" : null,
    };
    $("json").textContent = JSON.stringify(rec, null, 2);
  }

  function setMsg(m) {
    const f = $("formMsg");
    f.textContent = m || brand.guestCopy.contactPrivacy;
    f.classList.toggle("err", !!m);
  }
  $("welcome").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("name").value.trim(),
      email = $("email").value.trim(),
      phone = $("phone").value.trim();
    const errs = [];
    const bad = (k) => $("r-" + k).classList.add("bad");
    ["name", "email", "phone"].forEach((k) =>
      $("r-" + k).classList.remove("bad"),
    );
    if (!name) {
      bad("name");
      errs.push("Enter your name.");
    }
    if (!email) {
      bad("email");
      errs.push("Enter your email.");
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      bad("email");
      errs.push("Check your email for an @ and a domain.");
    }
    if (phone && phone.replace(/\D/g, "").length < 7) {
      bad("phone");
      errs.push("Phone needs at least 7 digits, or leave it blank.");
    }
    if (errs.length) {
      setMsg(errs.join(" "));
      document.querySelector(".row.bad input")?.focus();
      return;
    }
    Object.assign(state, {
      name,
      email,
      phone,
      venue: $("venue").value.trim(),
    });
    setMsg("");
    if (typeof startSub === "function") startSub();
    $("welcome").classList.add("down");
    $("shade").style.opacity = 0;
    setTimeout(() => {
      $("survey").hidden = false;
      step = 1;
      renderQ();
    }, 300);
  });
  ["name", "email", "phone", "venue"].forEach((k) =>
    $(k).addEventListener("input", () => {
      $("r-" + k).classList.remove("bad");
      state[k] = $(k).value.trim();
      sync();
    }),
  );

  function renderQ() {
    const q = QUESTIONS[step - 1];
    $("qn").textContent = step + " of " + QUESTIONS.length;
    document
      .querySelectorAll("#segs i")
      .forEach((s, i) => s.classList.toggle("on", i < step));
    const box = $("q");
    box.innerHTML = "";
    const k = document.createElement("p");
    k.className = "kicker";
    k.textContent =
      step === 1
        ? brand.guestCopy.greeting + first()
        : brand.guestCopy.question + step;
    box.append(k);
    const h = document.createElement("h2");
    h.textContent = q.title;
    box.append(h);
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = q.hint;
    box.append(p);
    const opts = document.createElement("div");
    opts.className = "opts";
    opts.setAttribute("role", "group");
    opts.setAttribute("aria-label", q.title);
    q.options.forEach((o) => {
      const v = typeof o === "string" ? o : o.v;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "opt";
      b.setAttribute("aria-pressed", state.answers[q.key] === v);
      if (o.sw) {
        const s = document.createElement("span");
        s.className = "sw";
        s.style.background = o.sw;
        s.style.boxShadow = "inset 0 0 0 .5px rgba(0,0,0,.18)";
        b.append(s);
      }
      const t = document.createElement("span");
      t.className = "t";
      const m = document.createElement("span");
      m.textContent = v;
      if (q.price) m.className = "price";
      t.append(m);
      if (o.d) {
        const sm = document.createElement("small");
        sm.textContent = o.d;
        t.append(sm);
      }
      b.append(t);
      b.insertAdjacentHTML("beforeend", CHECK);
      b.addEventListener("click", () => {
        state.answers[q.key] = v;
        renderQ();
        if (v === "Other") $("otherIn")?.focus();
      });
      opts.append(b);
    });
    box.append(opts);
    if (q.other && state.answers[q.key] === "Other") {
      const g = document.createElement("div");
      g.className = "group other";
      g.innerHTML =
        '<div class="row"><label for="otherIn">Which one</label><input id="otherIn" placeholder="e.g. Spicy Margarita"></div>';
      box.append(g);
      const inp = g.querySelector("input");
      inp.value = state.other;
      inp.addEventListener("input", () => {
        state.other = inp.value.trim();
        sync();
      });
    }
    $("next").disabled = !state.answers[q.key];
    $("next").textContent =
      step === QUESTIONS.length ? brand.guestCopy.buy : brand.guestCopy.next;
    sync();
  }
  $("next").addEventListener("click", () => {
    if (typeof saveProgress === "function") saveProgress();
    if (step < QUESTIONS.length) {
      step++;
      renderQ();
      $("survey").scrollTop = 0;
    } else finish();
  });
  $("back").addEventListener("click", () => {
    if (step > 1) {
      step--;
      renderQ();
    } else {
      $("survey").hidden = true;
      step = 0;
      $("welcome").classList.remove("down");
      setSheet("full");
      sync();
    }
  });

  function finish() {
    if (typeof completeSub === "function") completeSub();
    step = QUESTIONS.length + 1;
    $("survey").hidden = true;
    $("done").hidden = false;
    $("done").scrollTop = 0;
    $("thx").textContent = brand.guestCopy.thanks + first() + ".";
    const dl = $("recap");
    dl.innerHTML = "";
    QUESTIONS.forEach((q) => {
      const r = document.createElement("div");
      const dt = document.createElement("dt");
      dt.textContent = q.label;
      const dd = document.createElement("dd");
      dd.textContent = display(q.key);
      r.append(dt, dd);
      dl.append(r);
    });
    sync();
  }
  $("copyAddr").addEventListener("click", (e) => {
    const txt = brand.guestCopy.address,
      btn = e.currentTarget;
    const ok = () => {
      btn.textContent = "Copied";
      setTimeout(() => (btn.textContent = "Copy Address"), 1600);
    };
    const fallback = () => {
      const r = document.createRange();
      r.selectNodeContents($("addr"));
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      btn.textContent = "Selected";
      setTimeout(() => (btn.textContent = "Copy Address"), 1600);
    };
    try {
      navigator.clipboard.writeText(txt).then(ok, fallback);
    } catch (_) {
      fallback();
    }
  });

  /* Sliding welcome sheet */
  const sheet = $("welcome");
  let sheetMode = "full";
  function peekOffset() {
    const zone = $("dragZone");
    const keep = 130 + Math.max(0,parseFloat(getComputedStyle(sheet).paddingBottom)-16);
    return Math.max(0, sheet.offsetHeight - keep);
  }
  function setSheet(mode) {
    sheetMode = mode;
    sheet.classList.toggle("peek", mode === "peek");
    sheet.style.setProperty("--y", (mode === "peek" ? peekOffset() : 0) + "px");
    sheet.classList.toggle("peek", mode === "peek");
    if (mode === "peek") sheet.scrollTop = 0;
    $("grab").setAttribute("aria-expanded", mode === "full");
    const swipeLabel = mode === "peek" ? "Start Survey" : "Collapse Form";
    $("grab").setAttribute("aria-label", swipeLabel);
    $("grab").querySelector(".swipe-label").textContent = swipeLabel;
    $("shade").style.opacity = mode === "peek" ? 0 : 1;
  }
  (function () {
    let startY = 0,
      base = 0,
      lastY = 0,
      lastT = 0,
      vel = 0,
      moved = false,
      active = false;
    function down(e) {
      if (sheet.classList.contains("down")) return;
      active = true;
      moved = false;
      startY = lastY = e.clientY;
      lastT = performance.now();
      vel = 0;
      base = sheetMode === "peek" ? peekOffset() : 0;
      sheet.classList.add("dragging");
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    function move(e) {
      if (!active) return;
      const dy = e.clientY - startY;
      if (Math.abs(dy) > 4) moved = true;
      const now = performance.now();
      vel = (e.clientY - lastY) / Math.max(1, now - lastT);
      lastY = e.clientY;
      lastT = now;
      let y = base + dy;
      const max = peekOffset();
      if (y < 0) y = y / 3;
      if (y > max) y = max + (y - max) / 3;
      sheet.style.setProperty("--y", y + "px");
    }
    function up(e) {
      if (!active) return;
      active = false;
      sheet.classList.remove("dragging");
      if (!moved) {
        setSheet(sheetMode === "peek" ? "full" : "peek");
        return;
      }
      const y = parseFloat(sheet.style.getPropertyValue("--y")) || 0;
      if (vel > 0.5) setSheet("peek");
      else if (vel < -0.5) setSheet("full");
      else setSheet(y > peekOffset() / 2 ? "peek" : "full");
    }
    [$("grab"), $("dragZone")].forEach((el) => {
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
    $("grab").addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setSheet(sheetMode === "peek" ? "full" : "peek");
      }
    });
    sheet.addEventListener("focusin", (e) => {
      if (sheetMode === "peek" && e.target.matches("input")) setSheet("full");
    });
    window.addEventListener("resize", () => setSheet(sheetMode));
  })();
  ["restart", "qrBtn"].forEach((id) => $(id).addEventListener("click", reset));

  /* ================= Saving responses, tracked links, brand report ================= */
  const BUY_TARGETS = [
    "kenny18_site",
    "directions",
    "copy_address",
    "rimari_shop",
    "dram_bundle",
    "frootbat",
  ];
  const TARGET_LABEL = {
    kenny18_site: "Kenny 18 website",
    directions: "Kenny 18 directions",
    copy_address: "Kenny 18 address copied",
    rimari_shop: "Rimari Shop",
    dram_bundle: "Blanco + Reposado bundle",
    frootbat: "Frootbat",
    instagram: "Instagram",
    facebook: "Facebook",
    website: "Rimari website",
  };
  const TRACK = {
    eventId: "unassigned",
    eventName: "",
    eventDate: "",
    eventVenue: "",
  };
  let DB = null,
    USER = null,
    UID = null,
    IS_ADMIN = false,
    CAN_DL = null;
  const SURVEY_BASE_DEFAULT = brand.surveyBase;
  let REGISTRY = {},
    CONFIG = null;
  function eventLink(ev) {
    try {
      const u = new URL(ev.url || SURVEY_BASE_DEFAULT);
      u.searchParams.set("e", ev.id);
      const invite=ev.survey_invite || REGISTRY[ev.id]?.survey_invite || (CONFIG?.id===ev.id ? CONFIG.survey_invite : null);
      if(invite)u.searchParams.set("invite",invite);
      if (ev.name) u.searchParams.set("n", ev.name);
      if (ev.date) u.searchParams.set("d", ev.date);
      if (ev.venue) u.searchParams.set("v", ev.venue);
      return u.toString();
    } catch (_) {
      return SURVEY_BASE_DEFAULT;
    }
  }
  /* A scanned event code carries the event in its link; the survey files answers under it */
  function readEventFromLink() {
    const srcs = [location.search, (location.hash || "").replace(/^#/, "?")];
    try {
      if (document.referrer) srcs.push(new URL(document.referrer).search);
    } catch (_) {}
    for (const q of srcs) {
      if (!q) continue;
      const p = new URLSearchParams(q);
      const id = p.get("e") || p.get("event");
      if (id && /^[a-z0-9_]{1,80}$/i.test(id)) {
        TRACK.eventId = id;
        TRACK.eventName = (p.get("n") || "").slice(0, 120);
        TRACK.eventDate = (p.get("d") || "").slice(0, 10);
        TRACK.eventVenue = (p.get("v") || "").slice(0, 120);
        TRACK.fromLink = true;
        return true;
      }
    }
    return false;
  }
  readEventFromLink();
  const REQUEST_LABELS={bar:"Bar",restaurant:"Restaurant",liquor_store:"Liquor store"};
  let stockRequests=[], stockRequestsError=false;
  if (route === "guest") {
    let category="", signature="", requestKey="", busy=false;
    $("requestRimariOpen").addEventListener("click",()=>{
      $("requestRimariPanel").hidden=false;
      $("requestRimariOpen").hidden=true;
      $("requestRimariOpen").setAttribute("aria-expanded","true");
      document.querySelector('[data-request-type]').focus({preventScroll:true});
    });
    document.querySelectorAll('[data-request-type]').forEach(button=>button.addEventListener("click",()=>{
      if(busy)return;
      category=button.dataset.requestType;
      document.querySelectorAll('[data-request-type]').forEach(other=>other.setAttribute("aria-pressed",String(other===button)));
      $("requestRimariFields").hidden=false;
      $("requestBusiness").focus();
    }));
    $("requestRimariForm").addEventListener("submit",async event=>{
      event.preventDefault();if(busy)return;
      const business=$("requestBusiness").value.trim(), city=$("requestCity").value.trim(), status=$("requestRimariStatus");
      if(!category||!business||!city){status.textContent="Please provide business name and city.";return;}
      busy=true;$("requestRimariSubmit").disabled=true;$("requestRimariSubmit").textContent="Sending…";status.textContent="";
      try {
        const eventId=TRACK.eventId!=="unassigned"?TRACK.eventId:(await api("/api/config")).id;
        const nextSignature=JSON.stringify([eventId,category,business,city]);
        if(signature!==nextSignature){signature=nextSignature;requestKey=crypto.randomUUID().replaceAll("-","");}
        await api("/api/stock-requests",{method:"POST",body:{event_id:eventId,category,business_name:business,city,submission_key:requestKey,website:$("requestWebsite").value}});
        $("requestRimariForm").hidden=true;
        status.textContent="Thanks! We’ll share your request with Rimari.";
        status.focus({preventScroll:true});
      } catch(error) {
        status.textContent=error.status===401?"Please reload and unlock the survey to send your request.":"Couldn’t send your request. Please try again.";
      } finally {busy=false;$("requestRimariSubmit").disabled=false;$("requestRimariSubmit").textContent="Send Request";}
    });
  }
  /* Draw a real, scannable QR code onto a canvas */
  function paintQR(canvas, text, scale, margin) {
    const q = qrcode(0, "M");
    q.addData(text, "Byte");
    q.make();
    const n = q.getModuleCount(),
      m = margin == null ? 2 : margin,
      sc = scale || 1,
      size = (n + m * 2) * sc;
    canvas.width = size;
    canvas.height = size;
    const x = canvas.getContext("2d");
    x.fillStyle = "#fff";
    x.fillRect(0, 0, size, size);
    x.fillStyle = "#000";
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (q.isDark(r, c)) x.fillRect((c + m) * sc, (r + m) * sc, sc, sc);
    return canvas;
  }
  if (route === "guest") {
    const dialog = document.createElement("dialog");
    dialog.className = "survey-share";
    dialog.id = "surveyShare";
    dialog.setAttribute("aria-labelledby", "surveyShareTitle");
    dialog.innerHTML = '<button type="button" class="survey-share-close" aria-label="Close survey sharing">×</button><h2 id="surveyShareTitle">Share a little Rimari.</h2><p>Scan to open this survey on another phone.</p><canvas id="surveyShareQR" role="img" aria-label="QR code for this survey"></canvas><a id="surveyShareLink"></a><div class="survey-share-actions"><button type="button" class="btn" id="surveyShareSave">Save QR Code</button><button type="button" class="btn ghost" id="surveyShareCopy">Copy Link</button></div><p id="surveyShareStatus" role="status"></p>';
    document.body.append(dialog);
    keepQRScreenAwake(dialog);
    const trigger = $("surveyShareTrigger");
    let shareLink = "";
    trigger.addEventListener("click", () => {
      // Share the active event, never guest answers or contact information.
      shareLink = TRACK.eventId ? eventLink({ id: TRACK.eventId, name: TRACK.eventName, date: TRACK.eventDate, venue: TRACK.eventVenue }) : SURVEY_BASE_DEFAULT;
      paintQR($("surveyShareQR"), shareLink, 6, 4);
      $("surveyShareLink").href = shareLink;
      $("surveyShareLink").textContent = TRACK.eventName || "Tequila Rimari survey";
      $("surveyShareStatus").textContent = "";
      dialog.showModal();
    });
    dialog.querySelector(".survey-share-close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } });
    $("surveyShareCopy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(shareLink); $("surveyShareStatus").textContent = "Link copied."; }
      catch { $("surveyShareStatus").textContent = "Touch and hold the survey link above to copy it."; }
    });
    $("surveyShareSave").addEventListener("click", async () => {
      try {
        const data = await new Promise(resolve => $("surveyShareQR").toBlob(resolve, "image/png"));
        if (!data) throw new Error("No image");
        await downloads.save({ filename: "rimari-survey-qr.png", data });
      } catch { $("surveyShareStatus").textContent = "Could not save the QR code. You can take a screenshot instead."; }
    });
  }
  let qrSignFile = null, signGeneration = 0;
  async function prepareQRSign(link) {
    if (route !== "card") return;
    const generation = ++signGeneration;
    const button = $("shareQRSign");
    button.disabled = true;
    try {
      const qr = paintQR(document.createElement("canvas"), link, 8, 4);
      const canvas = document.createElement("canvas");
      canvas.width = qr.width + 780;
      canvas.height = Math.max(500, qr.height + 96);
      const context = canvas.getContext("2d");
      context.fillStyle = "#0B0B0C";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const glow = context.createRadialGradient(canvas.width, canvas.height, 0, canvas.width, canvas.height, 600);
      glow.addColorStop(0, "#174b46"); glow.addColorStop(1, "#0B0B0C");
      context.fillStyle = glow; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(qr, 48, (canvas.height - qr.height) / 2);
      const x = qr.width + 100, center = canvas.height / 2;
      const logo = new Image();
      const ready = new Promise((resolve,reject) => { logo.onload=resolve;logo.onerror=reject; });
      logo.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 45 300 265">' + document.getElementById("mark").innerHTML.replaceAll("currentColor", "#DFA161") + '</svg>');
      await ready;
      context.drawImage(logo, x, center - 146, 64, 58);
      context.fillStyle = "#F5F5F7";
      context.font = '500 28px -apple-system, BlinkMacSystemFont, Arial, sans-serif';
      context.fillText("TEQUILA RIMARI", x + 82, center - 106);
      context.font = '700 54px -apple-system, BlinkMacSystemFont, Arial, sans-serif';
      context.fillText("We'd love your", x, center - 18);
      context.fillText("thoughts.", x, center + 46);
      context.fillStyle = "#b9b9bd";
      context.font = '400 28px -apple-system, BlinkMacSystemFont, Arial, sans-serif';
      context.fillText("Scan QR Code", x, center + 104);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("No sign image");
      if (generation !== signGeneration) return;
      qrSignFile = new File([blob], "rimari-qr-code.png", {type:"image/png"});
      button.disabled = false;
    } catch {
      if (generation === signGeneration) button.textContent = "Refresh To Share";
    }
  }
  if (route === "card") $("shareQRSign").addEventListener("click", async () => {
    if (!qrSignFile) return;
    try {
      if (navigator.share && navigator.canShare?.({files:[qrSignFile]})) {
        await navigator.share({files:[qrSignFile],title:"Tequila Rimari QR code"});
      } else {
        await downloads.save({filename:qrSignFile.name,data:qrSignFile});
        toast("QR code downloaded. Attach the image to share it.");
      }
    } catch (error) {
      if (error.name !== "AbortError") toast("Could not share. Try again or print the sign.");
    }
  });
  function drawCardQR(link) {
    try {
      paintQR(document.getElementById("qr"), link, 1, 2);
      prepareQRSign(link);
    } catch (_) {}
  }
  /* Table card QR: the survey link until an event is created */
  drawCardQR(
    TRACK.fromLink
      ? eventLink({
          id: TRACK.eventId,
          name: TRACK.eventName,
          date: TRACK.eventDate,
          venue: TRACK.eventVenue,
        })
      : SURVEY_BASE_DEFAULT,
  );
  let sub = null,
    docReady = false,
    writeChain = Promise.resolve();

  function slug(s) {
    return (
      (s || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 40) || "event"
    );
  }
  function newId() {
    return (
      crypto.randomUUID
        ? crypto.randomUUID()
        : String(Date.now()) + Math.random().toString(16).slice(2)
    ).replace(/[^a-zA-Z0-9]/g, "");
  }

  /* ---- Tracked links: every outbound link carries the event as a campaign ---- */
  function applyTracking() {
    document.querySelectorAll("#done a[data-track]").forEach((a) => {
      const base = a.dataset.base || a.getAttribute("href");
      a.dataset.base = base;
      if (!/^https?:/.test(base) || base.includes("maps.apple.com")) return;
      try {
        const u = new URL(base);
        u.searchParams.set("utm_source", "proofandmarket");
        u.searchParams.set("utm_medium", "tasting_qr");
        u.searchParams.set("utm_campaign", TRACK.eventId);
        u.searchParams.set("utm_content", a.dataset.track);
        a.href = u.toString();
      } catch (_) {}
    });
  }
  document.getElementById("done").addEventListener("click", (e) => {
    const t = e.target.closest("[data-track]");
    if (!t || !sub) return;
    sub.clicks[t.dataset.track] = (sub.clicks[t.dataset.track] || 0) + 1;
    sub.lastClickAt = new Date().toISOString();
    queueGuest(sub, true);
  });

  /* ---- Saving a guest's response (one document per signed-in viewer) ---- */
  function persist() {
    if (sub) queueGuest(sub);
  }
  function startSub() {
    sub = {
      rid: newId(),
      event: TRACK.eventId,
      eventName: TRACK.eventName,
      eventDate: TRACK.eventDate || "",
      eventVenue: TRACK.eventVenue || "",
      startedAt: new Date().toISOString(),
      name: state.name,
      email: state.email,
      phone: state.phone,
      marketingOptIn: !!document.getElementById("marketingOptIn")?.checked,
      venue: state.venue,
      answers: {},
      other: "",
      step: 1,
      completed: false,
      completedAt: null,
      clicks: {},
    };
    persist();
  }
  function saveProgress() {
    if (!sub) return;
    sub.answers = { ...state.answers };
    sub.other = state.other || "";
    sub.step = step + 1;
    persist();
  }
  function completeSub() {
    if (!sub) return;
    sub.answers = { ...state.answers };
    sub.other = state.other || "";
    sub.step = QUESTIONS.length + 1;
    sub.completed = true;
    sub.completedAt = new Date().toISOString();
    persist();
  }

  /* ================= Brand report ================= */
  let rpShowAll = false,
    rpReal = [],
    rpSample = false,
    rpSel = null,
    rpSelected = new Set(),
    rpSelInit = false,
    rpLinkedSelectionApplied = false,
    rpStatus = "loading",
    rpSearch = "";
  const $r = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  function showView(v) {
    if (route === "admin") {
      $r("report").hidden = false;
      renderReport();
    }
  }
  /* Sample data: generated in the browser, never saved */
  function sampleData() {
    let s = 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const pick = (opts, w) => {
      let t = w.reduce((a, b) => a + b, 0),
        x = r() * t;
      for (let i = 0; i < opts.length; i++) {
        x -= w[i];
        if (x <= 0) return opts[i];
      }
      return opts[opts.length - 1];
    };
    const out = [];
    const day = new Date();
    day.setHours(18, 0, 0, 0);
    for (let i = 1; i <= 42; i++) {
      const n = String(i).padStart(2, "0");
      const completed = r() < 0.83;
      const step = completed ? 6 : 1 + Math.floor(r() * 5);
      const a = {};
      if (step > 1)
        a.favorite_cocktail = pick(
          [
            "Margarita",
            "Paloma",
            "Ranch Water",
            "Tequila Sunrise",
            "Tequila Soda",
            "Old Fashioned",
            "Neat or sipping",
            "Other",
          ],
          [30, 18, 9, 3, 7, 6, 14, 3],
        );
      if (step > 2)
        a.favorite_expression = pick(
          ["Blanco", "Reposado", "Añejo", "Extra Añejo", "Cristalino"],
          [34, 38, 16, 5, 7],
        );
      if (step > 3)
        a.rimari_favorite = pick(
          ["Rimari Blanco", "Rimari Reposado", "Both equally"],
          [38, 46, 16],
        );
      if (step > 4)
        a.typical_price = pick(
          [
            "Under $30",
            "$30 to $49",
            "$50 to $79",
            "$80 to $119",
            "$120 or more",
          ],
          [6, 30, 40, 18, 6],
        );
      if (step > 5)
        a.favorite_place = pick(
          [
            "Social events",
            "Dinner tastings",
            "In-store tastings",
            "Cocktail-focused restaurants & bars",
          ],
          [26, 22, 18, 34],
        );
      const clicks = {};
      if (completed) {
        if (r() < 0.38) clicks.directions = 1;
        if (r() < 0.22) clicks.kenny18_site = 1;
        if (r() < 0.12) clicks.copy_address = 1;
        if (r() < 0.24) clicks.rimari_shop = 1;
        if (r() < 0.14) clicks.dram_bundle = 1;
        if (r() < 0.06) clicks.frootbat = 1;
        if (r() < 0.2) clicks.instagram = 1;
        if (r() < 0.06) clicks.facebook = 1;
      }
      const t = new Date(day.getTime() + i * 4.3 * 60000);
      out.push({
        rid: "sample" + n,
        event: "sample",
        eventName: "Sample tasting",
        startedAt: t.toISOString(),
        name: "Sample Guest " + n,
        email: "guest" + n + "@example.com",
        phone: r() < 0.4 ? "(404) 555 01" + n : "",
        venue: "",
        answers: a,
        other: "",
        step,
        completed,
        completedAt: completed
          ? new Date(t.getTime() + 70000).toISOString()
          : null,
        clicks,
      });
    }
    return out;
  }

  /* Data for the chosen event */
  function events(list) {
    const m = new Map();
    Object.values(REGISTRY).forEach((e) =>
      m.set(e.id, {
        id: e.id,
        name: e.name || "",
        date: e.date || "",
        venue: e.venue || "",
        url: e.url || "",
        last: e.createdAt || "",
      }),
    );
    list.forEach((x) => {
      const k = x.event || "unassigned";
      const c = m.get(k) || {
        id: k,
        name: "",
        date: "",
        venue: "",
        url: "",
        last: "",
      };
      if ((x.startedAt || "") > c.last) c.last = x.startedAt;
      if (!c.name && x.eventName) c.name = x.eventName;
      if (!c.date && x.eventDate) c.date = x.eventDate;
      if (!c.venue && x.eventVenue) c.venue = x.eventVenue;
      m.set(k, c);
    });
    return [...m.values()].sort((a, b) =>
      Number(a.id.startsWith("archive_"))-Number(b.id.startsWith("archive_")) || (b.last || "").localeCompare(a.last || ""),
    );
  }
  function currentList() {
    if (rpSample) return sampleData();
    const evs = events(rpReal);
    if(!rpLinkedSelectionApplied&&TRACK.fromLink&&evs.some(e=>e.id===TRACK.eventId)){rpSel=TRACK.eventId;rpLinkedSelectionApplied=true;}
    if (!rpSel || !evs.some((e) => e.id === rpSel))
      rpSel = evs.some((e) => e.id === TRACK.eventId)
        ? TRACK.eventId
        : evs[0] && evs[0].id;
    return rpReal.filter((x) => (x.event || "unassigned") === rpSel);
  }
  function hasBuy(x) {
    return BUY_TARGETS.some((t) => x.clicks && x.clicks[t]);
  }
  const SHORT = {
    "Cocktail-focused restaurants & bars": "Cocktail bars",
    "In-store tastings": "In store tastings",
  };
  function dist(list, key, order) {
    const c = {};
    let n = 0;
    list.forEach((x) => {
      let v = x.answers && x.answers[key];
      if (v && SHORT[v]) v = SHORT[v];
      if (v) {
        c[v] = (c[v] || 0) + 1;
        n++;
      }
    });
    let rows = (order || Object.keys(c)).map((k) => ({ k, v: c[k] || 0 }));
    if (!order) rows.sort((a, b) => b.v - a.v);
    return { rows, n };
  }
  function fmtDate(d) {
    if (!d) return "";
    const t = new Date(d + "T12:00:00");
    return isNaN(t)
      ? ""
      : t.toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        });
  }

  /* Charts */
  function barChart(rows, total, opts = {}) {
    const box = el("div", "bars");
    const max = Math.max(1, ...rows.map((r) => r.v));
    const top = Math.max(...rows.map((r) => r.v));
    if (!total) {
      box.append(el("div", "empty", "No answers yet."));
      return box;
    }
    rows.forEach((r) => {
      const row = el(
        "div",
        "bar" +
          (r.v === top && r.v > 0 && opts.highlight !== false ? " top" : ""),
      );
      const p = pct(r.v, total);
      row.dataset.tip = `<b>${esc(r.k)}</b>  ${r.v} ${r.v === 1 ? opts.unit1 || "guest" : opts.unit || "guests"}${opts.noPct ? "" : "  ·  " + p + "%"}`;
      row.append(el("span", "bl", r.k));
      const t = el("span", "bt");
      const f = el("span", "bf");
      f.style.width = "0%";
      t.append(f);
      row.append(t);
      const v = el("span", "bv");
      const b = el("b", null, String(r.v));
      v.append(b);
      if (!opts.noPct) v.append(document.createTextNode("  " + p + "%"));
      row.append(v);
      requestAnimationFrame(() => {
        f.style.width = (r.v / max) * 100 + "%";
      });
      box.append(row);
    });
    return box;
  }
  function esc(s) {
    return String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  }
  function card(title, sub, headline) {
    const c = el("div", "card");
    c.append(el("h3", null, title));
    if (sub) c.append(el("p", "sub", sub));
    if (headline) {
      const h = el("p", "headline");
      h.innerHTML = headline;
      c.insertBefore(h, c.querySelector(".sub"));
      c.querySelector("h3").style.cssText =
        "font-size:13px;font-weight:500;color:var(--muted);margin-bottom:6px";
    }
    return c;
  }

  function stockRequestCard(eventId) {
    const c=card("Rimari requests","Recent guest requests for sales follow-up.");
    c.classList.add("stock-request-card");
    if(stockRequestsError){c.append(el("p","empty","Requests couldn’t load. Tap Refresh to try again."));return c;}
    const rows=stockRequests.filter(row=>row.event_id===eventId), grouped=new Map();
    for(const row of rows){
      const key=JSON.stringify([row.category,row.business_name.trim().toLowerCase(),row.city.trim().toLowerCase()]);
      const entry=grouped.get(key)||{...row,count:0};entry.count++;grouped.set(key,entry);
    }
    if(!rows.length){c.append(el("p","empty","Guest requests for bars, restaurants, and liquor stores will appear here."));return c;}
    const list=el("ul","stock-request-list");
    for(const row of [...grouped.values()].sort((a,b)=>b.count-a.count)){
      const item=el("li"), info=el("div");
      info.append(el("strong",null,row.business_name),el("span",null,row.city+" · "+REQUEST_LABELS[row.category]));
      item.append(info,el("span","tag",row.count+" "+(row.count===1?"request":"requests")));list.append(item);
    }
    c.append(list);return c;
  }

  let reportTools;
  let salesUI = null,commsUI=null;
  /* Main render */
  function renderReport() {
    if ($r("report").hidden) return;
    const body = $r("rpBody");
    body.innerHTML = "";
    const canSeeReal = DB && IS_ADMIN;
    $r("rpEditBtn").hidden = !CAN_MANAGE || !canSeeReal || rpSample;
    $r("rpCsvBtn").hidden = !CAN_DL;
    $r("rpPresentBtn").hidden = true;

    const banner = $r("rpBanner");
    if (rpSample) {
      banner.hidden = false;
      $r("rpBannerText").innerHTML =
        "<b>Sample data.</b> These guests are made up so you can see how the report reads. Nothing here is from a real event.";
    } else banner.hidden = true;

    // Header
    const evs = events(rpReal);
    const sel = $r("rpEvent");
    sel.hidden = rpSample || evs.length < 2;
    $r("rpEventPicker").hidden = sel.hidden;
    if (!sel.hidden) {
      sel.innerHTML = "";
      evs.forEach((e) => {
        const o = el("option", null, e.name || "Untitled event");
        o.value = e.id;
        sel.append(o);
      });
    }

    if (!rpSample && !canSeeReal) {
      $r("rpTitle").textContent = "Tasting results";
      $r("rpMeta").textContent = "";
      const n = el("div", "notice");
      n.append(
        el(
          "h3",
          null,
          DB
            ? "Results are private to the brand"
            : "Results appear here after the event",
        ),
      );
      n.append(
        el(
          "p",
          null,
          DB
            ? "Only the owner and editors of this page can see guest names, emails and answers."
            : "Open this page from your Claude account to see live results. You can preview the full report with sample data now.",
        ),
      );
      const b = el("button", "btn send", "Preview With Sample Data");
      b.type = "button";
      b.addEventListener("click", () => {
        rpSample = true;
        rpSelInit = false;
        renderReport();
      });
      n.append(b);
      body.append(n);
      return;
    }

    const list = currentList();
    if (!sel.hidden) sel.value = rpSel;
    const isCurrent = !rpSample && rpSel === TRACK.eventId;
    const evRec = evs.find((e) => e.id === rpSel) || {};
    const evMeta = rpSample
      ? { name: "Sample tasting", date: "", venue: "Kenny 18 Bottle Shop" }
      : {
          id: rpSel,
          url: evRec.url || "",
          name:
            evRec.name ||
            (isCurrent ? TRACK.eventName : "") ||
            (rpStatus === "ready" && !list.length
              ? TRACK.eventName || "Your next tasting"
              : "Untitled event"),
          date: evRec.date || (isCurrent ? TRACK.eventDate : ""),
          venue: evRec.venue || (isCurrent ? TRACK.eventVenue : ""),
        };
    LAST_META = evMeta;
    if(route === "admin" && !rpSample) {
      salesUI ||= salesDashboard({repId:session?.rep?.id||null,report:$r("report"),body,canManage:CAN_MANAGE,qr:paintQR,surveyLink:eventLink,presentEvent:openDeck});
      salesUI.update(evMeta,list);
      commsUI ||= guestCommunications($r("report"), {readOnly:!CAN_MANAGE});
      commsUI.update(evMeta);
      if(CAN_MANAGE){reportTools ||= reportManagement($r("report"));reportTools.update(evMeta);}
      const shareNav=host.querySelector('.admin-nav a[href="/admin/card"]');
      if(shareNav){shareNav.textContent='Create QR Code';shareNav.onclick=e=>{e.preventDefault();salesUI.chooseQR();};}
    }
    $r("rpTitle").textContent = evMeta.name;
    const metaBits = [eventSubtitle(evMeta)].filter(Boolean);
    $r("rpMeta").textContent = metaBits.length
      ? metaBits.join("  ·  ")
      : rpSample
        ? "Tequila Rimari Blanco and Reposado"
        : "";

    if (rpStatus === "loading" && !rpSample) {
      const loading=el("div","notice");
      loading.append(el("p",null,"Loading results…"));
      body.append(loading);
      return;
    }
    if (rpStatus === "error" && !rpSample) {
      const n = el("div", "notice");
      n.append(el("h3", null, "Results can't be reached right now"));
      n.append(
        el(
          "p",
          null,
          "Check your connection. The report updates on its own once it reconnects.",
        ),
      );
      body.append(n);
      return;
    }
    if (!list.length) {
      const n = el("div", "notice");
      n.append(el("h3", null, "No guests yet"));
      n.append(
        el(
          "p",
          null,
          "As guests finish the survey, their answers and clicks show up here live. Set the event name first so results are filed under it.",
        ),
      );
      const row = el("div", "btnrow");
      row.style.justifyContent = "center";
      const b1 = el("button", "btn send", "Set Up The Event");
      b1.type = "button";
      b1.addEventListener("click", openEdit);
      if (CAN_MANAGE) row.append(b1);
      n.append(row);
      body.append(n);
      if (evMeta.id && evMeta.id !== "unassigned") {
        n.querySelector("h3").textContent = "Ready for guests";
        n.querySelector("p").textContent =
          "Show the QR code from Rep Home. Every guest who scans it is filed under this event, and results show up here live.";
        b1.textContent = "Edit Event";
        body.append(stockRequestCard(evMeta.id));
        if (CAN_MANAGE) body.append(qrCard(evMeta));
      }
      return;
    }

    $r("rpPresentBtn").hidden = false;
    const guests = list.length,
      done = list.filter((x) => x.completed),
      buyers = list.filter(hasBuy);
    const emails = [
      ...new Set(
        list.map((x) => (x.email || x.email_key || "").toLowerCase()).filter(Boolean),
      ),
    ];
    if (!rpSelInit) {
      rpSelected = new Set(list.filter((x) => x.email).map((x) => x.rid));
      rpSelInit = true;
    }

    // KPI tiles
    const k = el("div", "kpis");
    [
      ["Guests", guests, "shared their details"],
      ["Finished", done.length, pct(done.length, guests) + "% completion rate"],
      ["Emails collected", emails.length, "ready for a follow up"],
      [
        "Clicked to buy",
        buyers.length,
        pct(buyers.length, done.length || guests) + "% of guests who finished",
      ],
    ].forEach(([l, v, s]) => {
      const t = el("div", "kpi");
      t.append(el("div", "l", l), el("div", "v", String(v)), el("div", "s", s));
      k.append(t);
    });
    body.append(k);

    // Funnel + Rimari pick
    const g1 = el("div", "rgrid");
    const fc = card(
      "Guest journey",
      "From sharing details to clicking a place to buy.",
    );
    const fn = el("div", "funnel");
    [
      ["Shared details", guests],
      ["Finished survey", done.length],
      ["Clicked to buy", buyers.length],
    ].forEach(([t, v]) => {
      const s = el("div", "fstep");
      const ff = el("div", "ff");
      ff.style.height = "0%";
      s.append(ff);
      s.append(
        el("div", "n", String(v)),
        el("div", "t", t),
        el("div", "p", pct(v, guests) + "% of guests"),
      );
      s.dataset.tip = `<b>${t}</b>  ${v} of ${guests} guests`;
      requestAnimationFrame(() => {
        ff.style.height = pct(v, guests) + "%";
      });
      fn.append(s);
    });
    fc.append(fn);
    g1.append(fc);

    const pickD = dist(list, "rimari_favorite", [
      "Rimari Blanco",
      "Rimari Reposado",
      "Both equally",
    ]);
    const win = [...pickD.rows].sort((a, b) => b.v - a.v);
    let pickHead = "No picks yet";
    if (pickD.n) {
      pickHead =
        win[0].v === win[1].v
          ? "It was a tie tonight"
          : `<em>${esc(win[0].k)}</em> won the night`;
    }
    const pc = card(
      "Favorite Rimari",
      pickD.n
        ? `${pct(win[0].v, pickD.n)}% of ${pickD.n} guest${pickD.n===1?"":"s"} who answered`
        : "From question 3",
      pickHead,
    );
    pc.append(barChart(pickD.rows, pickD.n));
    g1.append(pc);
    body.append(g1);
    const brandMetrics=el('div','rgrid');
    for(const key of ['first_time_rimari','purchase_intent']){
      const q=QUESTIONS.find(q=>q.key===key),d=dist(list,key,q.options.map(o=>o.v));
      const count=d.rows.filter(r=>key==='first_time_rimari'?r.k==='First time tonight':['Definitely','Probably'].includes(r.k)).reduce((n,r)=>n+r.v,0);
      const c=card(q.label,d.n?`${d.n} answer${d.n===1?'':'s'}`:'No answers yet',d.n?`${pct(count,d.n)}% ${key==='first_time_rimari'?'were new to Rimari':'likely to buy'}`:'No answers yet');
      c.append(barChart(d.rows,d.n));brandMetrics.append(c);
    }
    body.append(brandMetrics);

    // Price + where they clicked
    const g2 = el("div", "rgrid");
    const priceD = dist(list, "typical_price", [
      "Under $30",
      "$30 to $49",
      "$50 to $79",
      "$80 to $119",
      "$120 or more",
    ]);
    const pTop = [...priceD.rows].sort((a, b) => b.v - a.v)[0];
    const prc = card(
      "Typical bottle price",
      priceD.n
        ? `What ${priceD.n} guest${priceD.n===1?"":"s"} usually ${priceD.n===1?"pays":"pay"} for a 750 ml bottle`
        : "From question 4",
      priceD.n ? (priceD.rows.filter(r=>r.v>0&&r.v===pTop.v).length>1?"It was a tie tonight":`Most pay <em>${esc(pTop.k)}</em>`) : "No answers yet",
    );
    prc.append(barChart(priceD.rows, priceD.n));
    g2.append(prc);

    const linkRows = Object.keys(TARGET_LABEL)
      .map((t) => ({
        k: TARGET_LABEL[t],
        v: list.filter((x) => x.clicks && x.clicks[t]).length,
      }))
      .filter((r) => r.v > 0)
      .sort((a, b) => b.v - a.v);
    const storeN = list.filter(
      (x) =>
        x.clicks &&
        (x.clicks.directions || x.clicks.kenny18_site || x.clicks.copy_address),
    ).length;
    const onlineN = list.filter(
      (x) =>
        x.clicks &&
        (x.clicks.rimari_shop || x.clicks.dram_bundle || x.clicks.frootbat),
    ).length;
    const lc = card(
      "Where guests went next",
      "Guests who tapped each link on the thank you page",
      buyers.length
        ? `<em>${storeN}</em> headed to Kenny 18, <em>${onlineN}</em> shopped online`
        : "No link taps yet",
    );
    lc.append(
      linkRows.length
        ? barChart(linkRows, done.length || guests, { noPct: false })
        : el("div", "empty", "Taps on store and shop links will show here."),
    );
    g2.append(lc);
    body.append(g2);

    // Preferences
    const g3 = el("div", "rgrid three");
    const ck = dist(list, "favorite_cocktail");
    const ex = dist(list, "favorite_expression");
    const pl = dist(list, "favorite_place");
    [
      ["Favorite cocktail", ck],
      ["Favorite expression", ex],
      ["Favorite place to drink", pl],
    ].forEach(([t, d]) => {
      const leaders=d.rows.filter(r=>r.v>0&&r.v===Math.max(...d.rows.map(x=>x.v)));
      const c = card(t, d.n ? `${d.n} answer${d.n===1?"":"s"}` : "No answers yet",leaders.length>1?"It was a tie tonight":leaders.length?esc(leaders[0].k):"");
      c.append(barChart(d.rows.slice(0, 5), d.n));
      g3.append(c);
    });
    body.append(g3);

    if(!rpSample) body.append(stockRequestCard(evMeta.id));

    // Guests + follow up
    // Guest contacts and follow-up now live in the shared Rep Access panel.
    if (!rpSample && evMeta.id && evMeta.id !== "unassigned")
      if (CAN_MANAGE) body.append(qrCard(evMeta));
  }

  function guestCard(list) {
    const c = card(
      "Guests",
      "Everyone who shared their details. Uncheck anyone you don't want to email.",
    );
    const tools = el("div", "gtools");
    const s = el("input", "search");
    s.type = "search";
    s.placeholder = "Search name or email";
    s.value = rpSearch;
    s.setAttribute("aria-label", "Search guests");
    const cnt = el("span", "tag");
    tools.append(s, cnt);
    c.append(tools);
    const wrap = el("div", "tablewrap");
    const tb = el("table", "guests");
    tb.innerHTML =
      '<thead><tr><th><input type="checkbox" aria-label="Select all guests" id="gAll"></th><th>Name</th><th class="c-email">Email</th><th class="c-phone">Phone</th><th class="c-pick">Rimari pick</th><th>Status</th><th class="c-buy">Clicked to buy</th></tr></thead>';
    const tbody = el("tbody");
    tb.append(tbody);
    wrap.append(tb);
    c.append(wrap);
    const more = el("button", "chip more");
    more.type = "button";
    more.addEventListener("click", () => {
      rpShowAll = !rpShowAll;
      draw();
    });
    c.append(more);
    const sorted = [...list].sort((a, b) =>
      (b.startedAt || "").localeCompare(a.startedAt || ""),
    );
    function draw() {
      tbody.innerHTML = "";
      const q = rpSearch.toLowerCase();
      const rows = sorted.filter(
        (x) =>
          !q ||
          (x.name || "").toLowerCase().includes(q) ||
          (x.email || "").toLowerCase().includes(q),
      );
      const shown = rpShowAll || q ? rows : rows.slice(0, 8);
      more.hidden = !!q || rows.length <= 8;
      more.textContent = rpShowAll
        ? "Show Fewer"
        : "Show All " + rows.length + " Guests";
      shown.forEach((x) => {
        const tr = el("tr");
        const td0 = el("td");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = rpSelected.has(x.rid);
        cb.disabled = !x.email;
        cb.setAttribute(
          "aria-label",
          "Include " + (x.name || "guest") + " in the follow up",
        );
        cb.addEventListener("change", () => {
          cb.checked ? rpSelected.add(x.rid) : rpSelected.delete(x.rid);
          syncAll();
          updateFollow();
        });
        td0.append(cb);
        const pick = (x.answers && x.answers.rimari_favorite) || "";
        const nmTd = el("td", "nm", x.name || "Guest");
        nmTd.append(el("div", "em-sub", x.email || ""));
        tr.append(
          td0,
          nmTd,
          el("td", "mu c-email", x.email || ""),
          el("td", "mu c-phone", x.phone || ""),
          el("td", "c-pick", pick.replace("Rimari ", "")),
        );
        const st = el("td");
        st.append(
          el(
            "span",
            "tag" + (x.completed ? " yes" : ""),
            x.completed
              ? "Finished"
              : "Stopped at Q" + Math.min(5, Math.max(1, x.step || 1)),
          ),
        );
        tr.append(st);
        const by = el("td", "c-buy");
        by.append(
          el(
            "span",
            "tag" + (hasBuy(x) ? " yes" : ""),
            hasBuy(x) ? "Yes" : "No",
          ),
        );
        tr.append(by);
        tbody.append(tr);
      });
      cnt.textContent = rows.length + " of " + list.length;
      syncAll();
    }
    function syncAll() {
      const all = tb.querySelector("#gAll");
      const withEmail = list.filter((x) => x.email);
      const n = withEmail.filter((x) => rpSelected.has(x.rid)).length;
      all.checked = n === withEmail.length && n > 0;
      all.indeterminate = n > 0 && n < withEmail.length;
    }
    tb.querySelector("#gAll").addEventListener("change", (e) => {
      list.forEach((x) => {
        if (x.email)
          e.target.checked ? rpSelected.add(x.rid) : rpSelected.delete(x.rid);
      });
      draw();
      updateFollow();
    });
    s.addEventListener("input", () => {
      rpSearch = s.value;
      draw();
    });
    draw();
    return c;
  }

  /* Follow up email */
  let fuState = { subject: null, body: null },
    fuList = [],
    fuEvent = null;
  function defaultBody(ev) {
    const at = ev.venue ? " at " + ev.venue : "";
    return (
      "Hi there,\n\n" +
      "Thank you for joining us for a pour of Tequila Rimari" +
      at +
      ". It was great sharing our Blanco and Reposado with you.\n\n" +
      "Want to take a bottle home? Kenny 18 Bottle Shop in Atlanta carries both:\nkenny18.com\n1989 Hosea L Williams Dr SE, Suite C, Atlanta\n\n" +
      "Prefer delivery? Order from the Rimari Shop:\nshop.tequilarimari.com\n\n" +
      "Try this at home, the Rimari Paloma: 2 oz Rimari Blanco, half an ounce of fresh lime juice and a pinch of salt over ice, topped with grapefruit soda.\n\n" +
      "Cheers,\nThe Tequila Rimari team\nInstagram: @TequilaRimari"
    );
  }
  function trackUrl(base, content) {
    try {
      const u = new URL(base);
      u.searchParams.set("utm_source", "proofandmarket");
      u.searchParams.set("utm_medium", "email");
      u.searchParams.set(
        "utm_campaign",
        rpSample ? "sample" : rpSel || TRACK.eventId,
      );
      u.searchParams.set("utm_content", content);
      return u.toString();
    } catch (_) {
      return base;
    }
  }
  function recipients() {
    return [
      ...new Set(
        fuList
          .filter((x) => x.email && rpSelected.has(x.rid))
          .map((x) => x.email.trim()),
      ),
    ];
  }
  function followCard(list, ev) {
    fuList = list;
    fuEvent = ev;
    if (fuState.subject === null)
      fuState.subject = "Thank you for tasting Tequila Rimari";
    if (fuState.body === null) fuState.body = defaultBody(ev);
    const c = el("div", "card");
    c.style.marginBottom = "14px";
    const g = el("div", "fu");
    const left = el("div");
    left.append(el("h3", null, "Send a thank you"));
    const big = el("div", "big");
    big.id = "fuCount";
    left.append(big);
    const p = el("p");
    p.id = "fuWho";
    left.append(p);
    const row = el("div", "btnrow");
    const send = el("a", "btn send");
    send.id = "fuSend";
    send.target = "_blank";
    send.rel = "noopener";
    send.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg><span>Send Thank You Email</span>';
    send.addEventListener("click", (e) => {
      if (rpSample) {
        e.preventDefault();
        toast("Sample guests use example.com addresses, so nothing was sent");
      }
    });
    const copy = el("button", "btn ghost", "Copy Emails");
    copy.type = "button";
    copy.addEventListener("click", () => {
      const t = recipients().join(", ");
      if (!t) return;
      const ok = () => toast("Copied " + recipients().length + " emails");
      try {
        navigator.clipboard
          .writeText(t)
          .then(ok, () => toast("Copy blocked by the browser"));
      } catch (_) {
        toast("Copy blocked by the browser");
      }
    });
    row.append(send, copy);
    left.append(row);
    const h = el("p", "hint2");
    h.id = "fuHint";
    h.textContent =
      "Opens your mail app with every guest in BCC, so nobody sees anyone else's address. Review, then press send.";
    left.append(h);
    const right = el("div", "mail");
    const r1 = el("div", "mrow");
    const l1 = el("label", null, "Subject");
    l1.htmlFor = "fuSubj";
    const i1 = el("input");
    i1.id = "fuSubj";
    i1.value = fuState.subject;
    r1.append(l1, i1);
    const ta = el("textarea");
    ta.id = "fuBody";
    ta.value = fuState.body;
    ta.setAttribute("aria-label", "Email message");
    i1.addEventListener("input", () => {
      fuState.subject = i1.value;
      updateFollow();
    });
    ta.addEventListener("input", () => {
      fuState.body = ta.value;
      updateFollow();
    });
    right.append(r1, ta);
    g.append(left, right);
    c.append(g);
    requestAnimationFrame(updateFollow);
    return c;
  }
  function updateFollow() {
    const send = $r("fuSend");
    if (!send) return;
    const to = recipients();
    $r("fuCount").textContent = to.length;
    $r("fuWho").textContent =
      to.length === 1
        ? "guest will get your thank you note."
        : "guests will get your thank you note.";
    const href =
      "mailto:?bcc=" +
      encodeURIComponent(to.join(",")) +
      "&subject=" +
      encodeURIComponent(fuState.subject || "") +
      "&body=" +
      encodeURIComponent(fuState.body || "");
    send.href = href;
    send.setAttribute("aria-disabled", to.length ? "false" : "true");
    const long = href.length > 1900;
    $r("fuHint").textContent = long
      ? "That's a long list for one email link, and some mail apps cut it off. If your draft opens without everyone, use Copy Emails and paste them into BCC."
      : "Opens your mail app with every guest in BCC, so nobody sees anyone else's address. Review, then press send.";
  }

  /* ================= Presentation mode: a two slide leadership recap ================= */
  let LAST_META = null;
  const DECK_CSS = `
.dk-slide{width:1280px;height:720px;box-sizing:border-box;background:#fff;color:#1D1D1F;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Inter","Helvetica Neue",sans-serif;-webkit-font-smoothing:antialiased;padding:64px 72px;position:relative;overflow:hidden;display:flex;flex-direction:column;letter-spacing:-.01em}
.dk-slide *{box-sizing:border-box}
.dk-sales-summary .sales-hero{margin-top:20px}
.dk-sales-summary .sales-hero .h{margin-bottom:8px}
.dk-sales-summary .sales-hero>p{margin:0 0 12px}
.dk-sales-summary .dk-stats{grid-template-columns:repeat(auto-fit,minmax(0,1fr));margin-top:16px}
.dk-sales-summary .dk-stat .v{font-size:48px}
.dk-sales-summary .dk-stat .sales-top-seller{font-size:30px;line-height:1.15}
.dk-sales-summary .sales-insight{font-size:17px;margin:12px 0 0}
.dk-top{display:flex;justify-content:space-between;align-items:flex-start}
.dk-eyebrow{font-size:15px;font-weight:600;color:#B97A3E;letter-spacing:0}
.dk-brand{display:flex;flex-direction:column;align-items:center;gap:10px;flex-shrink:0;min-width:160px;font-size:13px;font-weight:600;letter-spacing:.16em;color:#6E6E73}\n.dk-brand-mark{display:block;width:64px;height:58px;color:#B97A3E}
.dk-title{font-size:56px;font-weight:700;letter-spacing:-.035em;line-height:1.02;margin:10px 0 8px}
.dk-meta{font-size:19px;color:#6E6E73}
.dk-sample{position:absolute;top:0;left:0;right:0;background:#F7EBDD;color:#1D1D1F;font-size:13px;font-weight:500;text-align:center;padding:6px}
.dk-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:40px}
.dk-stat{background:#F5F5F7;border-radius:22px;padding:22px 24px}
.dk-stat .l{font-size:15px;font-weight:500;color:#6E6E73}
.dk-stat .v{font-size:64px;font-weight:700;letter-spacing:-.04em;line-height:1.05;margin-top:6px;font-variant-numeric:tabular-nums}
.dk-stat .s{font-size:15px;color:#6E6E73}
.dk-row{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px;flex:1;min-height:0}
.dk-card{background:#F5F5F7;border-radius:22px;padding:24px 26px;display:flex;flex-direction:column}
.dk-card .k{font-size:14px;font-weight:500;color:#6E6E73}
.dk-card .h{font-size:30px;font-weight:700;letter-spacing:-.025em;line-height:1.1;margin:6px 0 16px}
.dk-card>p{margin:0 0 12px;font-size:15px}
.dk-card .h em{font-style:normal;color:#00848E}
.dk-bars{display:flex;flex-direction:column;gap:11px;margin-top:12px}
.dk-bar{display:grid;grid-template-columns:150px 1fr 74px;gap:14px;align-items:center;font-size:16px}
.dk-bar .t{display:block;height:12px;background:#E5E5EA;border-radius:6px;overflow:hidden}
.dk-bar .f{display:block;height:100%;background:#00848E;border-radius:0 6px 6px 0}
.dk-bar .n{text-align:right;color:#6E6E73;font-variant-numeric:tabular-nums}
.dk-bar .n b{color:#1D1D1F}
.dk-bar.top .lb{font-weight:600}
.dk-ins{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:26px}
.dk-in{background:#F5F5F7;border-radius:22px;padding:18px 24px}
.dk-in .k{font-size:14px;font-weight:500;color:#6E6E73}
.dk-in .h{font-size:27px;font-weight:700;letter-spacing:-.022em;line-height:1.12;margin-top:6px}
.dk-in .h em{font-style:normal;color:#00848E}
.dk-in .s{font-size:15px;color:#6E6E73;margin-top:6px}
.dk-next{margin-top:14px;background:#0B0B0C;color:#F5F5F7;border-radius:22px;padding:24px 28px;flex:1;min-height:0}
.dk-next .k{font-size:14px;font-weight:600;color:#DFA161}
.dk-next ol{margin:12px 0 0;padding:0;list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:12px 36px;counter-reset:n}
.dk-next li{counter-increment:n;display:grid;grid-template-columns:30px 1fr;gap:10px;font-size:16px;line-height:1.35}
.dk-next li::before{content:counter(n);width:26px;height:26px;border-radius:50%;background:#38C5B5;color:#00262A;font-size:14px;font-weight:700;display:grid;place-items:center;margin-top:1px}
.dk-foot{position:absolute;left:72px;right:72px;bottom:26px;display:flex;justify-content:space-between;font-size:12.5px;color:#8E8E93}
`;

  function deckData(list) {
    const guests = list.length,
      done = list.filter((x) => x.completed),
      buyers = list.filter(hasBuy);
    const emails = [
      ...new Set(
        list.map((x) => (x.email || x.email_key || "").toLowerCase()).filter(Boolean),
      ),
    ].length;
    const pick = dist(list, "rimari_favorite", [
      "Rimari Blanco",
      "Rimari Reposado",
      "Both equally",
    ]);
    const price = dist(list, "typical_price", [
      "Under $30",
      "$30 to $49",
      "$50 to $79",
      "$80 to $119",
      "$120 or more",
    ]);
    const ck = dist(list, "favorite_cocktail"),
      ex = dist(list, "favorite_expression"),
      pl = dist(list, "favorite_place");
    const storeN = list.filter(
      (x) =>
        x.clicks &&
        (x.clicks.directions || x.clicks.kenny18_site || x.clicks.copy_address),
    ).length;
    const onlineN = list.filter(
      (x) =>
        x.clicks &&
        (x.clicks.rimari_shop || x.clicks.dram_bundle || x.clicks.frootbat),
    ).length;
    const top = (d) => {
      const r = [...d.rows].sort((a, b) => b.v - a.v);
      return {
        first: r[0] || { k: "", v: 0 },
        second: r[1] || { k: "", v: 0 },
        n: d.n,
      };
    };
    return {
      guests,
      done: done.length,
      buyers: buyers.length,
      emails,
      pick,
      price,
      ck: top(ck),
      ex: top(ex),
      pl: top(pl),
      pr: top(price),
      pk: top(pick),
      storeN,
      onlineN,
    };
  }

  function deckHTML(list, ev, sample) {
    const D = deckData(list);
    const e = esc;
    const slideBrand = '<div class="dk-brand"><svg class="dk-brand-mark" viewBox="40 45 300 265" aria-hidden="true">' + document.getElementById("mark").innerHTML + '</svg><span>TEQUILA RIMARI</span></div>';
    const when = eventSubtitle(ev);
    const bars = (rows, total) => {
      const max = Math.max(1, ...rows.map((r) => r.v)),
        tv = Math.max(...rows.map((r) => r.v));
      return (
        '<div class="dk-bars">' +
        rows
          .map(
            (r) =>
              `<div class="dk-bar${r.v === tv && r.v > 0 ? " top" : ""}"><span class="lb">${e(r.k)}</span><span class="t"><span class="f" style="width:${((r.v / max) * 100).toFixed(1)}%"></span></span><span class="n"><b>${r.v}</b>  ${pct(r.v, total)}%</span></div>`,
          )
          .join("") +
        "</div>"
      );
    };
    const tie = D.pk.first.v === D.pk.second.v;
    const pickHead = !D.pick.n
      ? "No picks yet"
      : tie
        ? "A tie between Blanco and Reposado"
        : `<em>${e(D.pk.first.k)}</em> won the night`;
    const journey = [
      { k: "Shared details", v: D.guests },
      { k: "Finished survey", v: D.done },
      { k: "Clicked to buy", v: D.buyers },
    ];
    const samp = sample
      ? '<div class="dk-sample">Sample data for preview. Not from a real event.</div>'
      : "";
    const foot = (n) =>
      `<div class="dk-foot"><span>Tequila Rimari  ·  Tasting survey by Proof+Market</span><span>${n} of 2</span></div>`;

    // Next steps, written from the data
    const steps = [];
    if (D.emails)
      steps.push(
        `Follow up with your ${D.emails} guest${D.emails===1?"":"s"} this week while the tasting is fresh.`,
      );
    if (D.pick.n)
      steps.push(
        tie
          ? "Pour Blanco and Reposado side by side again. Guests split evenly."
          : `Lead with ${D.pk.first.k} at the next tasting. ${pct(D.pk.first.v, D.pick.n)}% picked it.`,
      );
    if (D.storeN || D.onlineN)
      steps.push(
        D.storeN >= D.onlineN
          ? `Share these results with ${ev.venue || "the retailer"} to win shelf space and a repeat tasting. ${D.storeN} guest${D.storeN===1?"":"s"} looked them up.`
          : `Promote online ordering in follow ups. ${D.onlineN} guest${D.onlineN===1?"":"s"} went straight to an online shop.`,
      );
    if (D.ck.n && D.ck.first.k)
      steps.push(
        `Feature a ${D.ck.first.k} made with Rimari at the next event. It was the top cocktail.`,
      );
    if (steps.length < 4 && D.pl.n && D.pl.first.k)
      steps.push(
        `Book the next activation where guests like to drink: ${SHORT[D.pl.first.k] || D.pl.first.k}.`,
      );

    const s1 = `<section class="dk-slide">${samp}
    <div class="dk-top"><div><div class="dk-eyebrow">Event recap</div><div class="dk-title">${e(ev.name || "Tasting results")}</div><div class="dk-meta">${e(when || "Tequila Rimari Blanco and Reposado")}</div></div>${slideBrand}</div>
    <div class="dk-stats">
      <div class="dk-stat"><div class="l">Guests reached</div><div class="v">${D.guests}</div><div class="s">shared their details</div></div>
      <div class="dk-stat"><div class="l">Finished the survey</div><div class="v">${pct(D.done, D.guests)}%</div><div class="s">${D.done} of ${D.guests} guest${D.guests===1?"":"s"}</div></div>
      <div class="dk-stat"><div class="l">Emails collected</div><div class="v">${D.emails}</div><div class="s">opted in for follow up</div></div>
      <div class="dk-stat"><div class="l">Clicked to buy</div><div class="v">${pct(D.buyers, D.guests)}%</div><div class="s">${D.buyers} guest${D.buyers===1?"":"s"} looked to purchase</div></div>
    </div>
    <div class="dk-row">
      <div class="dk-card"><div class="k">Favorite Rimari</div><div class="h">${pickHead}</div>${bars(D.pick.rows, D.pick.n)}</div>
      <div class="dk-card"><div class="k">Guest journey</div><div class="h"><em>${D.storeN}</em> headed to the store, <em>${D.onlineN}</em> shopped online</div>${bars(journey, D.guests)}</div>
    </div>${foot(1)}</section>`;

    const s2 = `<section class="dk-slide">${samp}
    <div class="dk-top"><div><div class="dk-eyebrow">What we learned</div><div class="dk-title" style="font-size:44px;margin-bottom:0">What guests told us</div></div>${slideBrand}</div>
    <div class="dk-ins">
      <div class="dk-in"><div class="k">Price they pay today</div><div class="h">Most pay <em>${e(D.pr.first.k || "n/a")}</em></div><div class="s">${D.pr.n ? pct(D.pr.first.v, D.pr.n) + "% of " + D.pr.n + (D.pr.n===1?" guest":" guests") + ", per 750 ml bottle" : "No answers yet"}</div></div>
      <div class="dk-in"><div class="k">Favorite cocktail</div><div class="h"><em>${e(D.ck.first.k || "n/a")}</em></div><div class="s">${D.ck.n ? pct(D.ck.first.v, D.ck.n) + "% of " + D.ck.n + (D.ck.n===1?" guest":" guests") + (pct(D.ck.second.v,D.ck.n)>0?". Next: " + e(D.ck.second.k) + " at " + pct(D.ck.second.v, D.ck.n) + "%":"") : "No answers yet"}</div></div>
      <div class="dk-in"><div class="k">Favorite expression</div><div class="h"><em>${e(D.ex.first.k || "n/a")}</em></div><div class="s">${D.ex.n ? pct(D.ex.first.v, D.ex.n) + "% of " + D.ex.n + (D.ex.n===1?" guest":" guests") + ", any brand" : "No answers yet"}</div></div>
      <div class="dk-in"><div class="k">Where they like to drink</div><div class="h"><em>${e(SHORT[D.pl.first.k] || D.pl.first.k || "n/a")}</em></div><div class="s">${D.pl.n ? pct(D.pl.first.v, D.pl.n) + "% chose it first" : "No answers yet"}</div></div>
    </div>
    <div class="dk-next"><div class="k">Recommended next steps</div><ol>${steps
      .slice(0, 4)
      .map((t) => "<li><span>" + e(t) + "</span></li>")
      .join("")}</ol></div>
    ${foot(2)}</section>`;
    const metricCards=['first_time_rimari','purchase_intent'].map(key=>{
      const q=QUESTIONS.find(q=>q.key===key),d=dist(list,key,q.options.map(o=>o.v));
      const count=d.rows.filter(r=>key==='first_time_rimari'?r.k==='First time tonight':['Definitely','Probably'].includes(r.k)).reduce((n,r)=>n+r.v,0);
      return `<div class="dk-card"><div class="k">${e(q.label)}</div><div class="h">${d.n?pct(count,d.n)+'% '+(key==='first_time_rimari'?'were new to Rimari':'likely to buy'):'No answers yet'}</div><p>${d.n} answer${d.n===1?'':'s'}</p>${bars(d.rows,d.n)}</div>`;
    }).join('');
    const brandSlide=`<section class="dk-slide">${samp}<div class="dk-top"><div><div class="dk-eyebrow">Brand impact</div><div class="dk-title">New fans. Future purchases.</div></div>${slideBrand}</div><div class="dk-row">${metricCards}</div>${foot(2)}</section>`;
    return [s1,brandSlide,s2];
  }

  /* Overlay */
  let deckIdx = 0,
    deckSlides = [],
    deckMeta = null,
    deckSample = false,
    deckKind = "customer_feedback";
  let deckPDF=null,pdfGeneration=0;
  function openDeck(extraSlides = []) {
    if(!Array.isArray(extraSlides))extraSlides=[];
    const list = currentList();
    if (!list.length && !extraSlides.length) {
      toast("No guests yet to present");
      return;
    }
    deckMeta = LAST_META || { name: "Tasting results" };
    deckSample = rpSample;
    deckKind = extraSlides.length ? "event_sales" : "customer_feedback";
    deckSlides = extraSlides.length ? [...extraSlides] : deckHTML(list,deckMeta,deckSample);
    deckSlides=deckSlides.map((slide,i)=>slide.replace(/<span>\d+ of 2<\/span>/,`<span>${i+1} of ${deckSlides.length}</span>`));
    deckIdx = 0;
    let ov = $r("deck");
    if (!ov) {
      ov = el("div", "deck");
      ov.id = "deck";
      ov.setAttribute("role", "dialog");
      ov.setAttribute("aria-modal", "true");
      ov.setAttribute("aria-label", "Event presentation");
      ov.innerHTML =
        "<style>" +
        DECK_CSS +
        '</style><div class="deck-bar"><a href="#" class="deck-home" id="deckClose" aria-label="Close Presentation">‹ Dashboard</a><span class="deck-ttl" id="deckTtl"></span><div class="deck-acts"><button type="button" class="deck-b" id="deckShare">Share</button><button type="button" class="deck-b" id="deckDl">Download PDF</button></div><span class="deck-status" id="deckStatus" role="status"></span></div><div class="deck-stage" id="deckStage"><div class="deck-scale" id="deckScale"></div></div><div class="deck-nav"><button type="button" class="deck-arrow" id="deckPrev" aria-label="Previous Slide">‹</button><span id="deckNum"></span><button type="button" class="deck-arrow" id="deckNext" aria-label="Next Slide">›</button></div><div class="deck-print" id="deckPrintArea"></div>';
      document.body.append(ov);
      $r("deckPrev").addEventListener("click", () => goDeck(-1));
      $r("deckNext").addEventListener("click", () => goDeck(1));
      $r("deckClose").addEventListener("click", e=>{e.preventDefault();closeDeck();});
      $r("deckDl").addEventListener("click", downloadDeck);
      $r("deckShare").addEventListener("click", shareDeck);
      let swipeStart=null;
      $r("deckStage").addEventListener('touchstart',e=>{if(e.touches.length===1)swipeStart={x:e.touches[0].clientX,y:e.touches[0].clientY};else swipeStart=null;},{passive:true});
      $r("deckStage").addEventListener('touchend',e=>{if(!swipeStart)return;const dx=e.changedTouches[0].clientX-swipeStart.x,dy=e.changedTouches[0].clientY-swipeStart.y;swipeStart=null;if(innerWidth<700&&Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.4)goDeck(dx<0?1:-1);},{passive:true});
      document.addEventListener("keydown", (e) => {
        if (!document.body.classList.contains("presenting")) return;
        if (e.key === "ArrowRight" || e.key === " ") {
          e.preventDefault();
          goDeck(1);
        }
        if (e.key === "ArrowLeft") goDeck(-1);
        if (e.key === "Escape") closeDeck();
      });
      window.addEventListener("resize", fitDeck);
    }
    $r("deckDl").hidden = !CAN_DL;
    $r("deckTtl").textContent =
      (deckMeta.name || "Event") + (deckSample ? "  ·  sample data" : "");
    $r("deckPrintArea").innerHTML = deckSlides.join("");
    document.body.classList.add("presenting");
    ov.hidden = false;
    showDeck();
    prepareDeckPDF();
    $r("deckNext").focus();
  }
  function showDeck() {
    $r("deckScale").innerHTML = deckSlides[deckIdx];
    $r("deckNum").textContent = deckIdx + 1 + " of " + deckSlides.length;
    $r("deckPrev").disabled = deckIdx === 0;
    $r("deckNext").disabled = deckIdx === deckSlides.length - 1;
    fitDeck();
    $r("deckStage").scrollTop=0;
  }
  function goDeck(d) {
    const n = Math.min(deckSlides.length - 1, Math.max(0, deckIdx + d));
    if (n !== deckIdx) {
      deckIdx = n;
      showDeck();
    }
  }
  function fitDeck() {
    const st = $r("deckStage");
    if (!st) return;
    if(innerWidth<700){const box=$r("deckScale");box.style.cssText="";const slide=box.querySelector(".dk-slide");if(slide)slide.style.minHeight=st.clientHeight+"px";return;}
    const sc = Math.min(st.clientWidth / 1280, st.clientHeight / 720);
    const box = $r("deckScale");
    box.style.transform = "scale(" + sc + ")";
    box.style.width = "1280px";
    box.style.height = "720px";
    box.style.marginLeft = (st.clientWidth - 1280 * sc) / 2 + "px";
    box.style.marginTop = (st.clientHeight - 720 * sc) / 2 + "px";
  }
  function closeDeck() {
    document.body.classList.remove("presenting");
    const ov = $r("deck");
    if (ov) ov.hidden = true;
    $r("rpPresentBtn") && $r("rpPresentBtn").focus();
  }
  async function prepareDeckPDF(){
    const generation=++pdfGeneration;deckPDF=null;
    for(const id of ['deckShare','deckDl'])$r(id).disabled=true;
    $r('deckStatus').textContent='Preparing landscape PDF…';
    try{const {landscapePDF}=await import('./presentation-pdf.js');const file=await landscapePDF([...deckSlides],DECK_CSS,'rimari_'+slug(deckMeta.name)+'_'+deckKind+'_insights.pdf');if(generation!==pdfGeneration)return;deckPDF=file;$r('deckStatus').textContent='PDF ready to share.';}
    catch{if(generation===pdfGeneration)$r('deckStatus').textContent='Could not prepare PDF. Tap Share to retry.';}
    finally{if(generation===pdfGeneration)for(const id of ['deckShare','deckDl'])$r(id).disabled=false;}
  }
  async function shareDeck(){
    if(!deckPDF){await prepareDeckPDF();return;}
    if(navigator.share&&navigator.canShare?.({files:[deckPDF]})){
      try{await navigator.share({files:[deckPDF],title:(deckMeta.name||'Event')+' — '+(deckKind==='event_sales'?'Event Sales':'Customer Feedback')});}catch(error){if(error.name!=='AbortError')toast('Sharing unavailable. Please try again.');}
    }else{await downloadDeck();toast('PDF downloaded. Open it to save or print.');}
  }
  async function downloadDeck(){
    if(!deckPDF){await prepareDeckPDF();return;}
    try{await CAN_DL.save({filename:deckPDF.name,data:deckPDF});}catch(error){if(error.code!=='dismissed')toast('PDF could not download. Please try again.');}
  }

  $r("rpPresentBtn").addEventListener("click", openDeck);

  /* CSV export: authenticated viewers can export, but cannot edit events. */
  $r("rpCsvBtn").addEventListener("click", async () => {
    if (!session) return;
    const list = currentList();
    if (!list.length) {
      toast("No guests to export yet");
      return;
    }
    const cols = [
      "name",
      "email",
      "phone",
      "venue",
      "event",
      "started",
      "finished",
      "rimari_pick",
      "first_time_rimari",
      "purchase_intent",
      "favorite_cocktail",
      "favorite_expression",
      "typical_price",
      "favorite_place",
      "clicked_to_buy",
      "links_tapped",
    ];
    const q = (v) => {
      let text = String(v ?? "");
      if (/^[\s]*[=+@\-]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const lines = [cols.join(",")].concat(
      list.map((x) =>
        [
          x.name,
          x.email,
          x.phone,
          x.venue,
          x.eventName || x.event,
          x.startedAt,
          x.completed ? "yes" : "no",
          x.answers.rimari_favorite,
          x.answers.first_time_rimari,
          x.answers.purchase_intent,
          x.answers.favorite_cocktail === "Other" && x.other
            ? x.other
            : x.answers.favorite_cocktail,
          x.answers.favorite_expression,
          x.answers.typical_price,
          x.answers.favorite_place,
          hasBuy(x) ? "yes" : "no",
          Object.keys(x.clicks || {})
            .map((t) => TARGET_LABEL[t] || t)
            .join("; "),
        ]
          .map(q)
          .join(","),
      ),
    );
    try {
      await CAN_DL.save({
        filename: "rimari_" + slug($r("rpTitle").textContent) + "_guests.csv",
        data: new Blob([lines.join("\n")], { type: "text/csv" }),
      });
    } catch (e) {
      if (e && e.code !== "dismissed" && e.code !== "declined")
        toast("Export didn't finish");
    }
  });

  /* Event QR code card */
  function qrCard(ev) {
    const link = eventLink(ev);
    const c = el("div", "card qrcard");
    const pic = el("div", "qrpic");
    const cv = document.createElement("canvas");
    paintQR(cv, link, 4, 2);
    cv.setAttribute("aria-label", "QR code for " + (ev.name || "this event"));
    cv.setAttribute("role", "img");
    pic.append(cv);
    const right = el("div", "qrinfo");
    right.append(el("h3", null, "Event QR code"));
    right.append(
      el(
        "p",
        "sub",
        "Guests who scan this are filed under " +
          (ev.name || "this event") +
          " automatically, with its date and venue. Create a printable QR code or save the code as an image.",
      ),
    );
    const lk = el("div", "qrlink", link);
    right.append(lk);
    const row = el("div", "btnrow");
    const card = el("button", "btn send", "Create QR Code");
    card.type = "button";
    card.addEventListener("click", () => {
      window.open(
        "/admin/card?e=" + encodeURIComponent(ev.id),
        "_blank",
        "noopener",
      );
    });
    row.append(card);
    if (CAN_DL) {
      const dl = el("button", "btn ghost", "Save Image");
      dl.type = "button";
      dl.addEventListener("click", () => {
        const big = paintQR(document.createElement("canvas"), link, 24, 4);
        big.toBlob(async (b) => {
          try {
            await CAN_DL.save({
              filename: "rimari_qr_" + slug(ev.name) + ".png",
              data: b,
            });
          } catch (e) {
            if (e && e.code !== "dismissed" && e.code !== "declined")
              toast("Image didn't save");
          }
        }, "image/png");
      });
      row.append(dl);
    }
    const cp = el("button", "btn ghost", "Copy Link");
    cp.type = "button";
    cp.addEventListener("click", () => {
      try {
        navigator.clipboard.writeText(link).then(
          () => toast("Event link copied"),
          () => toast("Copy blocked by the browser"),
        );
      } catch (_) {
        toast("Copy blocked by the browser");
      }
    });
    row.append(cp);
    right.append(row);
    c.append(pic, right);
    return c;
  }

  /* Event settings (owner and editors) */
  function openEdit() {
    if (!CAN_MANAGE) return;
    if (rpSample) {
      rpSample = false;
      rpSelInit = false;
      renderReport();
    }
    const cur = (CONFIG && REGISTRY[CONFIG.id]) || CONFIG || {};
    $r("evName").value = cur.name || "";
    $r("evDate").value = cur.date || new Date().toISOString().slice(0, 10);
    $r("evVenue").value = cur.venue || "";
    $r("evUrl").value = cur.url || SURVEY_BASE_DEFAULT;
    $r("evEdit").classList.add("open");
    $r("evName").focus();
  }
  $r("rpEditBtn").addEventListener("click", openEdit);
  $r("evCancel").addEventListener("click", () =>
    $r("evEdit").classList.remove("open"),
  );
  $r("evEdit").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!DB || !CAN_MANAGE) return;
    const name = $r("evName").value.trim(),
      date = $r("evDate").value,
      venue = $r("evVenue").value.trim();
    let url = $r("evUrl").value.trim() || SURVEY_BASE_DEFAULT;
    if (!name) {
      $r("evName").focus();
      toast("Give the event a name");
      return;
    }
    try {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol)) throw 0;
      url = u.origin + u.pathname;
    } catch (_) {
      $r("evUrl").focus();
      toast("Survey link needs to start with https://");
      return;
    }
    const id = slug(name) + "_" + (date || "").replace(/-/g, "");
    const existing = REGISTRY[id];
    const rec = {
      id,
      name,
      date,
      venue,
      url,
      createdAt: (existing && existing.createdAt) || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      await DB.doc("events/" + id).set(rec);
      await DB.doc("config/event").set(rec);
      REGISTRY[id] = rec;
      rpSel = id;
      rpSelInit = false;
      $r("evEdit").classList.remove("open");
      drawCardQR(eventLink(rec));
      renderReport();
      toast(existing ? "Event updated" : "QR code ready for " + name);
    } catch (err) {
      toast("Couldn't save the event. Only owners and editors can change it.");
    }
  });
  $r("rpEvent").addEventListener("change", (e) => {
    rpSel = e.target.value;
    rpLinkedSelectionApplied = true;
    if(session?.role==='rep'){const url=new URL(location.href);url.searchParams.set('e',rpSel);history.replaceState(null,'',url);const home=document.querySelector('.rep-home-link');if(home)home.href='/rep/?e='+encodeURIComponent(rpSel);}
    rpSelInit = false;
    fuState.body = null;
    renderReport();
  });


  /* Tooltip + toast */
  const tip = el("div", "tip");
  tip.setAttribute("role", "tooltip");
  document.body.append(tip);
  $r("report").addEventListener("mousemove", (e) => {
    const t = e.target.closest("[data-tip]");
    if (!t) {
      tip.classList.remove("on");
      return;
    }
    tip.innerHTML = t.dataset.tip;
    tip.classList.add("on");
    const w = tip.offsetWidth;
    tip.style.left =
      Math.min(innerWidth - w - 8, Math.max(8, e.clientX - w / 2)) + "px";
    tip.style.top = e.clientY - tip.offsetHeight - 12 + "px";
  });
  $r("report").addEventListener("mouseleave", () => tip.classList.remove("on"));
  let toastT;
  function toast(m) {
    let t = document.querySelector(".toast");
    if (!t) {
      t = el("div", "toast");
      t.setAttribute("role", "status");
      document.body.append(t);
    }
    t.textContent = m;
    t.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("on"), 2600);
  }

  async function connect() {
    DB = database;
    CAN_DL = downloads;
    UID = "guest";
    IS_ADMIN = route !== "guest";
    applyTracking();
    DB.doc("config/event").onSnapshot(
      (s) => {
        const d = s.exists ? s.data() : null;
        CONFIG = d && d.id ? d : null;
        if (CONFIG && !TRACK.fromLink) {
          TRACK.eventId = d.id;
          TRACK.eventName = d.name || "";
          TRACK.eventDate = d.date || "";
          TRACK.eventVenue = d.venue || "";
        }
        if (CONFIG && !TRACK.fromLink) drawCardQR(eventLink(CONFIG));
        applyTracking();
        if (route === "admin") renderReport();
      },
      () => {},
    );
    if (TRACK.fromLink && (route === "guest" || route === "card")) {
      try {
        const d = await api(route === "card" ? "/api/rep/event?e=" + encodeURIComponent(TRACK.eventId) : "/api/events/" + encodeURIComponent(TRACK.eventId));
        REGISTRY[d.id]=d;
        TRACK.eventName = d.name;
        TRACK.eventDate = d.date;
        TRACK.eventVenue = d.venue;
        if (route === "card") drawCardQR(eventLink(d));
      } catch {}
      applyTracking();
    }
    if (route === "admin") {
      DB.collection("events").onSnapshot(
        (s) => {
          const reg = {};
          s.docs.forEach((d) => {
            const v = d.data();
            reg[v.id] = v;
          });
          REGISTRY = reg;
          renderReport();
        },
        () => {},
      );
      DB.collection("stock_requests").onSnapshot(
        snapshot=>{stockRequests=snapshot.docs.map(doc=>doc.data());stockRequestsError=false;renderReport();},
        ()=>{stockRequestsError=true;renderReport();},
      );
      DB.collection("responses").onSnapshot(
        (s) => {
          const all = [];
          s.docs.forEach((d) =>
            Object.values(d.data().subs).forEach((x) => all.push(x)),
          );
          rpReal = all;
          rpStatus = "ready";
          renderReport();
        },
        () => {
          rpStatus = "error";
          renderReport();
        },
      );
    }
  }
  if (route === "admin") {
    const refreshButton = $("refreshDashboard");
    const indicator = document.createElement("div");
    indicator.className = "dashboard-refresh-status";
    indicator.setAttribute("role", "status");
    indicator.hidden = true;
    document.body.append(indicator);
    let refreshing = false, pull = null, distance = 0;
    async function refreshDashboard() {
      if (refreshing) return;
      refreshing = true;
      refreshButton.disabled = true;
      refreshButton.textContent = "Refreshing…";
      $("report").setAttribute("aria-busy", "true");
      indicator.hidden = false;
      indicator.textContent = "Refreshing…";
      try { await database.refresh(); toast("Results updated"); }
      catch { toast("Couldn't refresh. Check your connection and try again."); }
      finally {
        refreshing = false;
        refreshButton.disabled = false;
        refreshButton.textContent = "Refresh";
        $("report").removeAttribute("aria-busy");
        indicator.hidden = true;
      }
    }
    refreshButton.addEventListener("click", refreshDashboard);
    document.addEventListener("touchstart", event => {
      if (refreshing || window.scrollY > 0 || event.touches.length !== 1 || document.body.classList.contains("presenting") || event.target.closest('input,textarea,select,button,a,[contenteditable],dialog')) return;
      pull = { x:event.touches[0].clientX, y:event.touches[0].clientY };
      distance = 0;
    }, {passive:true});
    document.addEventListener("touchmove", event => {
      if (!pull) return;
      if (event.touches.length !== 1) { pull=null; indicator.hidden=true; return; }
      const dy=event.touches[0].clientY-pull.y, dx=event.touches[0].clientX-pull.x;
      if (Math.abs(dx)>Math.abs(dy) || window.scrollY>0 || dy<0) { pull=null; indicator.hidden=true; return; }
      distance=dy;
      if (dy>10) {
        if (event.cancelable) event.preventDefault();
        indicator.hidden=false;
        indicator.textContent=dy>=85 ? "Release to refresh" : "Pull to refresh";
      }
    }, {passive:false});
    document.addEventListener("touchend", () => {
      const ready=pull && distance>=85;
      pull=null; distance=0;
      if (ready) refreshDashboard(); else if (!refreshing) indicator.hidden=true;
    }, {passive:true});
    document.addEventListener("touchcancel", () => { pull=null; distance=0; if (!refreshing) indicator.hidden=true; }, {passive:true});
  }
  reset();
  if (route === "admin") showView("report");
  connect();
}

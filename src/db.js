const repSite=()=>/^\/rep(?:\/|$)/.test(location.pathname);
const reportSite=()=>location.pathname.startsWith('/admin')||location.pathname.startsWith('/rep/dashboard');
export async function api(path, options = {}) {
  if(repSite()&&path.startsWith('/api/admin/'))path=path.replace('/api/admin/','/api/rep/');
  if(path.startsWith('/api/staff/'))path=path.replace('/api/staff/',repSite()?'/api/rep/staff/':'/api/admin/staff/');
  const { body, ...rest } = options;
  const response = await fetch(path, {
    credentials: "same-origin",
    ...rest,
    headers: { "Content-Type": "application/json", ...rest.headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const e = new Error(`Request failed (${response.status})`);
    e.status = response.status;
    try{e.detail=(await response.json()).error;}catch{}
    e.retryAfter = Number(response.headers.get("Retry-After")) || 60;
    throw e;
  }
  return response.status === 204 ? null : response.json();
}
export const downloads = {
  async save({ filename, data }) {
    const url = URL.createObjectURL(data);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  },
};
const listeners = new Map();
const snapshot = (d) => ({ exists: !!d, data: () => d });
function subscribe(path, callback, error) {
  let entry = listeners.get(path);
  if (!entry) {
    entry = { callbacks: new Set(), running: false };
    listeners.set(path, entry);
  }
  const pair = { callback, error };
  entry.callbacks.add(pair);
  const update = () => {
    if (entry.running || document.hidden) return entry.pending || Promise.resolve(false);
    entry.running = true;
    entry.pending = (async () => {
    try {
      let s;
      if (path === "config/event") s = snapshot(await api(reportSite() ? "/api/admin/config" : "/api/config"));
      else if (path === "events") {
        const rows = await api("/api/admin/events");
        s = { docs: rows.map(snapshot), metadata: { fromCache: false } };
      } else if (path === "stock_requests") {
        const rows=await api("/api/admin/stock-requests");
        s={docs:rows.map(snapshot),metadata:{fromCache:false}};
      } else {
        let rows = [],
          cursor = "";
        do {
          const result = await api(
            "/api/admin/responses" +
              (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
          );
          rows.push(...result.rows);
          cursor = result.nextCursor || "";
        } while (cursor);
        s = {
          docs: rows.map((r) => snapshot({ subs: { [r.rid]: r } })),
          metadata: { fromCache: false },
        };
      }
      entry.last = s;
      entry.callbacks.forEach((x) => x.callback(s));
      return true;
    } catch (e) {
      entry.callbacks.forEach((x) => x.error?.(e));
      return false;
    } finally {
      entry.running = false;
    }
    })();
    return entry.pending;
  };
  entry.refresh = update;
  if (entry.last) callback(entry.last);
  else update();
  if (reportSite() && !entry.timer) {
    entry.timer = setInterval(update, 15000);
    entry.visible = () => {
      if (!document.hidden) update();
    };
    document.addEventListener("visibilitychange", entry.visible);
  }
  return () => {
    entry.callbacks.delete(pair);
    if (!entry.callbacks.size) {
      clearInterval(entry.timer);
      document.removeEventListener("visibilitychange", entry.visible);
      listeners.delete(path);
    }
  };
}
export const database = {
  async refresh() {
    const results = await Promise.all([...listeners.values()].map(entry => entry.refresh()));
    if (results.some(ok => !ok)) throw new Error("Refresh failed");
  },
  doc(path) {
    return {
      onSnapshot: (cb, err) => subscribe(path, cb, err),
      async set(value) {
        if (path === "config/event") {
          const result = await api("/api/admin/config", {
            method: "PUT",
            body: { current_event: value.id },
          });
          listeners.get(path)?.refresh?.();
          return result;
        }
        if (path.startsWith("events/")) {
          const result = await api("/api/admin/events", {
            method: "POST",
            body: value,
          });
          listeners.get("events")?.refresh?.();
          return result;
        }
        throw new Error("Unsupported document");
      },
    };
  },
  collection(name) {
    return { onSnapshot: (cb, err) => subscribe(name, cb, err) };
  },
};
export const canEdit = () =>
  api("/api/admin/session").then(
    session => session.role === "admin",
    () => false,
  );
// One serialized queue per event. Persist both credentials and the latest unsent snapshot.
let pending = null,
  active = false,
  timer = null;
const key = "rimari_pending";
const read = (k) => {
  try {
    return JSON.parse(sessionStorage.getItem(k));
  } catch {
    return null;
  }
};
const save = (k, v) => {
  try {
    sessionStorage.setItem(k, JSON.stringify(v));
  } catch {}
};
export function queueGuest(sub, click = false) {
  pending = structuredClone(sub);
  pending.website = document.getElementById("website")?.value || "";
  save(key, pending);
  clearTimeout(timer);
  timer = setTimeout(flush, click ? 1200 : 0);
}
async function flush() {
  if (active || !pending) return;
  active = true;
  let delay = 1000;
  try {
    while (pending) {
      const snap = pending;
      pending = null;
      if (!snap.event || snap.event === "unassigned") {
        try {
          const event = await api("/api/config");
          snap.event = event.id;
        } catch {
          pending = pending || snap;
          save(key, pending);
          timer = setTimeout(flush, 3000);
          break;
        }
      }
      const credentialKey = "rimari_response_" + snap.rid;
      let creds = read(credentialKey);
      const body = {
        event_id: snap.event,
        marketing_opt_in: !!snap.marketingOptIn,
        name: snap.name,
        email: snap.email,
        phone: snap.phone,
        venue: snap.venue,
        answers: snap.answers,
        other: snap.other,
        clicks: snap.clicks,
        completed: snap.completed,
        website: snap.website,
      };
      try {
        if (!creds) {
          creds = await api("/api/responses", {
            method: "POST",
            body: { ...body, submission_key: snap.rid },
          });
          save(credentialKey, creds);
          if (creds.existing)
            await api("/api/responses/" + creds.rid, {
              method: "PATCH",
              body: { ...body, edit_token: creds.edit_token },
            });
        } else
          await api("/api/responses/" + creds.rid, {
            method: "PATCH",
            body: { ...body, edit_token: creds.edit_token },
          });
        if (!pending) {
          try {
            sessionStorage.removeItem(key);
          } catch {}
        }
      } catch (e) {
        pending = pending || snap;
        save(key, pending);
        if (e.status >= 400 && e.status < 500 && e.status !== 429) {
          console.warn("Response could not be saved", e.status);
          break;
        }
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 2, 30000);
        if (!navigator.onLine) break;
      }
    }
  } finally {
    active = false;
  }
}
addEventListener("online", flush);
addEventListener("pagehide", () => {
  if (pending) {
    save(key, pending);
    const creds = read("rimari_response_" + pending.rid);
    if (creds)
      fetch("/api/responses/" + creds.rid, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          ...pending,
          event_id: pending.event,
          edit_token: creds.edit_token,
        }),
      }).catch(() => {});
  }
});
pending = read(key);
if (pending) setTimeout(flush, 0);

const ITERATIONS = 210_000;
const ALARM = "expire";
const HOST = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

/** "https://www.Reddit.com/r/x" -> "reddit.com"; null when it isn't a hostname. */
export function normalize(input) {
  let s = String(input).trim().toLowerCase().replace(/^\*\./, "");
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(s)) s = `http://${s}`;
  let host;
  try {
    host = new URL(s).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\./, "").replace(/\.$/, "");
  return HOST.test(host) ? host : null;
}

export const matching = (sites, host) => sites.filter((d) => host === d || host.endsWith(`.${d}`));

export const activeSites = (state, now) => state.sites.filter((d) => !(state.paused[d] > now));

export const endOfDay = (now) => new Date(now).setHours(24, 0, 0, 0);

export function prune(state, now) {
  const paused = {};
  for (const [d, t] of Object.entries(state.paused)) {
    if (t > now && state.sites.includes(d)) paused[d] = t;
  }
  return { ...state, paused };
}

export function nextExpiry(state) {
  const times = Object.values(state.paused);
  return times.length ? Math.min(...times) : 0;
}

// The block rule is the fallback for when the user revokes host access, which the redirect needs.
export function buildRules(domains, blockedPage) {
  if (!domains.length) return [];
  return [
    {
      id: 1,
      priority: 2,
      action: { type: "redirect", redirect: { regexSubstitution: `${blockedPage}#\\0` } },
      condition: { regexFilter: "^.*$", requestDomains: domains, resourceTypes: ["main_frame"] },
    },
    {
      id: 2,
      priority: 1,
      action: { type: "block" },
      condition: { requestDomains: domains, resourceTypes: ["main_frame", "sub_frame"] },
    },
  ];
}

const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt, iterations }, key, 512);
  return new Uint8Array(bits);
}

export async function makeSecret(password, iterations = ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: b64(salt), hash: b64(await derive(password, salt, iterations)), iterations };
}

export async function verify(password, secret) {
  if (!secret || !password) return false;
  const hash = await derive(password, unb64(secret.salt), secret.iterations);
  return b64(hash) === secret.hash;
}

export async function load() {
  const s = await browser.storage.local.get(["secret", "sites", "paused"]);
  return { secret: s.secret ?? null, sites: s.sites ?? [], paused: s.paused ?? {} };
}

/** Persists state and brings the browser's rules, alarm and open tabs in line with it. */
export async function commit(next, now = Date.now()) {
  const state = prune(next, now);
  await browser.storage.local.set(state);

  const domains = activeSites(state, now);
  const old = await browser.declarativeNetRequest.getDynamicRules();
  const wasBlocked = old.find((r) => r.id === 2)?.condition.requestDomains ?? [];
  await browser.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: old.map((r) => r.id),
    addRules: buildRules(domains, browser.runtime.getURL("blocked.html")),
  });

  const when = nextExpiry(state);
  if (when) browser.alarms.create(ALARM, { when });
  else await browser.alarms.clear(ALARM);

  await reloadTabs(domains.filter((d) => !wasBlocked.includes(d)));
  return state;
}

// Best effort: without host access tabs.query can't see URLs, and the next navigation is blocked anyway.
async function reloadTabs(domains) {
  if (!domains.length) return;
  const url = domains.flatMap((d) => [`*://${d}/*`, `*://*.${d}/*`]);
  const tabs = await browser.tabs.query({ url }).catch(() => []);
  await Promise.all(tabs.map((t) => browser.tabs.reload(t.id).catch(() => {})));
}

/** action: minutes as a string, "day" or "remove". Returns the new state, or null on a wrong password. */
export async function unlock(state, domains, password, action, now = Date.now()) {
  if (!(await verify(password, state.secret))) return null;
  if (action === "remove") {
    return commit({ ...state, sites: state.sites.filter((d) => !domains.includes(d)) }, now);
  }
  const until = action === "day" ? endOfDay(now) : now + Number(action) * 60_000;
  const paused = { ...state.paused };
  for (const d of domains) paused[d] = until;
  return commit({ ...state, paused }, now);
}

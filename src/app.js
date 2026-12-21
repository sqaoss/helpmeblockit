import { activeSites, commit, load, makeSecret, normalize, unlock, verify } from "./lib.js";
import { h, passwordForm, unlockForm } from "./ui.js";

const root = document.getElementById("app");
const time = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function setup() {
  return h(
    "section",
    {},
    h("p", {}, "Hand this to the person who will hold your password. Only they should know it."),
    passwordForm("Set password", false, async (pw) => {
      await commit({ ...(await load()), secret: await makeSecret(pw) });
      return "";
    }),
  );
}

function addForm(state) {
  const input = h("input", { placeholder: "example.com", required: true, autocapitalize: "none" });
  const msg = h("p", { className: "msg" });
  const block = async (raw) => {
    const d = normalize(raw);
    if (!d) {
      msg.textContent = "That doesn't look like a site.";
      return;
    }
    const sites = state.sites.includes(d) ? state.sites : [...state.sites, d].sort();
    const { [d]: _, ...paused } = state.paused;
    await commit({ ...state, sites, paused });
  };
  const form = h(
    "form",
    {
      className: "row",
      onsubmit: (e) => {
        e.preventDefault();
        block(input.value);
      },
    },
    input,
    h("button", {}, "Block"),
  );
  const current = h("div");
  browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    const d = tab?.url?.startsWith("http") ? normalize(tab.url) : null;
    if (d && activeSites(state, Date.now()).includes(d)) return;
    if (d) current.append(h("button", { onclick: () => block(d) }, `Block ${d}`));
  });
  return h("section", {}, form, current, msg);
}

function siteRow(state, d, now) {
  const until = state.paused[d] > now ? state.paused[d] : 0;
  const reblock = () => {
    const { [d]: _, ...paused } = state.paused;
    return commit({ ...state, paused });
  };
  return h(
    "li",
    {},
    h(
      "div",
      { className: "row" },
      h("span", { className: "site" }, d),
      until > 0 && h("span", { className: "open" }, `open until ${time(until)}`),
      until > 0 && h("button", { onclick: reblock }, "Block now"),
    ),
    h(
      "details",
      {},
      h("summary", {}, "Unlock…"),
      unlockForm(async (pw, action) => Boolean(await unlock(await load(), [d], pw, action))),
    ),
  );
}

function changePassword() {
  return h(
    "details",
    { className: "settings" },
    h("summary", {}, "Change password"),
    passwordForm("Change password", true, async (pw, current) => {
      const state = await load();
      if (!(await verify(current, state.secret))) return "Wrong current password.";
      await commit({ ...state, secret: await makeSecret(pw) });
      return "Password changed.";
    }),
  );
}

async function warnings() {
  const out = [];
  if (!(await browser.permissions.contains({ origins: ["<all_urls>"] }))) {
    out.push(
      h(
        "p",
        { className: "warn" },
        "Without access to sites, blocked pages show a browser error instead of the unlock page. ",
        h("button", { onclick: () => browser.permissions.request({ origins: ["<all_urls>"] }).then(render) }, "Allow"),
      ),
    );
  }
  if (!(await browser.extension.isAllowedIncognitoAccess())) {
    out.push(
      h(
        "p",
        { className: "warn" },
        "Private windows are not blocked. To block them too, open Add-ons, then helpmeblockit, then set Run in Private Windows to Allow.",
      ),
    );
  }
  return out;
}

async function render() {
  const state = await load();
  if (!state.secret) {
    root.replaceChildren(setup());
    return;
  }
  const now = Date.now();
  root.replaceChildren(
    ...(await warnings()),
    addForm(state),
    state.sites.length
      ? h(
          "ul",
          {},
          state.sites.map((d) => siteRow(state, d, now)),
        )
      : h("p", { className: "msg" }, "Nothing blocked yet."),
    changePassword(),
  );
}

browser.storage.onChanged.addListener(render);
render();

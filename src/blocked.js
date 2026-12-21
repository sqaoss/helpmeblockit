import { load, matching, unlock } from "./lib.js";
import { unlockForm } from "./ui.js";

// Any page can open this one with any fragment, so only ever navigate to a web URL.
let target = null;
try {
  const url = new URL(location.hash.slice(1));
  if (url.protocol === "http:" || url.protocol === "https:") target = url;
} catch {}

document.getElementById("back").onclick = () => history.back();

if (target) {
  const host = target.hostname.replace(/^www\./, "");
  document.getElementById("host").textContent = host;
  document.title = `${host} is blocked`;
  const domains = matching((await load()).sites, target.hostname);
  if (domains.length) {
    document.getElementById("unlock").append(
      unlockForm(async (pw, action) => {
        const ok = Boolean(await unlock(await load(), domains, pw, action));
        if (ok) location.replace(target.href);
        return ok;
      }),
    );
  }
}

import { commit, load } from "./lib.js";

// Dynamic rules survive restarts, but a pause that expired while the browser was closed must be re-applied.
const refresh = async () => commit(await load());

browser.runtime.onStartup.addListener(refresh);
browser.alarms.onAlarm.addListener(refresh);
browser.runtime.onInstalled.addListener(async ({ reason }) => {
  await refresh();
  if (reason === "install") await browser.runtime.openOptionsPage();
});

// Drives a real headless Firefox. Set FIREFOX_BIN if Firefox isn't in the default location.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { Builder, By, until } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const UUID = "c0ffee00-0000-4000-8000-000000000001";
const EXT = `moz-extension://${UUID}`;
const PW = "hunter22";
const BIN = process.env.FIREFOX_BIN ?? "/Applications/Firefox.app/Contents/MacOS/firefox";
// Without it, Marionette refuses every command on moz-extension pages.
process.env.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1";

let driver;
let server;
const site = (host) => `http://${host}:${server.port}/`;

const css = (sel) => driver.wait(until.elementLocated(By.css(sel)), 10_000);
const text = async (sel) => (await css(sel)).getText();
const onBlockedPage = () => driver.wait(until.urlContains(`${EXT}/blocked.html#`), 10_000);
const onSite = (host) => driver.wait(until.urlIs(site(host)), 10_000);

async function fillUnlock(root, pw, action) {
  const form = await root.findElement(By.css("form.unlock"));
  await form.findElement(By.css("input[type=password]")).sendKeys(pw);
  await form.findElement(By.css(`button[value="${action}"]`)).click();
}

async function openApp() {
  await driver.get(`${EXT}/app.html`);
  await css("#app > *");
}

beforeAll(async () => {
  server = Bun.serve({
    port: 0,
    fetch: () => new Response("<h1>ok</h1>", { headers: { "content-type": "text/html" } }),
  });
  const out = mkdtempSync(join(tmpdir(), "hmbi-"));
  await $`zip -qr ${join(out, "ext.zip")} .`.cwd(join(import.meta.dir, "../../src"));

  const options = new firefox.Options()
    .setBinary(BIN)
    .addArguments("-headless")
    .setPreference("extensions.webextensions.uuids", JSON.stringify({ "helpmeblockit@sqaoss": UUID }))
    .setPreference("network.dns.localDomains", "blocked.test,sub.blocked.test,www.blocked.test,other.test")
    .setPreference("dom.security.https_first", false);
  driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).build();
  await driver.installAddon(join(out, "ext.zip"), true);
});

afterAll(async () => {
  await driver?.quit();
  server?.stop();
});

test("set the password, then block a site and its subdomains", async () => {
  await openApp();
  const fields = await driver.findElements(By.css("input[type=password]"));
  for (const f of fields) await f.sendKeys(PW);
  await (await css("form button")).click();

  const input = await css("input[placeholder='example.com']");
  await input.sendKeys("https://www.Blocked.test/some/path");
  await (await css("form.row button")).click();
  expect(await text("li .site")).toBe("blocked.test");

  await driver.get(site("sub.blocked.test"));
  await onBlockedPage();
  expect(await text("#host")).toBe("sub.blocked.test");

  await driver.get(site("blocked.test"));
  await onBlockedPage();
  expect(await driver.getCurrentUrl()).toBe(`${EXT}/blocked.html#${site("blocked.test")}`);

  await driver.get(site("other.test"));
  expect(await text("h1")).toBe("ok");
});

test("a wrong password keeps it blocked; the right one opens it from the blocked page", async () => {
  await driver.get(site("blocked.test"));
  await onBlockedPage();
  await fillUnlock(driver, "nope", "15");
  await driver.wait(async () => (await text(".unlock .msg")) === "Wrong password.", 10_000);
  expect(await driver.getCurrentUrl()).toStartWith(`${EXT}/blocked.html`);

  await fillUnlock(driver, PW, "15");
  await onSite("blocked.test");
  expect(await text("h1")).toBe("ok");
});

test("Block now ends a pause without the password", async () => {
  await openApp();
  expect(await text("li .open")).toStartWith("open until");
  await (await css("li .row button")).click();
  await driver.wait(async () => (await driver.findElements(By.css("li .open"))).length === 0, 10_000);

  await driver.get(site("blocked.test"));
  await onBlockedPage();
});

test("an expiring pause re-blocks open tabs", async () => {
  await openApp();
  await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    import("./lib.js").then(async (m) => {
      const s = await m.load();
      await m.commit({ ...s, paused: { "blocked.test": Date.now() + 1500 } });
      done();
    });
  `);
  await driver.get(site("blocked.test"));
  expect(await text("h1")).toBe("ok");
  await onBlockedPage();
});

test("removing needs the password and lifts the block", async () => {
  await openApp();
  await (await css("li summary")).click();
  await fillUnlock(await css("li"), PW, "remove");
  await driver.wait(async () => (await driver.findElements(By.css("li"))).length === 0, 10_000);

  await driver.get(site("blocked.test"));
  expect(await text("h1")).toBe("ok");
});

test("the blocked page never navigates to a non-web URL", async () => {
  await driver.get(`${EXT}/blocked.html#javascript:alert(1)`);
  expect(await text("#host")).toBe("This site");
  expect(await driver.findElements(By.css("form.unlock"))).toHaveLength(0);
});

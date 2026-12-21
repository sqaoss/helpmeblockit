import { beforeEach, describe, expect, test } from "bun:test";
import {
  activeSites,
  buildRules,
  commit,
  endOfDay,
  makeSecret,
  matching,
  nextExpiry,
  normalize,
  prune,
  unlock,
  verify,
} from "../../src/lib.js";

describe("normalize", () => {
  test.each([
    ["reddit.com", "reddit.com"],
    ["  REDDIT.com ", "reddit.com"],
    ["https://www.reddit.com/r/all?x=1", "reddit.com"],
    ["www.youtube.com", "youtube.com"],
    ["*.example.org", "example.org"],
    ["old.reddit.com", "old.reddit.com"],
    ["example.com.", "example.com"],
    ["http://localhost.test:8080/", "localhost.test"],
    ["bücher.de", "xn--bcher-kva.de"],
  ])("%p -> %p", (input, out) => expect(normalize(input)).toBe(out));

  test.each(["", "   ", "localhost", "not a site", "javascript:alert(1)", "http://", "-bad-.com", "a..com"])(
    "%p is rejected",
    (input) => expect(normalize(input)).toBeNull(),
  );
});

test("matching covers subdomains but not lookalikes", () => {
  const sites = ["reddit.com", "x.com"];
  expect(matching(sites, "old.reddit.com")).toEqual(["reddit.com"]);
  expect(matching(sites, "reddit.com")).toEqual(["reddit.com"]);
  expect(matching(sites, "notreddit.com")).toEqual([]);
  expect(matching(sites, "box.com")).toEqual([]);
});

describe("pauses", () => {
  const state = { sites: ["a.com", "b.com", "c.com"], paused: { "a.com": 100, "b.com": 50, "gone.com": 200 } };

  test("activeSites skips sites paused past now", () => {
    expect(activeSites(state, 60)).toEqual(["b.com", "c.com"]);
    expect(activeSites(state, 100)).toEqual(["a.com", "b.com", "c.com"]);
  });

  test("prune drops expired pauses and pauses of removed sites", () => {
    expect(prune(state, 60).paused).toEqual({ "a.com": 100 });
  });

  test("nextExpiry is the earliest pause, 0 when none", () => {
    expect(nextExpiry(state)).toBe(50);
    expect(nextExpiry({ paused: {} })).toBe(0);
  });

  test("endOfDay is the next local midnight", () => {
    const now = new Date(2026, 11, 21, 13, 52).getTime();
    expect(endOfDay(now)).toBe(new Date(2026, 11, 22).getTime());
  });
});

test("buildRules redirects main frames and blocks frames as a fallback", () => {
  expect(buildRules([], "x")).toEqual([]);
  const [redirect, block] = buildRules(["a.com"], "moz-extension://id/blocked.html");
  expect(redirect.priority).toBeGreaterThan(block.priority);
  expect(redirect.action.redirect.regexSubstitution).toBe("moz-extension://id/blocked.html#\\0");
  expect(redirect.condition.requestDomains).toEqual(["a.com"]);
  expect(block.condition.resourceTypes).toEqual(["main_frame", "sub_frame"]);
});

describe("secret", () => {
  test("verifies only the right password, with a fresh salt each time", async () => {
    const s = await makeSecret("hunter22", 1000);
    expect(await verify("hunter22", s)).toBe(true);
    expect(await verify("hunter23", s)).toBe(false);
    expect(await verify("", s)).toBe(false);
    expect(await verify("hunter22", null)).toBe(false);
    expect((await makeSecret("hunter22", 1000)).salt).not.toBe(s.salt);
  });
});

describe("commit and unlock", () => {
  let store;
  let rules;
  let alarms;
  let reloaded;
  const tabs = [
    { id: 1, url: "https://old.reddit.com/" },
    { id: 2, url: "https://example.org/" },
  ];

  beforeEach(() => {
    store = {};
    rules = [];
    alarms = {};
    reloaded = [];
    globalThis.browser = {
      storage: { local: { set: async (o) => Object.assign(store, o) } },
      runtime: { getURL: (p) => `moz-extension://id/${p}` },
      declarativeNetRequest: {
        getDynamicRules: async () => rules,
        updateDynamicRules: async ({ removeRuleIds, addRules }) => {
          rules = rules.filter((r) => !removeRuleIds.includes(r.id)).concat(addRules);
        },
      },
      alarms: {
        create: (name, { when }) => {
          alarms[name] = when;
        },
        clear: async (name) => delete alarms[name],
      },
      tabs: {
        query: async ({ url }) =>
          tabs.filter((t) => url.some((p) => new RegExp(p.replace(/[.]/g, "\\.").replace(/\*/g, ".*")).test(t.url))),
        reload: async (id) => reloaded.push(id),
      },
    };
  });

  test("blocking a site writes rules and reloads its open tabs once", async () => {
    const state = { secret: null, sites: ["reddit.com"], paused: {} };
    await commit(state, 0);
    expect(rules.find((r) => r.id === 2).condition.requestDomains).toEqual(["reddit.com"]);
    expect(reloaded).toEqual([1]);
    await commit(state, 0);
    expect(reloaded).toEqual([1]);
    expect(alarms).toEqual({});
  });

  test("a pause lifts the rules and sets an alarm; expiry restores them", async () => {
    const secret = await makeSecret("pw1234", 1000);
    const state = await commit({ secret, sites: ["reddit.com", "x.com"], paused: {} }, 0);
    expect(await unlock(state, ["reddit.com"], "wrong", "15", 0)).toBeNull();

    const paused = await unlock(state, ["reddit.com"], "pw1234", "15", 0);
    expect(paused.paused).toEqual({ "reddit.com": 15 * 60_000 });
    expect(rules.find((r) => r.id === 2).condition.requestDomains).toEqual(["x.com"]);
    expect(alarms.expire).toBe(15 * 60_000);

    reloaded = [];
    const expired = await commit(paused, 15 * 60_000);
    expect(expired.paused).toEqual({});
    expect(rules.find((r) => r.id === 2).condition.requestDomains).toEqual(["reddit.com", "x.com"]);
    expect(reloaded).toEqual([1]);
    expect(alarms).toEqual({});
  });

  test("removing the last site clears every rule", async () => {
    const secret = await makeSecret("pw1234", 1000);
    const state = await commit({ secret, sites: ["reddit.com"], paused: {} }, 0);
    const next = await unlock(state, ["reddit.com"], "pw1234", "remove", 0);
    expect(next.sites).toEqual([]);
    expect(rules).toEqual([]);
    expect(store.sites).toEqual([]);
  });
});

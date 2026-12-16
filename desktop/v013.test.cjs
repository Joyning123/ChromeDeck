"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const storeMod = require("./store.cjs");
const settingsMod = require("./settings.cjs");
const profileProbe = require("./profile-probe.cjs");
const familyCarpool = require("./family-carpool.cjs");
const creditsProbe = require("./credits-probe.cjs");
const defaultChromeMod = require("./default-chrome.cjs");
const browserMod = require("./browser.cjs");
const windowTiler = require("./window-tiler.cjs");
const waveAMod = require("./wave-a.cjs");

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// ============================================================================
// 1. Store v0.13.0 fields & multi-browser profile directories
// ============================================================================

test("v0.13.0 store: paymentCountry strictly separate from region + credits + edge/brave engines + CSV roundtrip", () => {
  const dir = mkTmp("caw-v013-store-");
  const s = storeMod.createStore(dir);
  try {
    const saved = s.save({
      email: "ultra.mother@gmail.com",
      region: "日本", // policies.google.com/terms 关联地区（仅影响反重力）
      paymentProfileStatus: "has_profile",
      paymentCountry: "US", // payments.google.com 支付国家（仅影响家庭组）
      familyRemainingSlots: 3,
      familySharingEnabled: "yes",
      familyPendingInvites: ["pending1@gmail.com", "pending2@gmail.com"],
      familyCheckedAt: "2026-12-16T10:00:00Z",
      flowCredits: 50,
      flowTotalCredits: 50,
      flowResetAt: "2026-12-20T00:00:00Z",
      flowTier: "Google AI Ultra",
      flowCheckedAt: "2026-12-16T10:05:00Z",
      colabCcu: 100.5,
      colabTier: "Colab Pro",
      colabEligibleGpus: ["T4", "L4", "A100"],
      colabCheckedAt: "2026-12-16T10:05:00Z",
      browserEngine: "edge",
    });

    const got = s.get(saved.id);
    assert.equal(got.region, "日本");
    assert.equal(got.paymentCountry, "US");
    assert.equal(got.paymentProfileStatus, "has_profile");
    assert.equal(got.familyRemainingSlots, 3);
    assert.equal(got.familySharingEnabled, "yes");
    assert.deepEqual(got.familyPendingInvites, ["pending1@gmail.com", "pending2@gmail.com"]);
    assert.equal(got.flowCredits, 50);
    assert.equal(got.flowTotalCredits, 50);
    assert.equal(got.flowTier, "Google AI Ultra");
    assert.equal(got.colabCcu, 100.5);
    assert.equal(got.colabTier, "Colab Pro");
    assert.deepEqual(got.colabEligibleGpus, ["T4", "L4", "A100"]);
    assert.equal(got.browserEngine, "edge");

    // Multi-browser isolated profileDirectory suffixes
    assert.equal(path.basename(s.profileDirectory(saved.id, "chrome")), saved.id);
    assert.equal(path.basename(s.profileDirectory(saved.id, "shardx")), `${saved.id}--shardx`);
    assert.equal(path.basename(s.profileDirectory(saved.id, "edge")), `${saved.id}--edge`);
    assert.equal(path.basename(s.profileDirectory(saved.id, "brave")), `${saved.id}--brave`);

    // Brave engine also accepted
    const braveAcc = s.save({ email: "brave.user@gmail.com", browserEngine: "brave" });
    assert.equal(braveAcc.browserEngine, "brave");

    // CSV export & re-import roundtrip preserves paymentCountry, flowCredits, colabCcu
    const csv = s.exportAccountsCsv();
    assert.match(csv, /paymentCountry/);
    assert.match(csv, /flowCredits/);
    assert.match(csv, /colabCcu/);

    const dir2 = mkTmp("caw-v013-store-reimp-");
    const s2 = storeMod.createStore(dir2);
    try {
      const imp = s2.importCsv(csv);
      assert.equal(imp.created, 2);
      const re = s2.getByEmail("ultra.mother@gmail.com");
      assert.equal(re.region, "日本");
      assert.equal(re.paymentCountry, "US");
      assert.equal(re.flowCredits, 50);
      assert.equal(re.colabCcu, 100.5);
    } finally {
      s2.close();
      fs.rmSync(dir2, { recursive: true, force: true });
    }
  } finally {
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ============================================================================
// 2. Family Carpool Workbench — paymentProfileStatus + paymentCountry separation & safety guardrail
// ============================================================================

test("v0.13.0 family-carpool: normalizePaymentCountry & GI6Jdd / family details / accept page parsers", () => {
  assert.equal(familyCarpool.normalizePaymentCountry("美国"), "美国");
  assert.equal(familyCarpool.normalizePaymentCountry("United States (US)"), "美国");
  assert.equal(familyCarpool.normalizePaymentCountry("US"), "美国");
  assert.equal(familyCarpool.normalizePaymentCountry("jp"), "日本");
  assert.equal(familyCarpool.normalizePaymentCountry("sg"), "新加坡");

  const gi6Sample = `)]}'\n\n123\n[["wrb.fr","GI6Jdd","[[null,null,\\"US\\",null,null,\\"30 TB\\"]]",null,null,null,"generic"]]`;
  const gi6 = familyCarpool.parseOneSettingsGi6jdd(gi6Sample);
  assert.equal(gi6.ok, true);
  assert.equal(gi6.countryCode, "US");
  assert.equal(gi6.paymentCountry, "美国");
  assert.equal(gi6.storagePlan, "30 TB");

  const famDetails = profileProbe.parseFamilyDetailsPage({
    href: "https://myaccount.google.com/family/details?hl=en",
    text: [
      "Your family",
      "Send invitations (2 left)",
      "Google AI Ultra",
      "Ada is sharing this plan with your family",
      "Pending invitation: pending.kid@gmail.com",
    ].join("\n"),
    links: [
      { href: "https://myaccount.google.com/family/member/g/111111111111111111111", text: "Ada Family manager ada@gmail.com" },
    ],
  });
  assert.equal(famDetails.hasFamilyGroup, true);
  assert.equal(famDetails.remainingSlots, 2);
  assert.equal(famDetails.familySharingEnabled, "yes");
  assert.ok(famDetails.pendingInvites.includes("pending.kid@gmail.com"));

  assert.equal(familyCarpool.parseFamilyAcceptPage({
    url: "https://myaccount.google.com/family/invitations",
    text: "You've been invited to join a family group.",
    buttons: [{ text: "Accept invitation", disabled: false }],
  }).state, "action_available");
  assert.equal(familyCarpool.parseFamilyAcceptPage({
    url: "https://myaccount.google.com/family/details",
    text: "Welcome to the family",
    buttons: [],
  }).state, "joined");
  assert.equal(familyCarpool.parseFamilyAcceptPage({
    url: "https://myaccount.google.com/family/invitations",
    text: "Different country. You must be in the same country as the family manager.",
    buttons: [],
  }).state, "blocked");
});

test("v0.13.0 family-carpool: isPaymentCloseProtected hard guardrail blocks mother & active Ultra/Pro", () => {
  const mother = { id: "m1", email: "m@gmail.com", subscription: "Google AI Ultra", familyRole: "manager" };
  const otherUltra = { id: "u2", email: "u2@gmail.com", subscription: "Google AI Ultra", familyRole: "" };
  const otherPro = { id: "p1", email: "p1@gmail.com", subscription: "Google AI Pro", familyRole: "" };
  const freeChild = { id: "c1", email: "c1@gmail.com", subscription: "", familyRole: "" };
  const familyMemberUltra = { id: "c2", email: "c2@gmail.com", subscription: "Google AI Ultra", familyRole: "member" };

  assert.equal(familyCarpool.isPaymentCloseProtected(mother, { motherId: "m1" }).protected, true);
  assert.equal(familyCarpool.isPaymentCloseProtected(otherUltra, { motherId: "m1" }).protected, true);
  assert.equal(familyCarpool.isPaymentCloseProtected(otherPro, { motherId: "m1" }).protected, true);
  assert.equal(familyCarpool.isPaymentCloseProtected(freeChild, { motherId: "m1" }).protected, false);
  // A member who inherited Ultra can still be checked; free children are never blocked
  assert.equal(familyCarpool.isPaymentCloseProtected(familyMemberUltra, { motherId: "m1" }).protected, false);
});

test("v0.13.0 family-carpool: classifyCarpoolWorkspace strictly uses paymentProfileStatus + paymentCountry, ignoring region", () => {
  const accounts = [
    // Mother: banned Ultra, region=JP (Antigravity), paymentCountry=US (Family)
    { id: "m1", email: "mother@gmail.com", subscription: "Google AI Ultra", antigravityState: "restricted", region: "日本", paymentProfileStatus: "has_profile", paymentCountry: "US", familyRemainingSlots: 3 },
    // Universal child: no_profile, region=TR (completely different terms region!) -> MUST be direct_universal!
    { id: "c_univ", email: "univ@gmail.com", subscription: "", antigravityState: "available", region: "土耳其", paymentProfileStatus: "no_profile", paymentCountry: "" },
    // Same-payment-country child: region=JP, paymentCountry=US -> MUST be direct_same_country!
    { id: "c_same", email: "same@gmail.com", subscription: "", antigravityState: "available", region: "日本", paymentProfileStatus: "has_profile", paymentCountry: "US" },
    // Different-payment-country child: region=US (matches mother's terms!), paymentCountry=JP (different!) -> MUST be needs_close!
    { id: "c_diff", email: "diff@gmail.com", subscription: "", antigravityState: "available", region: "美国", paymentProfileStatus: "has_profile", paymentCountry: "JP" },
    // Unprobed child
    { id: "c_unk", email: "unk@gmail.com", subscription: "", antigravityState: "available", region: "美国", paymentProfileStatus: "unknown", paymentCountry: "" },
  ];

  const cls = familyCarpool.classifyCarpoolWorkspace(accounts, "m1");
  assert.equal(cls.mothers.length, 1);
  assert.equal(cls.directReady.length, 2);
  // Universal white-card MUST be prioritized ahead of same_country
  assert.equal(cls.directReady[0].account.id, "c_univ");
  assert.equal(cls.directReady[0].category, "direct_universal");
  assert.equal(cls.directReady[1].account.id, "c_same");
  assert.equal(cls.directReady[1].category, "direct_same_country");
  // c_diff has region=US but paymentCountry=JP -> MUST be in needsClosePayment, NOT directReady!
  assert.equal(cls.needsClosePayment.length, 1);
  assert.equal(cls.needsClosePayment[0].account.id, "c_diff");
  assert.equal(cls.needsProbePayment.length, 1);
  assert.equal(cls.needsProbePayment[0].account.id, "c_unk");
});

// ============================================================================
// 3. Google Flow (nzlxg) & Google Colab (ccu-info) parsers
// ============================================================================

test("v0.13.0 credits-probe: parseFlowNzlxgResponse, DOM fallback & parseColabCcuResponse", () => {
  // Real 2026 live-captured Flow batchexecute nzlxg payload
  const flowRaw = `)]}'\n\n74\n[["wrb.fr","nzlxg","[50,2,3,3,null,50,[1797515540,251895000]]",null,null,null,"generic"]]\n`;
  const flow = creditsProbe.parseFlowNzlxgResponse(flowRaw);
  assert.equal(flow.ok, true);
  assert.equal(flow.remaining, 50);
  assert.equal(flow.total, 50);
  assert.ok(flow.resetAt.startsWith("2026-"));

  // DOM fallback
  const domFlow = creditsProbe.parseFlowDomFallback("AI Credits: 1,250 credits remaining · Google AI Ultra");
  assert.equal(domFlow.ok, true);
  assert.equal(domFlow.remaining, 1250);
  assert.match(domFlow.tier, /Pro|Ultra/i);

  // Real 2026 live-captured Colab ccu-info payload (free T4)
  const colabFreeRaw = `)]}'\n[0,0,0,["T4"],["H100","G4","A100","L4"],null,["V5E1"],["V6E1"]]`;
  const colabFree = creditsProbe.parseColabCcuResponse(colabFreeRaw);
  assert.equal(colabFree.ok, true);
  assert.equal(colabFree.ccu, 0);
  assert.equal(colabFree.tier, "Free");
  assert.deepEqual(colabFree.eligibleGpus, ["T4"]);

  // Paid Colab Pro+ payload with 500 CCU and A100/H100
  const colabProRaw = `)]}'\n[485.25,1.2,1,["T4","L4","A100","H100"],[],null,["V5E1"],[]]`;
  const colabPro = creditsProbe.parseColabCcuResponse(colabProRaw);
  assert.equal(colabPro.ok, true);
  assert.equal(colabPro.ccu, 485.25);
  assert.match(colabPro.tier, /Pro\+/i);
  assert.ok(colabPro.eligibleGpus.includes("H100"));
});

// ============================================================================
// 4. Wave B — Multi-Browser Hot-Swap (Edge/Brave), Window Tiler & Proxy Failover
// ============================================================================

test("v0.13.0 Wave B: settings & default-chrome Edge/Brave atomic backup + lossless restore", () => {
  const s = settingsMod.normalizeSettings({
    defaultNewAccountEngine: "edge",
    defaultBrowserTarget: "brave",
    edgePath: "C:\\Edge\\msedge.exe",
    bravePath: "C:\\Brave\\brave.exe",
    showCreditsBadges: false,
  });
  assert.equal(s.defaultNewAccountEngine, "edge");
  assert.equal(s.defaultBrowserTarget, "brave");
  assert.equal(s.edgePath, "C:\\Edge\\msedge.exe");
  assert.equal(s.bravePath, "C:\\Brave\\brave.exe");
  assert.equal(s.showCreditsBadges, false);

  // ProgId classification supports Edge & Brave for hot-swap
  const edgeCls = defaultChromeMod.classifyDefaultBrowserProgId("MSEdgeHTM", "");
  assert.equal(edgeCls.name, "Microsoft Edge");
  assert.equal(defaultChromeMod.resolveBrowserKindFromProgId("MSEdgeHTM", "").browserKind, "edge");
  assert.equal(defaultChromeMod.resolveBrowserKindFromProgId("MSEdgeHTM", "").supportedForHotSwap, true);
  assert.equal(defaultChromeMod.resolveBrowserKindFromProgId("BraveHTML", "").browserKind, "brave");
  assert.equal(defaultChromeMod.resolveBrowserKindFromProgId("BraveHTML", "").supportedForHotSwap, true);

  // Atomic hot-swap + 100% lossless restore for Edge User Data
  const tmp = mkTmp("caw-v013-edge-swap-");
  try {
    const dataDir = path.join(tmp, "data");
    const edgeUserData = path.join(tmp, "EdgeUserData");
    const srcProfile = path.join(tmp, "profile-a");
    fs.mkdirSync(path.join(edgeUserData, "Default"), { recursive: true });
    fs.writeFileSync(path.join(edgeUserData, "Local State"), '{"origin":"edge-user"}');
    fs.writeFileSync(path.join(edgeUserData, "Default", "Preferences"), '{"orig":true}');

    fs.mkdirSync(path.join(srcProfile, "Default"), { recursive: true });
    fs.writeFileSync(path.join(srcProfile, "Local State"), '{"account":"a@gmail.com"}');
    fs.writeFileSync(path.join(srcProfile, "Default", "Preferences"), '{"acc":"a"}');

    const mgr = defaultChromeMod.createDefaultChromeManager({
      dataDirectory: dataDir,
      browserKind: "edge",
      userDataDir: edgeUserData,
      listRunningPids: () => [],
      detectSystemDefaultBrowser: () => edgeCls,
    });
    assert.ok(mgr.statePath.endsWith("default-edge-state.json"));

    const act = mgr.activateAccount({
      account: { id: "a1", email: "a@gmail.com", browserEngine: "edge" },
      sourceProfileDir: srcProfile,
      forceClose: true,
    });
    assert.equal(act.ok, true);
    assert.equal(act.createdOriginBackup, true);
    assert.equal(act.status.browserKind, "edge");
    assert.equal(act.status.browserLabel, "Microsoft Edge");
    assert.equal(JSON.parse(fs.readFileSync(path.join(edgeUserData, "Local State"), "utf8")).account, "a@gmail.com");

    const rest = mgr.restoreOriginal({ forceClose: true });
    assert.equal(rest.ok, true);
    assert.equal(rest.status.active, false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(edgeUserData, "Local State"), "utf8")).origin, "edge-user");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("v0.13.0 Wave B: window-tiler computeGridRects fits 1..9 windows strictly inside workArea", () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.deepEqual(windowTiler.computeGridRects(0, workArea), []);

  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const rects = windowTiler.computeGridRects(n, workArea, 6);
    assert.equal(rects.length, n);
    for (const r of rects) {
      assert.ok(r.x >= workArea.x, `x>=0 for n=${n}`);
      assert.ok(r.y >= workArea.y, `y>=0 for n=${n}`);
      assert.ok(r.width >= 240, `width>=240 for n=${n}`);
      assert.ok(r.height >= 180, `height>=180 for n=${n}`);
      assert.ok(r.x + r.width <= workArea.x + workArea.width, `no right overflow for n=${n}`);
      assert.ok(r.y + r.height <= workArea.y + workArea.height, `no bottom overflow for n=${n}`);
    }
  }
  // 2 windows -> side-by-side 2x1
  const two = windowTiler.computeGridRects(2, workArea, 6);
  assert.equal(two[0].y, two[1].y);
  assert.ok(two[1].x > two[0].x + two[0].width);
});

test("v0.13.0 Wave B: planProxyFailover replaces dead & AGY-conflict proxies by same-country + lowest-load", () => {
  const pool = [
    { id: "p_dead_us", name: "US-Dead", host: "1.1.1.1", exitRegion: "US", lastOk: false, lastLatencyMs: 0 },
    { id: "p_used_us", name: "US-Used", host: "2.2.2.2", exitRegion: "US", lastOk: true, lastLatencyMs: 90 },
    { id: "p_ok_us_busy", name: "US-Busy", host: "3.3.3.3", exitRegion: "US", lastOk: true, lastLatencyMs: 60 },
    { id: "p_ok_us_idle", name: "US-Idle", host: "4.4.4.4", exitRegion: "US", lastOk: true, lastLatencyMs: 110 },
    { id: "p_ok_jp_idle", name: "JP-Idle", host: "5.5.5.5", exitRegion: "JP", lastOk: true, lastLatencyMs: 40 },
  ];
  const accounts = [
    { id: "a1", email: "a1@gmail.com", networkMode: "proxy", proxyId: "p_dead_us", exitRegion: "US" },
    { id: "a2", email: "a2@gmail.com", networkMode: "proxy", proxyId: "p_used_us", exitRegion: "US" },
    { id: "a3", email: "a3@gmail.com", networkMode: "proxy", proxyId: "p_ok_us_busy", exitRegion: "US" },
    { id: "a4", email: "a4@gmail.com", networkMode: "proxy", proxyId: "p_ok_us_busy", exitRegion: "US" },
  ];
  const usedHosts = {
    "2.2.2.2": { email: "someone-else@gmail.com", accountId: "other-id" },
  };

  const plan = waveAMod.planProxyFailover({
    accounts,
    pool,
    usedHosts,
    deadProxyIds: ["p_dead_us"],
    options: { includeDead: true, includeAgyConflict: true, preferSameRegion: true, avoidAgyUsed: true },
  });

  assert.equal(plan.affectedCount, 2);
  assert.equal(plan.replaceableCount, 2);
  const forA1 = plan.items.find((i) => i.accountId === "a1");
  const forA2 = plan.items.find((i) => i.accountId === "a2");
  // a1 (dead US) should pick US-Idle (same country, unused, load 0 -> 1) over JP-Idle or US-Busy (load 2)
  assert.equal(forA1.newProxyId, "p_ok_us_idle");
  assert.equal(forA1.regionMatched, true);
  // a2 (AGY conflict US) should also avoid 2.2.2.2 and pick a healthy US node
  assert.ok(forA2.newProxyId === "p_ok_us_idle" || forA2.newProxyId === "p_ok_us_busy");
  assert.equal(forA2.regionMatched, true);

  // detectInstalledBrowsers returns all 4 keys cleanly
  const det = browserMod.detectInstalledBrowsers({});
  assert.ok(det.chrome && det.edge && det.brave && det.shardx);
});

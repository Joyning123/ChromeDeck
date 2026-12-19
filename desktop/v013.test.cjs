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
const autoOAuth = require("./auto-oauth.cjs");
const autofill = require("./autofill.cjs");
const antigravitySwitchMod = require("./antigravity-switch.cjs");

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

  // Default motherScope is available_ultra (excludes restricted & family members)
  const clsDefault = familyCarpool.classifyCarpoolWorkspace([
    ...accounts,
    { id: "m_ok", email: "ok.mother@gmail.com", subscription: "Google AI Ultra", antigravityState: "available", familyRole: "", paymentProfileStatus: "has_profile", paymentCountry: "US" },
    { id: "m_mem", email: "member.ultra@gmail.com", subscription: "Google AI Ultra", antigravityState: "available", familyRole: "member", paymentProfileStatus: "no_profile", paymentCountry: "" },
  ]);
  assert.deepEqual(clsDefault.mothers.map((m) => m.account.id), ["m_ok"]);

  const cls = familyCarpool.classifyCarpoolWorkspace(accounts, "m1", { motherScope: "banned_ultra" });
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
    quotaStyle: "rings",
  });
  assert.equal(s.defaultNewAccountEngine, "edge");
  assert.equal(s.defaultBrowserTarget, "brave");
  assert.equal(s.edgePath, "C:\\Edge\\msedge.exe");
  assert.equal(s.bravePath, "C:\\Brave\\brave.exe");
  assert.equal(s.showCreditsBadges, false);
  assert.equal(s.quotaStyle, "rings");
  assert.equal(settingsMod.normalizeSettings({ quotaStyle: "invalid_style" }).quotaStyle, "grid_2x2");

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

// ============================================================================
// 8. v0.13.1 Bugfix regressions: 2FA auto-selection, payments reauth, store & family isManager
// ============================================================================

test("v0.13.1 auto-oauth: selects 2FA by data-challengetype=6, retries hydration miss, clicks Try another way on 2SV pages", () => {
  const credsTotp = { email: "u@gmail.com", password: "pw", recoveryEmail: "rec@gmail.com", hasTotp: true };
  const credsNoFallback = { email: "u@gmail.com", password: "pw", recoveryEmail: "", hasTotp: false };

  // 1) data-challengetype="6" 跨语种精准选中（跳过不可用项）
  const byCt6 = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/challenge/selection?TL=1",
    bodyText: "Choose how you want to sign in",
    options: [
      { index: 0, challengeType: "39", unavailable: false, text: "Tap Yes on your phone or tablet" },
      { index: 1, challengeType: "6", unavailable: true, text: "Google Authenticator (currently unavailable)" },
      { index: 2, challengeType: "6", unavailable: false, text: "Obscure localized app code label" },
    ],
  }, credsTotp, {});
  assert.equal(byCt6.action, "click_option");
  assert.equal(byCt6.step, "select_totp");
  assert.equal(byCt6.optionIndex, 2);
  assert.equal(byCt6.challengeType, "6");

  // 2) 中文精简文案「从 Google 验证器获取验证码」（无「身份」二字）亦能命中
  const zhShort = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/challenge/selection?TL=2",
    bodyText: "选择登录方式",
    options: [
      { index: 0, text: "在手机上点按是" },
      { index: 1, text: "从 Google 验证器获取验证码" },
    ],
  }, credsTotp, {});
  assert.equal(zhShort.action, "click_option");
  assert.equal(zhShort.optionIndex, 1);

  // 3) 水合点空后超过 3.8s 允许安全重试第 2 次
  const selRetry = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/challenge/selection?TL=2",
    bodyText: "选择登录方式",
    options: [{ index: 0, challengeType: "6", text: "使用验证器应用" }],
  }, credsTotp, { select_totp: 1 }, { sameUrlMs: 5000, sinceLastActionMs: 4200 });
  assert.equal(selRetry.action, "click_option");
  assert.equal(selRetry.step, "select_totp");

  // 4) 可切换 2SV 页（ipp / az / sk / wa / ootp / 含手机文案的 dp）：存有 TOTP 时点「试试其他方式」而非提前 phone_or_qr 放弃
  for (const pathSeg of ["ipp", "az", "sk", "wa", "ootp", "dp"]) {
    const res = autoOAuth.classifyGooglePage({
      url: `https://accounts.google.com/v3/signin/challenge/${pathSeg}?TL=3`,
      bodyText: "Verify your phone 短信验证码",
      inputs: [],
      buttons: [{ index: 0, text: "试试其他方式" }],
      options: [],
    }, credsTotp, {});
    assert.equal(res.action, "click_button", `expected click_button on /challenge/${pathSeg}`);
    assert.equal(res.step, "try_another_way");
  }

  // 5) 严格安全边界：无 TOTP/辅邮时的 /challenge/ipp、以及 /challenge/iap/qrcode、uplevelingstep 仍立刻 manual_required
  const noFbIpp = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/challenge/ipp?TL=4",
    bodyText: "短信验证码",
    inputs: [],
    buttons: [{ index: 0, text: "试试其他方式" }],
  }, credsNoFallback, {});
  assert.equal(noFbIpp.action, "manual_required");
  assert.equal(noFbIpp.code, "phone_or_qr");

  const qrHard = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/challenge/iap/qrcode?TL=5",
    bodyText: "Scan the QR code",
    hasQrCode: true,
    buttons: [{ index: 0, text: "Try another way" }],
  }, credsTotp, {});
  assert.equal(qrHard.action, "manual_required");
  assert.equal(qrHard.code, "phone_or_qr");

  const uplevelHard = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/uplevelingstep/selection?TL=6",
    bodyText: "Verify it's you",
    buttons: [{ index: 0, text: "Try another way" }],
  }, credsTotp, {});
  assert.equal(uplevelHard.action, "manual_required");
  assert.equal(uplevelHard.code, "phone_or_qr");

  // 6) 选择页折叠隐藏选项时，先点一次「更多验证方法」展开
  const moreWays = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/challenge/selection?TL=7",
    bodyText: "Choose how you want to sign in",
    options: [{ index: 0, text: "Tap Yes on your phone" }],
    buttons: [{ index: 0, text: "More ways to verify" }],
  }, credsTotp, {});
  assert.equal(moreWays.action, "click_button");
  assert.equal(moreWays.step, "more_ways");
});

test("v0.13.1 autofill: foreground UIA switches to Try another way and selects 2FA on /challenge/selection", () => {
  const credsTotp = { email: "u@gmail.com", password: "pw", recoveryEmail: "", hasTotp: true };
  const credsNone = { email: "u@gmail.com", password: "pw", recoveryEmail: "", hasTotp: false };

  // 1) /challenge/dp 有 TOTP -> 点「试试其他方式」
  const dpAct = autofill.detectPageAction({
    found: true,
    url: "accounts.google.com/v3/signin/challenge/dp",
    title: "2-Step Verification",
    edits: [],
    buttons: [{ index: 0, name: "Try another way", autoId: "" }],
    options: [],
  }, credsTotp, new Set());
  assert.equal(dpAct.action, "click_button");
  assert.equal(dpAct.step, "try_another_way");

  // 2) /challenge/dp 无 TOTP -> 严格 pause_captcha
  const dpNoCreds = autofill.detectPageAction({
    found: true,
    url: "accounts.google.com/v3/signin/challenge/dp",
    title: "2-Step Verification",
    edits: [],
    buttons: [{ index: 0, name: "Try another way", autoId: "" }],
    options: [],
  }, credsNone, new Set());
  assert.equal(dpNoCreds.action, "pause_captcha");

  // 3) /challenge/selection 通过 UIA Hyperlink/ListItem 自动选 2FA（跳过不可用项）
  const selAct = autofill.detectPageAction({
    found: true,
    url: "accounts.google.com/v3/signin/challenge/selection",
    title: "选择登录方式",
    edits: [],
    buttons: [],
    options: [
      { index: 0, name: "Google 验证器（目前不可用）", controlType: "ListItem" },
      { index: 1, name: "从 Google 验证器获取验证码", controlType: "Hyperlink" },
    ],
  }, credsTotp, new Set());
  assert.equal(selAct.action, "click_option");
  assert.equal(selAct.step, "select_totp");
  assert.equal(selAct.optionIndex, 1);
});

test("v0.13.1 profile-probe + store + switcher: payments reauth 2FA selection, family isManager, non-negative slots & dynamic browser manager", () => {
  // 1) Payments reauth: Passkey -> Try another way -> Selection ct=6 -> TOTP
  const passkeyStep = profileProbe.detectPaymentsReauthStep({
    ready: "complete",
    href: "https://accounts.google.com/v3/signin/challenge/pk?hl=en",
    text: "Use your passkey to confirm it’s really you",
    buttons: [{ tag: "BUTTON", text: "Try another way", cx: 500, cy: 600 }],
    options: [],
    inputs: [],
  }, { password: "pw", totpSecret: "JBSWY3DPEHPK3PXP" }, new Set(["click_verify"]));
  assert.equal(passkeyStep.action, "click_element");
  assert.equal(passkeyStep.step, "try_another_way");

  const selStep = profileProbe.detectPaymentsReauthStep({
    ready: "complete",
    href: "https://accounts.google.com/v3/signin/challenge/selection?hl=zh-CN",
    text: "选择验证方式",
    buttons: [],
    options: [
      { challengeType: "39", unavailable: false, text: "在手机上点按是", cx: 500, cy: 300 },
      { challengeType: "6", unavailable: false, text: "验证器应用", cx: 500, cy: 400 },
    ],
    inputs: [],
  }, { password: "pw", totpSecret: "JBSWY3DPEHPK3PXP" }, new Set(["click_verify", "try_another_way"]));
  assert.equal(selStep.action, "click_element");
  assert.equal(selStep.step, "select_totp");
  assert.equal(selStep.target.cy, 400);

  // 2) parseFamilyDetailsPage accurately distinguishes manager vs member vs unknown
  const mgrFam = profileProbe.parseFamilyDetailsPage({
    href: "https://myaccount.google.com/family/details?hl=en",
    text: "Your family group\nSend invitations (5 invitations left)\nMother Family manager",
    links: [
      { href: "https://myaccount.google.com/family/member/g/111", text: "Mother Family manager" },
      { href: "https://myaccount.google.com/family/invitemembers", text: "Send invitations" },
    ],
  });
  assert.equal(mgrFam.hasFamilyGroup, true);
  assert.equal(mgrFam.isManager, true);

  const memFam = profileProbe.parseFamilyDetailsPage({
    href: "https://myaccount.google.com/family/details?hl=en",
    text: "Your family group\nMother Family manager\nChild Member\nLeave family group",
    links: [
      { href: "https://myaccount.google.com/family/member/g/111", text: "Mother Family manager" },
      { href: "https://myaccount.google.com/family/member/g/222", text: "Child Member" },
    ],
  });
  assert.equal(memFam.hasFamilyGroup, true);
  assert.equal(memFam.isManager, false);

  // 3) store: negative familyRemainingSlots (-1) normalizes to null, NEVER 0 ("已满员")
  const dir = mkTmp("caw-v0131-slots-");
  const s = storeMod.createStore(dir);
  try {
    const saved = s.save({ email: "mother-slots@gmail.com", familyRemainingSlots: -1 });
    assert.equal(saved.familyRemainingSlots, null);
    const savedZero = s.save({ email: "mother-slots@gmail.com", familyRemainingSlots: 0 }, saved.id);
    assert.equal(savedZero.familyRemainingSlots, 0);
  } finally {
    try { s.close(); } catch { /* ignore */ }
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 4) antigravity-switch supports dynamic getDefaultChromeManager getter
  const swDir = mkTmp("caw-v0131-sw-");
  try {
    let activeKind = "chrome";
    const fakeMgrs = {
      chrome: { getStatus: () => ({ available: false }) },
      edge: { getStatus: () => ({ available: true }) },
    };
    const switcher = antigravitySwitchMod.createAntigravitySwitcher({
      dataDirectory: swDir,
      getDefaultChromeManager: () => fakeMgrs[activeKind],
      listPids: () => [],
      listLanguageServerPids: () => [],
      readSystemCredential: () => null,
    });
    assert.equal(switcher.detectEnvironment().supportsDefaultChromeSwitch, false);
    activeKind = "edge";
    assert.equal(switcher.detectEnvironment().supportsDefaultChromeSwitch, true);
  } finally {
    fs.rmSync(swDir, { recursive: true, force: true });
  }
});

test("v0.13.1 live-verified regressions: /confirmidentifier, /challenge/skotp, close-payment pre-popup modal & wipeout blocked", () => {
  const credsTotp = { email: "u@gmail.com", password: "pw", recoveryEmail: "", hasTotp: true };

  // 1) /v3/signin/confirmidentifier (expired session, hidden input + Next button) across auto-oauth, autofill, profile-probe
  const aoConfirm = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/confirmidentifier?flowName=GlifWebSignIn",
    bodyText: "Verify it’s you. Please sign in again to continue.",
    inputs: [{ index: 0, type: "hidden", id: "identifierId", name: "identifier", visible: false }],
    buttons: [{ index: 0, id: "", text: "Next" }],
    options: [],
  }, credsTotp, {});
  assert.equal(aoConfirm.action, "click_button");
  assert.equal(aoConfirm.step, "confirm_identifier");

  const afConfirm = autofill.detectPageAction({
    found: true,
    url: "accounts.google.com/v3/signin/confirmidentifier",
    title: "Sign in - Google Accounts",
    edits: [],
    buttons: [{ index: 0, name: "Next", autoId: "" }],
    options: [],
  }, credsTotp, new Set());
  assert.equal(afConfirm.action, "click_button");
  assert.equal(afConfirm.step, "confirm_identifier");

  const ppConfirm = profileProbe.detectPaymentsReauthStep({
    ready: "complete",
    href: "https://accounts.google.com/v3/signin/confirmidentifier?hl=zh-CN",
    text: "请验证您的身份 下一步",
    buttons: [{ tag: "BUTTON", text: "下一步", cx: 800, cy: 500 }],
    options: [],
    inputs: [],
  }, { password: "pw", totpSecret: "JBSWY3DPEHPK3PXP" }, new Set());
  assert.equal(ppConfirm.action, "click_element");
  assert.equal(ppConfirm.step, "confirm_identifier");

  // 2) /v3/signin/challenge/skotp (g.co/sc security key OTP) switches to Try another way, NEVER fills TOTP into securityKeyOtpInputId
  const aoSkotp = autoOAuth.classifyGooglePage({
    url: "https://accounts.google.com/v3/signin/challenge/skotp?TL=abc",
    bodyText: "要获取您的验证码，请在新的浏览器窗口中前往 g.co/sc 输入验证码",
    inputs: [{ index: 0, type: "tel", id: "securityKeyOtpInputId", name: "Pin", ariaLabel: "输入验证码", visible: true }],
    buttons: [{ index: 0, text: "下一步" }, { index: 1, text: "试试其他方式" }],
    options: [],
  }, credsTotp, {});
  assert.equal(aoSkotp.action, "click_button");
  assert.equal(aoSkotp.step, "try_another_way");

  const ppSkotp = profileProbe.detectPaymentsReauthStep({
    ready: "complete",
    href: "https://accounts.google.com/v3/signin/challenge/skotp?TL=abc",
    text: "要获取您的验证码，请在新的浏览器窗口中前往 g.co/sc",
    inputs: [{ type: "tel", id: "securityKeyOtpInputId", name: "Pin", aria: "输入验证码", cx: 794, cy: 466 }],
    buttons: [{ tag: "BUTTON", text: "下一步", cx: 800, cy: 520 }, { tag: "BUTTON", text: "试试其他方式", cx: 600, cy: 520 }],
    options: [],
  }, { password: "pw", totpSecret: "JBSWY3DPEHPK3PXP" }, new Set(["password"]));
  assert.equal(ppSkotp.action, "click_element");
  assert.equal(ppSkotp.step, "try_another_way");

  // 3) Pre-popup "验证是您本人 — 系统会打开一个新窗口供您登录" modal button detection
  const modalBtnZh = profileProbe.findCloseReauthModalButton([{
    txt: "验证是您本人 如需继续操作，请验证您的身份。系统会打开一个新窗口供您登录。 取消验证 下一步",
    buttons: [
      { text: "取消验证", disabled: false, cx: 760, cy: 468 },
      { text: "下一步", disabled: false, cx: 880, cy: 468 },
    ],
  }]);
  assert.ok(modalBtnZh);
  assert.equal(modalBtnZh.text, "下一步");
  assert.equal(modalBtnZh.cx, 880);

  // 4) Real wipeout blocked wording ("在关闭您的支付资料之前，请先解决以下问题。您有处于有效状态的订阅或服务。Google Ads")
  const blocked = profileProbe.parseWipeoutDialogState(
    "关闭您的支付资料 在关闭您的支付资料之前，请先解决以下问题。 您有处于有效状态的订阅或服务。要关闭您的支付资料，请先关闭这些订阅或服务。 Google Ads 了解如何关闭 确定",
    [{ tag: "DIV", role: "button", vis: true, disabled: false, text: "确定" }],
  );
  assert.equal(blocked.status, "blocked");
  assert.ok(blocked.reason.includes("Google Ads"));

  // 5) parsePaymentProfileDetails does not swallow next label "账号类型" when country value is still empty
  const partialDet = profileProbe.parsePaymentProfileDetails({
    iframeTexts: ["支付资料\n支付资料 ID\n1151-0821-0571\n国家/地区\n账号类型\n组织"],
  });
  assert.equal(partialDet.profileId, "1151-0821-0571");
  assert.equal(partialDet.country, "");
});

test("v0.13.1 browser + default-chrome: sanitizes -2400,-2400 offscreen window_placement while preserving valid multi-monitor bounds", () => {
  // 1) Pure placement classifier
  assert.equal(browserMod.isOffscreenWindowPlacement({
    left: -2400, top: -2400, right: -1120, bottom: -1500,
    work_area_left: 0, work_area_top: 0, work_area_right: 2560, work_area_bottom: 1440,
  }), true);
  // Valid left-hand secondary monitor (top >= 0, bottom > 100) must NOT be treated as offscreen
  assert.equal(browserMod.isOffscreenWindowPlacement({
    left: -1200, top: 80, right: 80, bottom: 980,
    work_area_left: -1920, work_area_top: 0, work_area_right: 0, work_area_bottom: 1040,
  }), false);
  assert.equal(browserMod.isOffscreenWindowPlacement({
    left: 100, top: 60, right: 1380, bottom: 860,
    work_area_left: 0, work_area_top: 0, work_area_right: 2560, work_area_bottom: 1440,
  }), false);

  // 2) brandProfile + copyLoginStateTree both pull poisoned -2400,-2400 back on-screen
  const tmpRoot = mkTmp("caw-v0131-wp-");
  try {
    const profDir = path.join(tmpRoot, "prof");
    fs.mkdirSync(path.join(profDir, "Default"), { recursive: true });
    const poisonedPrefs = {
      browser: {
        window_placement: {
          left: -2400, top: -2400, right: -1120, bottom: -1500, maximized: false,
          work_area_left: 0, work_area_top: 0, work_area_right: 2560, work_area_bottom: 1440,
        },
      },
    };
    fs.writeFileSync(path.join(profDir, "Default", "Preferences"), JSON.stringify(poisonedPrefs), "utf8");

    // Copy to default-chrome target BEFORE sanitizing source -> destination must be sanitized!
    const dstDir = path.join(tmpRoot, "default-chrome");
    defaultChromeMod.copyLoginStateTree(profDir, dstDir);
    const dstPrefs = JSON.parse(fs.readFileSync(path.join(dstDir, "Default", "Preferences"), "utf8"));
    assert.ok(dstPrefs.browser.window_placement.left >= 80);
    assert.ok(dstPrefs.browser.window_placement.top >= 48);
    assert.equal(dstPrefs.browser.window_placement.right - dstPrefs.browser.window_placement.left, 1280);
    assert.equal(dstPrefs.browser.window_placement.bottom - dstPrefs.browser.window_placement.top, 900);

    // Foreground brandProfile sanitizes source profile in place & returns sanitizedPlacement=true
    const res = browserMod.brandProfile(profDir, { id: "acc-1", email: "a@gmail.com" }, { keepOffscreenPlacement: false });
    assert.equal(res.sanitizedPlacement, true);
    const fixedPrefs = JSON.parse(fs.readFileSync(path.join(profDir, "Default", "Preferences"), "utf8"));
    assert.ok(fixedPrefs.browser.window_placement.left >= 80);
    assert.ok(fixedPrefs.browser.window_placement.top >= 48);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

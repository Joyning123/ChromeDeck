"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const rt = require("./rt.cjs");
const oauthDetect = require("./oauth-detect.cjs");
const httpProto = require("./http-proto.cjs");

test("v0.14.0: OAuth share token encode/decode round-trip and parseOAuthClientJson support", () => {
  const sampleId = "123456789012-abcdefghijklmnop1234567890abcdef.apps.googleusercontent.com";
  const sampleSec = "FAKE_SEC_TEST_12345678901234567890";
  const token = oauthDetect.encodeOAuthShareToken({ clientId: sampleId, clientSecret: sampleSec });
  assert.ok(token.startsWith("cdeck-oauth://v1."));

  const decoded = oauthDetect.decodeOAuthShareToken(`  这是群友分享的配置口令：${token} 请粘贴到工作台 `);
  assert.ok(decoded);
  assert.equal(decoded.clientId, sampleId);
  assert.equal(decoded.clientSecret, sampleSec);
  assert.equal(decoded.sourceType, "share_token");

  const parsedViaRt = rt.parseOAuthClientJson(`分享给你 ${token}`);
  assert.equal(parsedViaRt.clientId, sampleId);
  assert.equal(parsedViaRt.clientSecret, sampleSec);
  assert.equal(parsedViaRt.sourceType, "share_token");
});

test("v0.14.0: scanBinaryForOAuthCandidates slices exact 35-char Go .rodata secrets without null terminators", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "caw-v014-scan-"));
  try {
    const fakeBin = path.join(dir, "language_server.exe");
    const fakeAsar = path.join(dir, "app.asar");
    const fakeId = "1071006060591-testmockclientid1234567890abcd.apps.googleusercontent.com";
    const fakeId2 = "999999999999-otherclientid1234567890abcdefg.apps.googleusercontent.com";
    const secA = "GOCSPX-" + "a".repeat(28);
    const secB = "GOCSPX-" + "b".repeat(28);
    // 模拟 Go .rodata 无 \0 拼接相邻字符串
    const payload = `HEADER${secA}TrailingRodataGarbage${secB}MoreBytes${fakeId2}XYZ${fakeId}END`;
    fs.writeFileSync(fakeBin, payload, "latin1");
    fs.writeFileSync(fakeAsar, `{"client":"${fakeId}"}`, "latin1");

    const found = oauthDetect.scanBinaryForOAuthCandidates(fakeBin, fakeAsar);
    assert.equal(found.clientIds[0], fakeId, "primary Antigravity clientId should rank first");
    assert.equal(found.clientSecrets.length, 2);
    assert.equal(found.clientSecrets[0], secA);
    assert.equal(found.clientSecrets[1], secB);
    assert.equal(found.clientSecrets[0].length, 35);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("v0.14.0: detectLocalOAuthClient pairs verified secret via invalid_grant probe", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "caw-v014-detect-"));
  try {
    const binDir = path.join(dir, "resources", "bin");
    fs.mkdirSync(binDir, { recursive: true });
    const fakeBin = path.join(binDir, "language_server.exe");
    const fakeId = "1071006060591-mockverifiedid1234567890abcdef.apps.googleusercontent.com";
    const wrongSec = "GOCSPX-" + "x".repeat(28);
    const rightSec = "GOCSPX-" + "y".repeat(28);
    fs.writeFileSync(fakeBin, `${wrongSec}ABC${rightSec}DEF${fakeId}GHI`, "latin1");

    const mockFetch = async (_url, opts) => {
      const body = String(opts?.body || "");
      const ok = body.includes(encodeURIComponent(rightSec));
      return {
        ok: false,
        status: ok ? 400 : 401,
        text: async () => JSON.stringify(ok
          ? { error: "invalid_grant", error_description: "Bad Request" }
          : { error: "invalid_client", error_description: "The provided client secret is invalid." }),
      };
    };

    const res = await oauthDetect.detectLocalOAuthClient({ fetchImpl: mockFetch, customDir: dir });
    assert.equal(res.ok, true);
    assert.equal(res.clientId, fakeId);
    assert.equal(res.clientSecret, rightSec);
    assert.equal(res.source, "antigravity_local");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("v0.14.0: http-proto CookieJar domain matching, Set-Cookie absorption, and SAPISIDHASH", () => {
  const jar = httpProto.createCookieJar([
    { host: ".google.com", name: "SID", value: "sid-val" },
    { host: ".google.com", name: "SAPISID", value: "sap-val" },
    { host: "accounts.google.com", name: "LSID", value: "lsid-val" },
  ]);

  const acctHdr = jar.headerFor("accounts.google.com");
  assert.ok(acctHdr.includes("SID=sid-val"));
  assert.ok(acctHdr.includes("LSID=lsid-val"));

  const flowHdr = jar.headerFor("flow.google.com");
  assert.ok(flowHdr.includes("SID=sid-val"));
  assert.ok(!flowHdr.includes("LSID="));

  jar.absorbSetCookies([
    "FLOW_TOK=abc123; Path=/; HttpOnly",
    "SID=sid-new; Domain=.google.com; Path=/",
    "LSID=gone; Max-Age=0; Path=/",
  ], "flow.google.com");
  assert.ok(jar.headerFor("flow.google.com").includes("FLOW_TOK=abc123"));
  assert.ok(jar.headerFor("one.google.com").includes("SID=sid-new"));
  assert.ok(!jar.headerFor("one.google.com").includes("FLOW_TOK="));

  const sapHash = jar.sapisidHash("https://one.google.com");
  assert.match(sapHash, /^SAPISIDHASH \d+_[0-9a-f]{40}$/);
});

test("v0.14.0: parseElectronProxyResolution handles PROXY, SOCKS5, and DIRECT", () => {
  assert.equal(httpProto.parseElectronProxyResolution("DIRECT"), "");
  assert.equal(httpProto.parseElectronProxyResolution("PROXY 127.0.0.1:7897; DIRECT"), "http://127.0.0.1:7897");
  assert.equal(httpProto.parseElectronProxyResolution("SOCKS5 127.0.0.1:10808; DIRECT"), "socks5://127.0.0.1:10808");
  assert.equal(httpProto.parseElectronProxyResolution("HTTPS proxy.example.com:8443"), "https://proxy.example.com:8443");
});

test("v0.14.0: extractOAuthCallbackFromBatchResponse unescapes nested batchexecute callback URL", () => {
  const inner = '[[3,[1,"http://localhost:51121/oauth-callback?state=st999\\u0026code=4/0AbCdEf_TestCode\\u0026scope=openid"]]]';
  const envelope = `)]}'\n123\n${JSON.stringify([["wrb.fr", "qu7pO", inner, null, null, null, "generic"]])}`;
  const cbUrl = httpProto.extractOAuthCallbackFromBatchResponse(envelope, 51121);
  assert.ok(cbUrl.startsWith("http://localhost:51121/oauth-callback?"));
  const parsed = new URL(cbUrl);
  assert.equal(parsed.searchParams.get("state"), "st999");
  assert.equal(parsed.searchParams.get("code"), "4/0AbCdEf_TestCode");
});

test("v0.14.0: parseFamilyDetailsHtml detects manager, member, and none states", () => {
  const mgrHtml = `<html><body>You're the family manager. Send invitations! 3 invitations left <a href="/family/member/g/111">a</a><a href="/family/member/g/222">b</a> foo@gmail.com bar@gmail.com</body></html>`;
  const mgr = httpProto.parseFamilyDetailsHtml("https://myaccount.google.com/family/details?hl=en", mgrHtml, "foo@gmail.com");
  assert.equal(mgr.signedIn, true);
  assert.equal(mgr.role, "manager");
  assert.equal(mgr.remainingSlots, 3);
  assert.deepEqual(mgr.memberEmails, ["bar@gmail.com"]);

  const noneHtml = `<html><body>Create a family group. Get started</body></html>`;
  const none = httpProto.parseFamilyDetailsHtml("https://myaccount.google.com/family/details?hl=en", noneHtml, "foo@gmail.com");
  assert.equal(none.signedIn, true);
  assert.equal(none.role, "none");
  assert.equal(none.remainingSlots, 5);

  const loggedOut = httpProto.parseFamilyDetailsHtml("https://accounts.google.com/v3/signin/identifier", "<html></html>", "foo@gmail.com");
  assert.equal(loggedOut.signedIn, false);
});

test("v0.14.0: rt vault beginBatch/endBatch batches disk writes cleanly and preserves all concurrent records", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "caw-v014-vault-"));
  try {
    const vault = rt.createVault({ directory: dir, cipher: null });
    vault.beginBatch();
    for (let i = 0; i < 15; i++) {
      vault.put(`acc-${i}`, { email: `u${i}@gmail.com`, refreshToken: `1//tok-${i}`, checkStatus: "available" });
    }
    // 15 项在 batch 内应已可读
    assert.equal(vault.get("acc-14").email, "u14@gmail.com");
    vault.endBatch();

    // 重新实例化校验全部落盘成功
    const vault2 = rt.createVault({ directory: dir, cipher: null });
    assert.equal(vault2.list().items.length, 15);
    assert.equal(vault2.get("acc-0").refreshToken, "1//tok-0");
    assert.equal(vault2.get("acc-14").refreshToken, "1//tok-14");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("v0.14.0: checkAntigravityAccount runs parallel load+quota and skips fetchAvailableModels when direct ping succeeds", async () => {
  const calledPaths = [];
  const mockFetch = async (url) => {
    const u = new URL(url);
    calledPaths.push(u.pathname);
    if (u.pathname.includes("loadCodeAssist")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          cloudaicompanionProject: "proj-cached-1",
          currentTier: { id: "g1-ultra-tier", name: "AI Ultra" },
        }),
      };
    }
    if (u.pathname.includes("retrieveUserQuotaSummary")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          buckets: [
            { modelId: "claude-opus-4-6-thinking", remainingFraction: 1, resetTime: "2026-12-22T00:00:00Z" },
            { modelId: "gemini-3-pro", remainingFraction: 1, resetTime: "2026-12-22T00:00:00Z" },
          ],
        }),
      };
    }
    if (u.pathname.includes("generateContent")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ response: { candidates: [{ content: { parts: [{ text: "ok" }] } }] } }),
      };
    }
    return { ok: false, status: 404, text: async () => "{}" };
  };

  const res = await rt.checkAntigravityAccount(
    { projectId: "proj-cached-1" },
    "ya29.mock-access",
    mockFetch,
    { livePing: true },
  );
  assert.equal(res.checkStatus, "available");
  assert.equal(res.pingStatus, "ok");
  assert.ok(!calledPaths.some((p) => p.includes("fetchAvailableModels")), "direct ping succeeded so fetchAvailableModels should be skipped");
});

test("v0.14.1: parseWrbEnvelope decodes valid payloads and gRPC error codes", () => {
  const okRaw = `)]}'\n95\n[["wrb.fr","ZcSlGc","[null,[[[null,null,null,3,null,null,\\"googleaccount\\",null,null,null,\\"tok_abc\\"]]]]",null,null,null,"generic"]]`;
  const rOk = httpProto.parseWrbEnvelope(okRaw, "ZcSlGc");
  assert.equal(rOk.ok, true);
  assert.equal(rOk.found, true);
  assert.equal(rOk.errorCode, 0);
  assert.ok(Array.isArray(rOk.data));

  const errRaw = `)]}'\n88\n[["wrb.fr","Wffnob",null,null,null,[9],"generic"]]`;
  const rErr = httpProto.parseWrbEnvelope(errRaw, "Wffnob");
  assert.equal(rErr.ok, false);
  assert.equal(rErr.found, true);
  assert.equal(rErr.errorCode, 9);
});

test("v0.14.1: extractPendingInvitationTokens prioritizes matching motherEmail and extracts field 11 token", () => {
  const sampleData = [
    null,
    [
      [[null, null, null, 3, null, null, "googleaccount", null, null, [[null, "other@gmail.com"]], "TOKEN_OTHER"]],
      [[null, null, null, 3, null, null, "g1", null, null, [[null, "mother.ultra@gmail.com"]], "TOKEN_MOTHER_123"]],
    ],
  ];
  const matched = httpProto.extractPendingInvitationTokens(sampleData, "mother.ultra@gmail.com");
  assert.equal(matched.items.length, 2);
  assert.equal(matched.preferred.token, "TOKEN_MOTHER_123");
  assert.equal(matched.preferred.appId, "g1");

  const fallback = httpProto.extractPendingInvitationTokens(sampleData, "notfound@gmail.com");
  assert.equal(fallback.preferred.token, "TOKEN_OTHER");
});

test("v0.14.1: parseInviteMembersResponse separates succeeded invites and per-email rejections", () => {
  const resp = [
    null,
    [
      [null, ["ok1@gmail.com"], null, 3, null, null, null, null, null, 1, "ok1@gmail.com"],
      [null, ["ok2@gmail.com"], null, 3, null, null, null, null, null, 1, "ok2@gmail.com"],
    ],
    [
      ["bad@gmail.com", [2]],
    ],
  ];
  const parsed = httpProto.parseInviteMembersResponse(resp, ["ok1@gmail.com", "ok2@gmail.com", "bad@gmail.com"]);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.invitedEmails, ["ok1@gmail.com", "ok2@gmail.com"]);
  assert.equal(parsed.failedItems.length, 1);
  assert.equal(parsed.failedItems[0].email, "bad@gmail.com");
  assert.equal(parsed.failedItems[0].code, 2);
});

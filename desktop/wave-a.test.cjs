"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");

const waveA = require("./wave-a.cjs");
const { buildZip } = require("./zip.cjs");

/**
 * 构造一个标准 Deflate 压缩的迷你 ZIP/XLSX 二进制，用于验证零依赖 XLSX 解析器
 */
function buildDeflateZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), "utf8");
    const compBuf = zlib.deflateRawSync(rawBuf);
    const crc = zlib.crc32 ? zlib.crc32(rawBuf) >>> 0 : 0;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(8, 8); // Deflate
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    localParts.push(lfh, nameBuf, compBuf);

    const cdfh = Buffer.alloc(46);
    cdfh.writeUInt32LE(0x02014b50, 0);
    cdfh.writeUInt16LE(20, 4);
    cdfh.writeUInt16LE(20, 6);
    cdfh.writeUInt16LE(0, 8);
    cdfh.writeUInt16LE(8, 10); // Deflate
    cdfh.writeUInt32LE(crc, 16);
    cdfh.writeUInt32LE(compBuf.length, 20);
    cdfh.writeUInt32LE(rawBuf.length, 24);
    cdfh.writeUInt16LE(nameBuf.length, 28);
    cdfh.writeUInt16LE(0, 30);
    cdfh.writeUInt16LE(0, 32);
    cdfh.writeUInt32LE(offset, 42);
    centralParts.push(cdfh, nameBuf);

    offset += lfh.length + nameBuf.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

test("evaluateProxyReclaim: 按封号/已出售/无周额度精准命中，排除未测额度与过时重置记录", () => {
  const nowMs = Date.parse("2026-12-12T06:00:00Z");
  const accounts = [
    { id: "a1", email: "banned@gmail.com", networkMode: "proxy", proxyId: "p1", proxyLabel: "US-1", antigravityState: "restricted", accountGroup: "A", tags: [] },
    { id: "a2", email: "sold@gmail.com", networkMode: "proxy", proxyId: "p1", proxyLabel: "US-1", antigravityState: "available", accountGroup: "已出售", tags: [] },
    { id: "a3", email: "zero@gmail.com", networkMode: "proxy", proxyId: "p2", proxyLabel: "US-2", antigravityState: "available", accountGroup: "A", tags: [] },
    { id: "a4", email: "zero-round@gmail.com", networkMode: "proxy", proxyId: "p2", proxyLabel: "US-2", antigravityState: "available", accountGroup: "A", tags: [] },
    { id: "a5", email: "point8@gmail.com", networkMode: "proxy", proxyId: "p2", proxyLabel: "US-2", antigravityState: "available", accountGroup: "A", tags: [] },
    { id: "a6", email: "stale-zero@gmail.com", networkMode: "proxy", proxyId: "p2", proxyLabel: "US-2", antigravityState: "available", accountGroup: "A", tags: [] },
    { id: "a7", email: "no-quota-yet@gmail.com", networkMode: "proxy", proxyId: "p2", proxyLabel: "US-2", antigravityState: "unknown", accountGroup: "A", tags: [] },
    { id: "a8", email: "unbound-banned@gmail.com", networkMode: "system", proxyId: "", proxyLabel: "", antigravityState: "restricted", accountGroup: "A", tags: [] },
    { id: "a9", email: "overlap@gmail.com", networkMode: "proxy", proxyId: "p1", proxyLabel: "US-1", antigravityState: "restricted", accountGroup: "已出售", tags: ["人脸"] },
    { id: "a10", email: "ineligible@gmail.com", networkMode: "proxy", proxyId: "p1", proxyLabel: "US-1", antigravityState: "ineligible", accountGroup: "", tags: ["无法降级"] },
  ];
  const usageAccounts = {
    a3: { quotas: [{ group: "Gemini Models", weekPercent: 0, weekReset: "2026-12-16T00:00:00Z" }] },
    a4: { quotas: [{ group: "Gemini Models", weekPercent: 0.3, weekReset: "2026-12-16T00:00:00Z" }] },
    a5: { quotas: [{ group: "Gemini Models", weekPercent: 0.8, weekReset: "2026-12-16T00:00:00Z" }] },
    a6: { quotas: [{ group: "Gemini Models", weekPercent: 0, weekReset: "2026-12-12T02:00:00Z" }] }, // 已过重置时间
    a9: { quotas: [{ group: "Gemini Models", weekPercent: 0, weekReset: "2026-12-15T00:00:00Z" }] },
  };

  // 默认条件：封号 + 已出售 + 无周额度 (<0.5%) + 跳过陈旧快照
  const res = waveA.evaluateProxyReclaim(accounts, usageAccounts, {
    banned: true,
    sold: true,
    zeroWeekQuota: true,
    weekThreshold: 0.5,
    ignoreStaleReset: true,
    nowMs,
  });

  const ids = res.candidates.map((c) => c.id);
  assert.deepEqual(ids, ["a1", "a2", "a3", "a4", "a9"]);
  assert.equal(res.counts.totalBound, 9);
  assert.equal(res.counts.banned, 2);
  assert.equal(res.counts.sold, 2);
  assert.equal(res.counts.zeroWeekQuota, 3);
  assert.equal(res.counts.ineligible, 1);
  assert.equal(res.counts.qrOrFace, 2);

  // 多条件重叠只出现 1 条，但 reasons 完整合并
  const overlapItem = res.candidates.find((c) => c.id === "a9");
  assert.ok(overlapItem.reasons.includes("已封号"));
  assert.ok(overlapItem.reasons.includes("已出售"));
  assert.ok(overlapItem.reasons.some((r) => r.includes("Gemini")));

  // 放宽阈值到 < 1% 且不跳过陈旧记录时，应纳入 a5 与 a6
  const resLoose = waveA.evaluateProxyReclaim(accounts, usageAccounts, {
    zeroWeekQuota: true,
    weekThreshold: 1,
    ignoreStaleReset: false,
    nowMs,
  });
  assert.deepEqual(resLoose.candidates.map((c) => c.id), ["a3", "a4", "a5", "a6", "a9"]);

  // 仅按资格不符 + 未分组筛选
  const resCustom = waveA.evaluateProxyReclaim(accounts, usageAccounts, {
    ineligible: true,
    customGroups: ["__ungrouped__"],
    nowMs,
  });
  assert.deepEqual(resCustom.candidates.map((c) => c.id), ["a10"]);
  assert.ok(resCustom.candidates[0].reasons.includes("资格不符"));
  assert.ok(resCustom.candidates[0].reasons.includes("未分组"));
});

test("summarizeProxyPoolLoad: 统计空闲/低载/高载节点与平均负载", () => {
  const pool = [{ id: "p1" }, { id: "p2" }, { id: "p3" }];
  const accs = [
    { networkMode: "proxy", proxyId: "p1" },
    { networkMode: "proxy", proxyId: "p1" },
    { networkMode: "proxy", proxyId: "p1" },
    { networkMode: "proxy", proxyId: "p1" },
    { networkMode: "proxy", proxyId: "p1" },
    { networkMode: "proxy", proxyId: "p2" },
    { networkMode: "system", proxyId: "" },
  ];
  const stat = waveA.summarizeProxyPoolLoad(accs, pool);
  assert.deepEqual(stat, {
    totalProxies: 3,
    boundTotal: 6,
    idle: 1,
    low: 1,
    mid: 0,
    high: 1,
    maxLoad: 5,
    avgLoad: 2,
  });
});

test("analyzeBatchCardsDedup: 支持文本内部重复合并与 Gmail 点号规范化查重", () => {
  const existing = [
    { id: "id-1", email: "alice.smith@gmail.com", accountGroup: "阿花", antigravityState: "available" },
    { id: "id-2", email: "bob@gmail.com", accountGroup: "阿花2", antigravityState: "needs_verification" },
  ];
  const rows = [
    { email: "alicesmith@gmail.com", password: "p1", totpSecret: "", recoveryEmail: "", refreshToken: "" },
    { email: "alice.smith@gmail.com", password: "", totpSecret: "JBSWY3DPEHPK3PXP", recoveryEmail: "", refreshToken: "1//0eToken" },
    { email: "fresh1@gmail.com", password: "pf1", totpSecret: "JBSWY3DPEHPK3PXP", recoveryEmail: "", refreshToken: "" },
    { email: "bob@gmail.com", password: "pb", totpSecret: "", recoveryEmail: "", refreshToken: "" },
  ];
  const dedup = waveA.analyzeBatchCardsDedup(rows, existing);
  assert.equal(dedup.totalRaw, 4);
  assert.equal(dedup.totalUnique, 3);
  assert.equal(dedup.internalDupCount, 1);
  assert.equal(dedup.freshCount, 1);
  assert.equal(dedup.duplicateCount, 2);

  // 内部重复行合并后保留首行密码与次行 2FA/RT
  const mergedAlice = dedup.uniqueRows[0];
  assert.equal(mergedAlice.password, "p1");
  assert.equal(mergedAlice.totpSecret, "JBSWY3DPEHPK3PXP");
  assert.equal(mergedAlice.refreshToken, "1//0eToken");
  assert.equal(dedup.duplicates[0].existingGroup, "阿花");
});

test("extractEmailsFromText / extractEmailsFromBuffer: 兼容文本、卡密行、Store ZIP 与 Deflate XLSX", () => {
  const messy = `
    编号\t邮箱\t备注
    1\tFoo.Bar@Gmail.com----pwd123----SECRET----1//0eAAA
    2\tfoobar@gmail.com, baz_99@outlook.com;
    3\t"qux@example.org"
  `;
  const extracted = waveA.extractEmailsFromText(messy);
  assert.deepEqual(extracted, ["foo.bar@gmail.com", "baz_99@outlook.com", "qux@example.org"]);

  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
    <sst><si><t>sheet.user1@gmail.com</t></si><si><t>user2@gmail.com&amp;extra</t></si></sst>`;
  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet><sheetData><row><c t="inlineStr"><is><t>inline3@gmail.com</t></is></c></row></sheetData></worksheet>`;

  // Deflate 压缩 XLSX
  const deflateXlsx = buildDeflateZip([
    { name: "xl/sharedStrings.xml", content: sharedStringsXml },
    { name: "xl/worksheets/sheet1.xml", content: sheet1Xml },
  ]);
  assert.deepEqual(
    waveA.extractEmailsFromBuffer(deflateXlsx, "accounts.xlsx"),
    ["sheet.user1@gmail.com", "user2@gmail.com", "inline3@gmail.com"],
  );

  // Store 未压缩 XLSX（使用 buildZip）
  const storeXlsx = buildZip([
    { name: "xl/sharedStrings.xml", content: sharedStringsXml },
    { name: "xl/worksheets/sheet1.xml", content: sheet1Xml },
  ]);
  assert.deepEqual(
    waveA.extractEmailsFromBuffer(storeXlsx, "uncompressed.xlsx"),
    ["sheet.user1@gmail.com", "user2@gmail.com", "inline3@gmail.com"],
  );
});

test("matchEmailListAgainstAccounts: 精准比对命中与未入库名单", () => {
  const existing = [
    { id: "u1", email: "alpha.one@gmail.com", accountGroup: "阿花", antigravityState: "available", proxyLabel: "US-1" },
    { id: "u2", email: "beta@gmail.com", accountGroup: "阿花2", antigravityState: "unknown", proxyLabel: "" },
  ];
  const res = waveA.matchEmailListAgainstAccounts(
    ["alphaone@gmail.com", "ALPHA.ONE@GMAIL.COM", "beta@gmail.com", "missing@gmail.com"],
    existing,
  );
  assert.equal(res.totalExtracted, 3);
  assert.equal(res.matchedCount, 2);
  assert.equal(res.unmatchedCount, 1);
  assert.deepEqual(res.matchedIds, ["u1", "u2"]);
  assert.deepEqual(res.unmatchedEmails, ["missing@gmail.com"]);
});

test("AGY 已用 IP 防复用: 主机级判重（跨端口拦截）、允许同号重导、同批次去重与手动释放/批量导入", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const proxyPoolMod = require("./proxy-pool.cjs");
  const batchImportMod = require("./batch-import.cjs");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cdeck-agy-used-"));
  try {
    const pool = proxyPoolMod.createProxyPool({ directory: tmpDir, cipher: null });
    pool.importBatch([
      "ISP-1|http://u1:p1@142.111.249.223:50100",
      "ISP-2|http://u1:p1@188.220.28.15:50100",
      "ISP-3|socks5://u1:p1@130.12.79.172:50101",
    ].join("\n"));

    const before = pool.list();
    assert.equal(before.items.length, 3);
    assert.equal(before.items.filter((x) => x.agyUsed).length, 0);

    // 1. 首次为 alice 导出 ISP-1 (转 socks5 :50101)，随后标记为 AGY 已用
    const p1 = before.items.find((x) => x.host === "142.111.249.223");
    const firstBuilt = batchImportMod.buildAgyBatchJson([
      {
        account: { id: "acc-alice", email: "alice@gmail.com", antigravityState: "available", proxyId: p1.id },
        email: "alice@gmail.com",
        refreshToken: "1//05AliceToken12345678901234567890",
        proxyUrl: "http://u1:p1@142.111.249.223:50100",
        proxyId: p1.id,
      },
    ], {
      convertProxySellerToSocks5: true,
      forbidReusedHost: true,
      allowSameAccountReexport: true,
      usedHostMap: pool.getAgyUsedHostMap(),
    });
    assert.equal(firstBuilt.count, 1);
    assert.equal(firstBuilt.exportedBindings[0].host, "142.111.249.223");

    const markRes = pool.markAgyUsed(firstBuilt.exportedBindings);
    assert.equal(markRes.markedHosts, 1);
    assert.equal(markRes.markedNodes, 1);

    // 2. 二次导出：
    //    - alice 带同 IP（哪怕换回 http :50100 端口）应允许同号重导
    //    - bob 带同主机 142.111.249.223（即使换 socks5 :50101）必须被跨号拦截
    //    - carol 和 dave 共享同一个全新 IP 188.220.28.15：carol 放行，dave 同批去重拦截
    const usedMap = pool.getAgyUsedHostMap();
    const secondBuilt = batchImportMod.buildAgyBatchJson([
      {
        account: { id: "acc-alice", email: "alice@gmail.com", antigravityState: "available" },
        email: "alice@gmail.com",
        refreshToken: "1//05AliceTokenNew1234567890123456",
        proxyUrl: "http://u1:p1@142.111.249.223:50100",
      },
      {
        account: { id: "acc-bob", email: "bob@gmail.com", antigravityState: "available" },
        email: "bob@gmail.com",
        refreshToken: "1//05BobToken1234567890123456789012",
        proxyUrl: "socks5://u1:p1@142.111.249.223:50101",
      },
      {
        account: { id: "acc-carol", email: "carol@gmail.com", antigravityState: "available" },
        email: "carol@gmail.com",
        refreshToken: "1//05CarolToken12345678901234567890",
        proxyUrl: "http://u1:p1@188.220.28.15:50100",
      },
      {
        account: { id: "acc-dave", email: "dave@gmail.com", antigravityState: "available" },
        email: "dave@gmail.com",
        refreshToken: "1//05DaveToken123456789012345678901",
        proxyUrl: "socks5://u1:p1@188.220.28.15:50101",
      },
    ], {
      convertProxySellerToSocks5: true,
      forbidReusedHost: true,
      allowSameAccountReexport: true,
      usedHostMap: usedMap,
    });

    assert.equal(secondBuilt.count, 2);
    assert.equal(secondBuilt.sameAccountReexportCount, 1);
    assert.equal(secondBuilt.skippedReusedProxy, 1);
    assert.equal(secondBuilt.skippedBatchDupProxy, 1);
    assert.deepEqual(JSON.parse(secondBuilt.compactText).map((x) => x.email), ["alice@gmail.com", "carol@gmail.com"]);
    assert.equal(secondBuilt.skippedConflicts.length, 2);
    assert.equal(secondBuilt.skippedConflicts[0].code, "reused_host");
    assert.equal(secondBuilt.skippedConflicts[1].code, "batch_dup_host");

    // 3. 批量导入历史已用 IP（兼容 JSON、连接串与裸 IP，自动忽略邮箱域名）
    const imp = pool.importAgyUsedHosts(JSON.stringify([
      { email: "old@gmail.com", proxy_url: "socks5://u1:p1@130.12.79.172:50101" },
      { email: "old2@gmail.com", proxy_url: "http://u1:p1@203.0.113.99:50100" },
    ]));
    assert.equal(imp.extractedHosts, 2);
    assert.equal(pool.list().items.find((x) => x.host === "130.12.79.172").agyUsed, true);
    assert.ok(pool.getAgyUsedHostMap()["203.0.113.99"]);

    // 4. 手动释放节点后恢复可用于其他账号导 AGY
    const rel = pool.releaseAgyUsed({ proxyIds: [p1.id] });
    assert.equal(rel.releasedHosts, 1);
    assert.equal(pool.list().items.find((x) => x.id === p1.id).agyUsed, false);
    assert.equal(Boolean(pool.getAgyUsedHostMap()["142.111.249.223"]), false);

    // 5. 纯代理串导出返回 exportedHosts
    const linesRes = batchImportMod.buildProxyLinesExport([
      { account: { id: "a1", email: "a1@gmail.com", proxyId: p1.id }, proxyUrl: "http://u1:p1@142.111.249.223:50100" },
    ], { convertProxySellerToSocks5: true });
    assert.equal(linesRes.exportedHosts.length, 1);
    assert.equal(linesRes.exportedHosts[0].host, "142.111.249.223");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("千号性能重构：store latest_quotas 物化表同步、防倒退、删除级联与历史快照自动裁剪", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { DatabaseSync } = require("node:sqlite");
  const storeMod = require("./store.cjs");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "caw-perf-store-"));
  let store = null;
  try {
    store = storeMod.createStore(tmpDir);
    const acc = store.save({ email: "perf-alpha@gmail.com", name: "Perf Alpha" });
    const acc2 = store.save({ email: "perf-beta@gmail.com", name: "Perf Beta" });

    // 1. 写入 35 条递增时间的快照，验证 latest_quotas 指向最新一条，且 quota_snapshots 自动裁剪至 <= 30 条
    for (let i = 1; i <= 35; i++) {
      const mm = String(i).padStart(2, "0");
      store.saveUsage(acc.id, {
        kind: "quota",
        group: "Claude / GPT",
        observedAt: `2026-12-15T01:${mm}:00Z`,
        fivePercent: 100 - i,
        weekPercent: 100 - i,
      });
    }
    const ov1 = store.usageOverview();
    assert.equal(ov1.accounts[acc.id].quotas.length, 1);
    assert.equal(ov1.accounts[acc.id].quotas[0].fivePercent, 65);
    assert.equal(ov1.accounts[acc.id].quotas[0].observedAt, "2026-12-15T01:35:00Z");

    const det1 = store.usageDetails(acc.id);
    assert.equal(det1.quotas.length, 30);

    // 2. 写入一条更旧时间的历史快照，不应覆盖 latest_quotas 中更新的读数
    store.saveUsage(acc.id, {
      kind: "quota",
      group: "Claude / GPT",
      observedAt: "2026-12-15T01:20:00Z",
      fivePercent: 99,
      weekPercent: 99,
    });
    const ov2 = store.usageOverview();
    assert.equal(ov2.accounts[acc.id].quotas[0].fivePercent, 65);
    assert.equal(ov2.accounts[acc.id].quotas[0].observedAt, "2026-12-15T01:35:00Z");

    // 3. 删除账号同步清理 latest_quotas，避免脏残留
    store.saveUsage(acc2.id, {
      kind: "quota",
      group: "Gemini",
      observedAt: "2026-12-15T02:00:00Z",
      weekPercent: 88,
    });
    assert.ok(store.usageOverview().accounts[acc2.id]);
    store.deleteAccount(acc2.id);
    assert.equal(store.usageOverview().accounts[acc2.id], undefined);
    store.close();
    store = null;

    // 4. 模拟旧版膨胀数据库（清空 latest_quotas 并在 quota_snapshots 灌入 60 条历史行），重新打开 store 触发自动回填与裁剪
    const rawDb = new DatabaseSync(path.join(tmpDir, "accounts.sqlite3"));
    rawDb.exec("DELETE FROM latest_quotas");
    const ins = rawDb.prepare(
      "INSERT OR REPLACE INTO quota_snapshots (account_id, quota_group, observed_at, five_percent, week_percent, source) VALUES (?, ?, ?, ?, ?, 'api')",
    );
    for (let i = 1; i <= 60; i++) {
      const hh = String(Math.floor(i / 60)).padStart(2, "0");
      const mm = String(i % 60).padStart(2, "0");
      ins.run(acc.id, "Gemini", `2026-12-14T${hh}:${mm}:00Z`, 50, i);
    }
    rawDb.close();

    store = storeMod.createStore(tmpDir);
    const ov3 = store.usageOverview();
    const geminiQ = ov3.accounts[acc.id].quotas.find((q) => q.group === "Gemini");
    assert.ok(geminiQ, "启动自动回填应恢复 Gemini 最新额度");
    assert.equal(geminiQ.weekPercent, 60);

    // 验证历史快照已被一次性瘦身至 <= 30 条/组
    const verifyDb = new DatabaseSync(path.join(tmpDir, "accounts.sqlite3"));
    const gemCount = verifyDb.prepare("SELECT COUNT(*) AS c FROM quota_snapshots WHERE account_id = ? AND quota_group = 'Gemini'").get(acc.id).c;
    verifyDb.close();
    assert.equal(gemCount, 30);
  } finally {
    if (store) try { store.close(); } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("千号性能重构：browser.runningProfilesAsync 非阻塞扫描", async () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const browserMod = require("./browser.cjs");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "caw-perf-browser-"));
  try {
    fs.mkdirSync(path.join(tmpDir, "11111111-1111-4111-8111-111111111111"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, "22222222-2222-4222-8222-222222222222--shardx"), { recursive: true });
    const res = await browserMod.runningProfilesAsync(tmpDir);
    assert.ok(Array.isArray(res));
    assert.equal(res.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

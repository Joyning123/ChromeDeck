"use strict";

/**
 * DPAPI 加密代理池（<数据目录>/credentials/proxy-pool.json）。
 *
 * - 支持批量导入多行代理（http/https/socks5/socks5h 及 IP:端口:用户:密码 简写，支持 #名称 或 名称|代理）；
 * - 代理账密经 Windows DPAPI 加密保存，前端列表仅拿脱敏地址与延迟/地区指标；
 * - 支持单条/全量测速、编辑后同步所有绑定账号、轮询平均分配给选中或未分配账号。
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeProxyUrl, maskProxyUrl } = require("./secrets.cjs");

const POOL_VERSION = 1;
const POOL_FILE = path.join("credentials", "proxy-pool.json");

/**
 * 提取代理入口主机（小写 IP 或域名），忽略协议/端口/账密差异。
 * 用于对齐 AGY 上游「入口主机唯一，不允许同主机换端口重复录入」规则。
 */
function extractProxyHost(rawUrlOrHost) {
  const s = String(rawUrlOrHost || "").trim();
  if (!s) return "";
  try {
    const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `http://${s}`;
    const u = new URL(withProto);
    if (u.hostname) return u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch { /* fallback regex */ }
  const atIdx = s.lastIndexOf("@");
  const tail = (atIdx >= 0 ? s.slice(atIdx + 1) : s).replace(/\/.*$/, "").trim();
  const host = tail.replace(/:\d+$/, "").replace(/^\[|\]$/g, "").trim().toLowerCase();
  return /^[a-z0-9.-]+$/i.test(host) ? host : "";
}

/**
 * 从任意文本（IP 列表、代理串、AGY JSON、逗号/换行文本）提取全部唯一主机名/IPv4。
 */
function extractHostsFromBatchText(rawText) {
  const text = String(rawText || "").replace(/^\uFEFF/, "").trim();
  if (!text) return [];
  const hosts = [];
  const seen = new Set();
  const pushHost = (candidate) => {
    const h = extractProxyHost(candidate);
    if (!h || seen.has(h)) return;
    seen.add(h);
    hosts.push(h);
  };

  // 1) 若是 AGY JSON 数组或对象，优先提取其中所有 proxy_url / host / ip
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.items) ? parsed.items : [parsed]);
      for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const p = item.proxy_url || item.proxyUrl || item.proxy || item.host || item.ip || "";
        if (p) pushHost(p);
      }
      if (hosts.length > 0) return hosts;
    } catch { /* fall through to text scan */ }
  }

  // 2) 扫描代理 URL 串（http/https/socks5）
  for (const m of text.matchAll(/(?:https?|socks5h?):\/\/[^\s"'`,;]+/gi)) {
    pushHost(m[0]);
  }
  // 3) 逐行扫描 ip:port@user@pass、ip:port:user:pass、ip:port 或裸 IP / 域名
  for (const line of text.split(/[\r\n,;]+/)) {
    const s = line.trim();
    if (!s || s.startsWith("#")) continue;
    // 跳过邮箱地址（避免把 gmail.com 当代理主机）
    if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s) && !/:\d+/.test(s)) continue;
    const ipPortAt = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+@/.exec(s);
    if (ipPortAt) { pushHost(ipPortAt[1]); continue; }
    const ipPortColon = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+(?::|$)/.exec(s);
    if (ipPortColon) { pushHost(ipPortColon[1]); continue; }
    const ipv4 = s.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g);
    if (ipv4) {
      for (const ip of ipv4) pushHost(ip);
      continue;
    }
    const hostPort = /^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)(?::\d+)?$/i.exec(s);
    if (hostPort) pushHost(hostPort[1]);
  }
  return hosts;
}

function parseProxyLines(rawText) {
  const text = String(rawText || "").replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);
  const out = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("#")) continue;
    const lineNo = i + 1;

    let name = "";
    let addr = raw;

    // 支持 `名称|代理` 或 `代理 #名称`
    const pipeIdx = raw.indexOf("|");
    if (pipeIdx > 0 && !raw.slice(0, pipeIdx).includes("://")) {
      name = raw.slice(0, pipeIdx).trim();
      addr = raw.slice(pipeIdx + 1).trim();
    } else {
      const hashIdx = raw.indexOf(" #");
      if (hashIdx > 0) {
        name = raw.slice(hashIdx + 2).trim();
        addr = raw.slice(0, hashIdx).trim();
      }
    }

    let proxyUrl;
    try {
      proxyUrl = normalizeProxyUrl(addr);
    } catch (err) {
      throw new Error(`第 ${lineNo} 行代理格式无效：${err.message || err}`);
    }
    if (!proxyUrl) continue;

    let protocol = "http";
    let hostLabel = "";
    try {
      const u = new URL(proxyUrl);
      protocol = u.protocol.replace(/:$/, "").toLowerCase();
      hostLabel = `${u.hostname}:${u.port}`;
    } catch { /* ignore */ }

    out.push({
      name: name || hostLabel || "未命名代理",
      proxyUrl,
      maskedUrl: maskProxyUrl(proxyUrl),
      protocol,
    });
  }

  if (out.length === 0) {
    throw new Error("没有解析出任何有效代理行。支持 http://user:pass@ip:port、socks5://... 或 ip:port:user:pass。");
  }
  return out;
}

function createProxyPool({ directory, cipher = null }) {
  const file = path.join(directory, POOL_FILE);
  const encryptionOn = () => Boolean(cipher && cipher.available && cipher.encrypt && cipher.decrypt);

  function empty() {
    return { version: POOL_VERSION, encrypted: false, items: [], usedHosts: {} };
  }

  function encodeSecret(proxyUrl) {
    return encryptionOn() ? { c: cipher.encrypt(proxyUrl) } : { p: proxyUrl };
  }

  function decodeSecret(slot) {
    if (!slot || typeof slot !== "object") return "";
    if (typeof slot.p === "string") return slot.p;
    if (typeof slot.c === "string") {
      if (!cipher) throw new Error("当前环境无法解密代理凭据。");
      return cipher.decrypt(slot.c);
    }
    return "";
  }

  function readRaw() {
    if (!fs.existsSync(file)) return empty();
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!parsed || !Array.isArray(parsed.items)) throw new Error("代理池结构无效");
      return {
        version: POOL_VERSION,
        encrypted: Boolean(parsed.encrypted),
        items: parsed.items,
        usedHosts: parsed.usedHosts && typeof parsed.usedHosts === "object" && !Array.isArray(parsed.usedHosts)
          ? parsed.usedHosts
          : {},
      };
    } catch (err) {
      const backup = file + ".broken-" + Date.now();
      try { fs.renameSync(file, backup); } catch { /* ignore */ }
      throw new Error("代理池文件无法读取，已备份到 " + path.basename(backup) + "：" + String(err.message || err));
    }
  }

  function writeRaw(pool) {
    if (encryptionOn() && !pool.encrypted) {
      for (const item of pool.items) {
        if (item.secret && typeof item.secret.p === "string") {
          item.secret = { c: cipher.encrypt(item.secret.p) };
        }
      }
      pool.encrypted = true;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(pool, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, file);
  }

  function itemHost(item) {
    return extractProxyHost(item?.agyUsedHost || item?.maskedUrl || item?.exitIp || "");
  }

  function normalizeUsedHostEntry(raw, fallbackHost = "") {
    if (!raw || typeof raw !== "object") return null;
    const host = extractProxyHost(raw.host || fallbackHost);
    if (!host) return null;
    return {
      host,
      usedAt: String(raw.usedAt || ""),
      accountId: String(raw.accountId || ""),
      email: String(raw.email || "").trim().toLowerCase(),
      proxyId: String(raw.proxyId || ""),
      note: String(raw.note || ""),
    };
  }

  function buildUsedHostMap(pool) {
    const out = {};
    for (const [k, v] of Object.entries(pool.usedHosts || {})) {
      const entry = normalizeUsedHostEntry(v, k);
      if (entry) out[entry.host] = entry;
    }
    // 同步任何旧节点上单独标记的 agyUsed
    for (const item of pool.items || []) {
      if (!item.agyUsed) continue;
      const h = itemHost(item);
      if (h && !out[h]) {
        out[h] = {
          host: h,
          usedAt: String(item.agyUsedAt || ""),
          accountId: String(item.agyUsedByAccountId || ""),
          email: String(item.agyUsedByEmail || "").trim().toLowerCase(),
          proxyId: item.id,
          note: "",
        };
      }
    }
    return out;
  }

  function toPublic(item, usedMap = null) {
    const host = itemHost(item);
    const hostRec = usedMap && host ? usedMap[host] : null;
    const agyUsed = Boolean(item.agyUsed || hostRec);
    return {
      id: item.id,
      name: item.name || item.maskedUrl || "未命名代理",
      maskedUrl: item.maskedUrl || "",
      host,
      protocol: item.protocol || "http",
      exitIp: item.exitIp || "",
      exitRegion: item.exitRegion || "",
      latencyMs: typeof item.latencyMs === "number" ? item.latencyMs : null,
      lastOk: typeof item.lastOk === "boolean" ? item.lastOk : null,
      lastError: item.lastError || "",
      checkedAt: item.checkedAt || "",
      notes: item.notes || "",
      createdAt: item.createdAt || "",
      agyUsed,
      agyUsedAt: String(item.agyUsedAt || hostRec?.usedAt || ""),
      agyUsedByAccountId: String(item.agyUsedByAccountId || hostRec?.accountId || ""),
      agyUsedByEmail: String(item.agyUsedByEmail || hostRec?.email || ""),
      agyUsedHost: host,
    };
  }

  function list() {
    const pool = readRaw();
    const usedMap = buildUsedHostMap(pool);
    return {
      encrypted: encryptionOn() || Boolean(pool.encrypted),
      items: pool.items.map((it) => toPublic(it, usedMap)),
      usedHosts: usedMap,
    };
  }

  function getSecret(id) {
    const pool = readRaw();
    const usedMap = buildUsedHostMap(pool);
    const item = pool.items.find((x) => x.id === id);
    if (!item) return null;
    return {
      ...toPublic(item, usedMap),
      proxyUrl: decodeSecret(item.secret),
    };
  }

  function getAgyUsedHostMap() {
    return buildUsedHostMap(readRaw());
  }

  /**
   * 批量将导出过的代理节点 / 入口主机标为「AGY 已用」。
   * @param {Array<{ proxyId?: string, proxyUrl?: string, host?: string, accountId?: string, email?: string, note?: string }>} entries
   */
  function markAgyUsed(entries = []) {
    const listIn = Array.isArray(entries) ? entries : [];
    if (listIn.length === 0) return { markedHosts: 0, markedNodes: 0, usedHosts: getAgyUsedHostMap() };
    const pool = readRaw();
    const usedMap = buildUsedHostMap(pool);
    const now = new Date().toISOString();
    let markedHosts = 0;
    let markedNodes = 0;

    for (const raw of listIn) {
      if (!raw || typeof raw !== "object") continue;
      const proxyId = String(raw.proxyId || "").trim();
      const matchedItem = proxyId ? pool.items.find((x) => x.id === proxyId) : null;
      const host = extractProxyHost(raw.host || raw.proxyUrl || (matchedItem ? itemHost(matchedItem) : ""));
      const accountId = String(raw.accountId || "").trim();
      const email = String(raw.email || "").trim().toLowerCase();
      const note = String(raw.note || "").trim();

      if (host) {
        const existed = Boolean(usedMap[host]);
        usedMap[host] = {
          host,
          usedAt: usedMap[host]?.usedAt && usedMap[host]?.email === email ? usedMap[host].usedAt : now,
          accountId: accountId || usedMap[host]?.accountId || "",
          email: email || usedMap[host]?.email || "",
          proxyId: proxyId || matchedItem?.id || usedMap[host]?.proxyId || "",
          note: note || usedMap[host]?.note || "",
        };
        if (!existed) markedHosts += 1;
      }

      // 同步标记所有同 host 或同 proxyId 的池内节点
      for (const item of pool.items) {
        const ih = itemHost(item);
        if ((proxyId && item.id === proxyId) || (host && ih === host)) {
          const wasUsed = Boolean(item.agyUsed);
          item.agyUsed = true;
          item.agyUsedAt = item.agyUsedAt && item.agyUsedByEmail === email ? item.agyUsedAt : now;
          if (accountId) item.agyUsedByAccountId = accountId;
          if (email) item.agyUsedByEmail = email;
          if (host || ih) item.agyUsedHost = host || ih;
          if (!wasUsed) markedNodes += 1;
        }
      }
    }

    pool.usedHosts = usedMap;
    writeRaw(pool);
    return {
      markedHosts,
      markedNodes,
      items: pool.items.map((it) => toPublic(it, usedMap)),
      usedHosts: usedMap,
    };
  }

  /**
   * 释放指定节点或主机的「AGY 已用」标记，恢复可用于给其他账号导 AGY。
   */
  function releaseAgyUsed({ proxyIds = [], hosts = [] } = {}) {
    const pool = readRaw();
    const usedMap = buildUsedHostMap(pool);
    const idSet = new Set((Array.isArray(proxyIds) ? proxyIds : []).map((x) => String(x || "").trim()).filter(Boolean));
    const hostSet = new Set((Array.isArray(hosts) ? hosts : []).map(extractProxyHost).filter(Boolean));

    // 先收集被释放代理节点对应的 host
    for (const item of pool.items) {
      if (idSet.has(item.id)) {
        const h = itemHost(item);
        if (h) hostSet.add(h);
      }
    }

    let releasedNodes = 0;
    let releasedHosts = 0;
    for (const h of hostSet) {
      if (usedMap[h]) {
        delete usedMap[h];
        releasedHosts += 1;
      }
    }
    for (const item of pool.items) {
      const h = itemHost(item);
      if (idSet.has(item.id) || (h && hostSet.has(h))) {
        if (item.agyUsed) releasedNodes += 1;
        item.agyUsed = false;
        item.agyUsedAt = "";
        item.agyUsedByAccountId = "";
        item.agyUsedByEmail = "";
      }
    }

    pool.usedHosts = usedMap;
    writeRaw(pool);
    return {
      releasedHosts,
      releasedNodes,
      items: pool.items.map((it) => toPublic(it, usedMap)),
      usedHosts: usedMap,
    };
  }

  /**
   * 从用户粘贴的历史 IP 列表 / 代理串 / 旧 AGY JSON 批量导入「AGY 已用」主机记录。
   */
  function importAgyUsedHosts(rawText, note = "历史导入") {
    const hosts = extractHostsFromBatchText(rawText);
    if (hosts.length === 0) {
      throw new Error("未识别到有效 IP 或主机名。请粘贴 IP 列表、代理连接串或历史 AGY JSON。");
    }
    const res = markAgyUsed(hosts.map((host) => ({ host, note })));
    return {
      ...res,
      extractedHosts: hosts.length,
      hosts,
    };
  }

  function upsertOne(input) {
    const proxyUrl = normalizeProxyUrl(input?.proxyUrl || "");
    if (!proxyUrl) throw new Error("请填写有效的代理地址。");
    const maskedUrl = maskProxyUrl(proxyUrl);
    let protocol = "http";
    let hostLabel = "";
    try {
      const u = new URL(proxyUrl);
      protocol = u.protocol.replace(/:$/, "").toLowerCase();
      hostLabel = `${u.hostname}:${u.port}`;
    } catch { /* ignore */ }

    const pool = readRaw();
    const now = new Date().toISOString();
    const id = String(input?.id || "").trim();
    if (id) {
      const idx = pool.items.findIndex((x) => x.id === id);
      if (idx === -1) throw new Error("未找到该代理条目。");
      const prev = pool.items[idx];
      pool.items[idx] = {
        ...prev,
        name: String(input?.name || "").trim() || prev.name || hostLabel,
        maskedUrl,
        protocol,
        notes: String(input?.notes ?? prev.notes ?? "").trim(),
        secret: encodeSecret(proxyUrl),
      };
      writeRaw(pool);
      return toPublic(pool.items[idx]);
    }

    // 按完整规范化代理去重
    const dup = pool.items.find((x) => {
      try { return decodeSecret(x.secret) === proxyUrl; } catch { return false; }
    });
    if (dup) {
      if (input?.name && String(input.name).trim()) dup.name = String(input.name).trim();
      writeRaw(pool);
      return toPublic(dup);
    }

    const entry = {
      id: crypto.randomUUID(),
      name: String(input?.name || "").trim() || hostLabel || "未命名代理",
      maskedUrl,
      protocol,
      exitIp: String(input?.exitIp || ""),
      exitRegion: String(input?.exitRegion || ""),
      latencyMs: null,
      lastOk: null,
      lastError: "",
      checkedAt: "",
      notes: String(input?.notes || "").trim(),
      createdAt: now,
      secret: encodeSecret(proxyUrl),
    };
    pool.items.push(entry);
    writeRaw(pool);
    return toPublic(entry);
  }

  function importBatch(rawText) {
    const parsed = parseProxyLines(rawText);
    const pool = readRaw();
    const existingUrls = new Map();
    for (const item of pool.items) {
      try { existingUrls.set(decodeSecret(item.secret), item); } catch { /* ignore */ }
    }

    let created = 0;
    let updated = 0;
    const now = new Date().toISOString();
    for (const row of parsed) {
      const hit = existingUrls.get(row.proxyUrl);
      if (hit) {
        if (row.name && row.name !== hit.name) {
          hit.name = row.name;
          updated += 1;
        }
      } else {
        const entry = {
          id: crypto.randomUUID(),
          name: row.name,
          maskedUrl: row.maskedUrl,
          protocol: row.protocol,
          exitIp: "",
          exitRegion: "",
          latencyMs: null,
          lastOk: null,
          lastError: "",
          checkedAt: "",
          notes: "",
          createdAt: now,
          secret: encodeSecret(row.proxyUrl),
        };
        pool.items.push(entry);
        existingUrls.set(row.proxyUrl, entry);
        created += 1;
      }
    }
    writeRaw(pool);
    return { total: parsed.length, created, updated, items: pool.items.map(toPublic) };
  }

  function updateProbe(id, result) {
    const pool = readRaw();
    const item = pool.items.find((x) => x.id === id);
    if (!item) return null;
    item.checkedAt = new Date().toISOString();
    if (result.ok) {
      item.lastOk = true;
      item.lastError = "";
      item.exitIp = String(result.ip || "");
      item.exitRegion = String(result.loc || "");
      item.latencyMs = Number(result.latencyMs) || 0;
    } else {
      item.lastOk = false;
      item.lastError = String(result.error || "连接失败");
      item.latencyMs = null;
    }
    writeRaw(pool);
    return toPublic(item);
  }

  function remove(id) {
    const pool = readRaw();
    const before = pool.items.length;
    pool.items = pool.items.filter((x) => x.id !== id);
    if (pool.items.length === before) return false;
    writeRaw(pool);
    return true;
  }

  return {
    file,
    list,
    getSecret,
    getAgyUsedHostMap,
    markAgyUsed,
    releaseAgyUsed,
    importAgyUsedHosts,
    upsertOne,
    importBatch,
    updateProbe,
    remove,
  };
}

module.exports = {
  createProxyPool,
  parseProxyLines,
  extractProxyHost,
  extractHostsFromBatchText,
};

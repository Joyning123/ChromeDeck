"use strict";

/**
 * ChromeDeck v0.14.0 — Cookie→HTTP 极速协议引擎（desktop/http-proto.cjs）
 *
 * 核心能力（零启动浏览器、零渲染进程、内存 <50MB，原生兼容每号独立 HTTP/SOCKS5 代理与系统代理）：
 * 1. 直读 Chromium/ShardX Profile 的 v10 DPAPI 加密 Cookies（支持 Chromium 130+ 32 字节 SHA256(host_key) 前缀）；
 *    内置常驻 Windows DPAPI 解密子进程 + AES 密钥缓存（批量解密 <2ms/号，闲置 30s 自动退出）；
 *    若遇 v20 App-Bound Encryption 或无有效登录 Cookie，优雅返回 fallbackToBrowser: true 回落浏览器。
 * 2. 7 合 1 纯 HTTP 并行探测：
 *    - probeAccountProfileHttp：Terms 关联地区 + Age 年龄验证 + Payments 付款资料 + MyAccount 交叉核验 + One GI6Jdd 支付国家
 *    - probeFlowAndColabHttp：Google Flow nzlxg 剩余积分 + Google Colab ccu-info 算力点
 *    - probeMotherStatusHttp：Payments 付款资料 + One GI6Jdd 支付国家 + Family 家庭组角色/空位
 * 3. 已登录账号纯 HTTP 极速提 RT（extractOAuthTokenHttp）：
 *    - 经 RFC 8252 PKCE S256 直达第一方 nativeapp 页，提取 WIZ 上下文提交 qu7pO 授权确认，
 *      约 2.5–3.5s 拿回 code 并换取 refresh_token；若触发登录/2FA/风控自动回落浏览器引擎。
 */

const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const zlib = require("node:zlib");
const { DatabaseSync } = require("node:sqlite");

const proxyBridge = require("./proxy-bridge.cjs");
const profileProbe = require("./profile-probe.cjs");
const creditsProbe = require("./credits-probe.cjs");
const familyCarpool = require("./family-carpool.cjs");
const oauthMod = require("./oauth.cjs");

const DEFAULT_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";
const DEFAULT_TIMEOUT_MS = 16000;
const DPAPI_IDLE_MS = 30000;

// ---------------------------------------------------------------- 常驻 Windows DPAPI 解密池 + AES 密钥缓存

/** @type {Map<string, { mtimeMs: number, key: Buffer }>} */
const aesKeyCache = new Map();

let dpapiProc = null;
let dpapiIdleTimer = null;
let dpapiQueue = [];
let dpapiStdoutBuf = "";

function teardownDpapiWorker(err) {
  if (dpapiIdleTimer) { clearTimeout(dpapiIdleTimer); dpapiIdleTimer = null; }
  const proc = dpapiProc;
  dpapiProc = null;
  dpapiStdoutBuf = "";
  if (proc) {
    try { proc.kill(); } catch { /* ignore */ }
  }
  const pending = dpapiQueue;
  dpapiQueue = [];
  for (const item of pending) {
    clearTimeout(item.timer);
    item.reject(err || new Error("DPAPI 解密进程已关闭"));
  }
}

function scheduleDpapiIdle() {
  if (dpapiIdleTimer) clearTimeout(dpapiIdleTimer);
  dpapiIdleTimer = setTimeout(() => {
    if (dpapiQueue.length === 0) teardownDpapiWorker();
  }, DPAPI_IDLE_MS);
  if (dpapiIdleTimer.unref) dpapiIdleTimer.unref();
}

function ensureDpapiWorker() {
  if (process.platform !== "win32") {
    throw new Error("当前平台不支持 Windows DPAPI Cookie 解密");
  }
  if (dpapiProc && !dpapiProc.killed && dpapiProc.exitCode === null) {
    scheduleDpapiIdle();
    return dpapiProc;
  }
  const script = [
    "Add-Type -AssemblyName System.Security",
    "while ($null -ne ($line = [Console]::In.ReadLine())) {",
    "  $t = $line.Trim()",
    "  if (-not $t) { continue }",
    "  try {",
    "    $inB = [Convert]::FromBase64String($t)",
    "    $outB = [System.Security.Cryptography.ProtectedData]::Unprotect($inB, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "    [Console]::Out.WriteLine('OK:' + [Convert]::ToBase64String($outB))",
    "  } catch {",
    "    [Console]::Out.WriteLine('ERR:' + $_.Exception.Message.Replace(\"`r\",\" \").Replace(\"`n\",\" \"))",
    "  }",
    "  [Console]::Out.Flush()",
    "}",
  ].join("\n");

  const proc = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  dpapiProc = proc;
  dpapiStdoutBuf = "";

  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (chunk) => {
    dpapiStdoutBuf += chunk;
    let nl;
    while ((nl = dpapiStdoutBuf.indexOf("\n")) !== -1) {
      const line = dpapiStdoutBuf.slice(0, nl).trim();
      dpapiStdoutBuf = dpapiStdoutBuf.slice(nl + 1);
      if (!line) continue;
      const item = dpapiQueue.shift();
      if (!item) continue;
      clearTimeout(item.timer);
      if (line.startsWith("OK:")) {
        item.resolve(Buffer.from(line.slice(3), "base64"));
      } else {
        item.reject(new Error(line.startsWith("ERR:") ? line.slice(4) : "DPAPI 解密失败"));
      }
      if (dpapiQueue.length === 0) scheduleDpapiIdle();
    }
  });
  proc.on("error", (err) => teardownDpapiWorker(err));
  proc.on("exit", () => {
    if (dpapiProc === proc) teardownDpapiWorker(new Error("DPAPI 进程意外退出"));
  });
  scheduleDpapiIdle();
  return proc;
}

function unprotectDpapiBuffer(cipherBuf) {
  return new Promise((resolve, reject) => {
    let proc;
    try {
      proc = ensureDpapiWorker();
    } catch (err) {
      reject(err);
      return;
    }
    const timer = setTimeout(() => {
      const idx = dpapiQueue.indexOf(entry);
      if (idx >= 0) dpapiQueue.splice(idx, 1);
      reject(new Error("DPAPI 解密超时"));
    }, 10000);
    const entry = { resolve, reject, timer };
    dpapiQueue.push(entry);
    try {
      proc.stdin.write(cipherBuf.toString("base64") + "\n");
    } catch (err) {
      const idx = dpapiQueue.indexOf(entry);
      if (idx >= 0) dpapiQueue.splice(idx, 1);
      clearTimeout(timer);
      reject(err);
    }
  });
}

async function getProfileAesKey(profileDir) {
  const lsPath = path.join(profileDir, "Local State");
  if (!fs.existsSync(lsPath)) return null;
  const st = fs.statSync(lsPath);
  const cached = aesKeyCache.get(profileDir);
  if (cached && cached.mtimeMs === st.mtimeMs) return cached.key;

  const ls = JSON.parse(fs.readFileSync(lsPath, "utf8"));
  const b64 = String(ls?.os_crypt?.encrypted_key || "").trim();
  if (!b64) return null;
  const raw = Buffer.from(b64, "base64");
  if (raw.length <= 5 || raw.subarray(0, 5).toString("ascii") !== "DPAPI") return null;
  const key = await unprotectDpapiBuffer(raw.subarray(5));
  if (key.length !== 32) return null;
  aesKeyCache.set(profileDir, { mtimeMs: st.mtimeMs, key });
  return key;
}

function decryptChromiumCookieValue(encBuf, aesKey, hostKey) {
  if (!encBuf || encBuf.length < 31) return { value: "", version: "" };
  const pfx = encBuf.subarray(0, 3).toString("ascii");
  if (pfx === "v20") return { value: "", version: "v20" };
  if (pfx !== "v10" && pfx !== "v11") return { value: "", version: pfx };
  const nonce = encBuf.subarray(3, 15);
  const body = encBuf.subarray(15);
  const tag = body.subarray(body.length - 16);
  const ciphertext = body.subarray(0, body.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", aesKey, nonce);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  // Chromium >=130 在密文解出的明文前附加 32 字节 SHA256(host_key) 绑定校验头
  if (plain.length >= 32) {
    const hostHash = crypto.createHash("sha256").update(String(hostKey || "")).digest();
    if (plain.subarray(0, 32).equals(hostHash)) {
      return { value: plain.subarray(32).toString("utf8"), version: pfx };
    }
  }
  return { value: plain.toString("utf8"), version: pfx };
}

/**
 * 从 Chromium/ShardX Profile 目录下只读复制并解密 Google 相关 Cookies。
 * 返回：{ usable, cookies, hasAuthCookies, v20Blocked, reason }
 */
async function loadGoogleCookiesFromProfile(profileDir) {
  if (!profileDir || !fs.existsSync(profileDir)) {
    return { usable: false, cookies: [], hasAuthCookies: false, v20Blocked: false, reason: "profile_missing" };
  }
  const cookieDbCandidates = [
    path.join(profileDir, "Default", "Network", "Cookies"),
    path.join(profileDir, "Default", "Cookies"),
  ];
  const cookieDb = cookieDbCandidates.find((p) => fs.existsSync(p));
  if (!cookieDb) {
    return { usable: false, cookies: [], hasAuthCookies: false, v20Blocked: false, reason: "cookies_db_missing" };
  }

  let aesKey = null;
  try {
    aesKey = await getProfileAesKey(profileDir);
  } catch (err) {
    return { usable: false, cookies: [], hasAuthCookies: false, v20Blocked: false, reason: "dpapi_failed: " + String(err?.message || err) };
  }
  if (!aesKey) {
    return { usable: false, cookies: [], hasAuthCookies: false, v20Blocked: false, reason: "no_dpapi_key" };
  }

  const tmpBase = path.join(os.tmpdir(), `caw-ck-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`);
  const tmpDb = tmpBase + ".db";
  let rows = [];
  try {
    fs.copyFileSync(cookieDb, tmpDb);
    // 顺手复制 WAL/SHM（若浏览器刚关闭尚未 checkpoint，可读取最新写入的 Cookie）
    for (const suffix of ["-wal", "-shm"]) {
      const srcSide = cookieDb + suffix;
      if (fs.existsSync(srcSide)) {
        try { fs.copyFileSync(srcSide, tmpDb + suffix); } catch { /* ignore */ }
      }
    }
    const db = new DatabaseSync(tmpDb, { readOnly: true });
    try {
      rows = db.prepare("SELECT host_key, name, value, encrypted_value, path, is_secure FROM cookies WHERE host_key LIKE ?").all("%google.com%");
    } finally {
      db.close();
    }
  } catch (err) {
    return { usable: false, cookies: [], hasAuthCookies: false, v20Blocked: false, reason: "sqlite_locked_or_invalid: " + String(err?.message || err) };
  } finally {
    for (const f of [tmpDb, tmpDb + "-wal", tmpDb + "-shm"]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch { /* ignore */ }
    }
  }

  let v20Count = 0;
  const cookies = [];
  for (const r of rows) {
    let val = String(r.value || "");
    if (!val && r.encrypted_value && r.encrypted_value.length > 3) {
      try {
        const dec = decryptChromiumCookieValue(Buffer.from(r.encrypted_value), aesKey, r.host_key);
        if (dec.version === "v20") v20Count += 1;
        val = dec.value;
      } catch { /* ignore single bad row */ }
    }
    if (val) {
      cookies.push({
        host: String(r.host_key || "").toLowerCase(),
        name: String(r.name || ""),
        value: val,
        path: String(r.path || "/"),
        secure: Boolean(r.is_secure),
      });
    }
  }

  const names = new Set(cookies.map((c) => c.name));
  const hasAuthCookies = (names.has("SID") || names.has("__Secure-1PSID") || names.has("__Secure-3PSID"))
    && (names.has("SAPISID") || names.has("__Secure-3PAPISID") || names.has("SSID"));
  const v20Blocked = v20Count > 0 && !hasAuthCookies;
  return {
    usable: hasAuthCookies,
    cookies,
    hasAuthCookies,
    v20Blocked,
    reason: hasAuthCookies ? "ok" : (v20Blocked ? "v20_app_bound" : "not_logged_in"),
  };
}

// ---------------------------------------------------------------- RFC6265 轻量 Cookie Jar + 代理感知裸 HTTPS 客户端

function createCookieJar(initialCookies = []) {
  const list = initialCookies.map((c) => ({
    host: String(c.host || "").toLowerCase(),
    name: String(c.name || ""),
    value: String(c.value || ""),
  }));

  function headerFor(hostname) {
    const h = String(hostname || "").toLowerCase();
    const map = new Map();
    for (const c of list) {
      const match = c.host.startsWith(".")
        ? (h === c.host.slice(1) || h.endsWith(c.host))
        : (h === c.host);
      if (match) map.set(c.name, c.value);
    }
    return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  function absorbSetCookies(setCookieHeaders, reqHost) {
    const arr = Array.isArray(setCookieHeaders) ? setCookieHeaders : (setCookieHeaders ? [setCookieHeaders] : []);
    for (const sc of arr) {
      const parts = String(sc || "").split(";").map((s) => s.trim());
      if (!parts[0]) continue;
      const eq = parts[0].indexOf("=");
      if (eq <= 0) continue;
      const name = parts[0].slice(0, eq).trim();
      const value = parts[0].slice(eq + 1).trim();
      let domain = String(reqHost || "").toLowerCase();
      let expired = false;
      for (const attr of parts.slice(1)) {
        if (/^domain=/i.test(attr)) {
          const d = attr.slice(7).trim().toLowerCase();
          if (d) domain = d.startsWith(".") ? d : "." + d;
        } else if (/^max-age=0\b/i.test(attr)) {
          expired = true;
        }
      }
      const idx = list.findIndex((c) => c.host === domain && c.name === name);
      if (expired) {
        if (idx >= 0) list.splice(idx, 1);
      } else if (idx >= 0) {
        list[idx].value = value;
      } else {
        list.push({ host: domain, name, value });
      }
    }
  }

  function getSapisid() {
    const c = list.find((x) => x.name === "SAPISID" || x.name === "__Secure-3PAPISID");
    return c ? c.value : "";
  }

  function sapisidHash(origin) {
    const sap = getSapisid();
    if (!sap) return "";
    const ts = Math.floor(Date.now() / 1000);
    const hash = crypto.createHash("sha1").update(`${ts} ${sap} ${origin}`).digest("hex");
    return `SAPISIDHASH ${ts}_${hash}`;
  }

  return { list, headerFor, absorbSetCookies, getSapisid, sapisidHash };
}

/**
 * 解析 Electron session.resolveProxy 返回字符串（如 "PROXY 127.0.0.1:7897; DIRECT" 或 "SOCKS5 127.0.0.1:10808"）为代理 URL。
 */
function parseElectronProxyResolution(raw) {
  const text = String(raw || "").trim();
  if (!text || /^DIRECT$/i.test(text)) return "";
  for (const token of text.split(";")) {
    const part = token.trim();
    if (!part || /^DIRECT$/i.test(part)) continue;
    const m = part.match(/^(PROXY|HTTPS|HTTP|SOCKS5|SOCKS4|SOCKS)\s+([^\s;]+)$/i);
    if (!m) continue;
    const scheme = m[1].toUpperCase();
    const hostPort = m[2].trim();
    if (scheme === "SOCKS5" || scheme === "SOCKS") return `socks5://${hostPort}`;
    if (scheme === "HTTPS") return `https://${hostPort}`;
    return `http://${hostPort}`;
  }
  return "";
}

/**
 * 单次底层 HTTP/HTTPS 请求（直连或走 proxyBridge.openTunnel 代理隧道），完整保留 Cookie / Set-Cookie / 3xx Location。
 */
async function rawHttpRequest({
  url,
  method = "GET",
  headers = {},
  body = null,
  proxyUrl = "",
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  const u = new URL(url);
  const isHttps = u.protocol === "https:";
  const targetPort = Number(u.port) || (isHttps ? 443 : 80);
  const reqHeaders = {
    "user-agent": DEFAULT_UA,
    "accept-encoding": "gzip, deflate, br",
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
    connection: "close",
    ...headers,
  };
  const bodyBuf = body == null ? null : (Buffer.isBuffer(body) ? body : Buffer.from(String(body), "utf8"));
  if (bodyBuf && reqHeaders["content-length"] == null) {
    reqHeaders["content-length"] = String(bodyBuf.length);
  }

  let tunnelSocket = null;
  if (proxyUrl) {
    const opened = await proxyBridge.openTunnel(proxyUrl, u.hostname, targetPort);
    tunnelSocket = opened.socket;
    if (isHttps) {
      const tlsSock = tls.connect({
        socket: tunnelSocket,
        servername: u.hostname,
        ALPNProtocols: ["http/1.1"],
      });
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => { tlsSock.destroy(); reject(new Error("代理 TLS 握手超时")); }, timeoutMs);
        tlsSock.once("secureConnect", () => { clearTimeout(t); resolve(); });
        tlsSock.once("error", (e) => { clearTimeout(t); reject(e); });
      });
      tunnelSocket = tlsSock;
    }
  }

  return new Promise((resolve, reject) => {
    const mod = isHttps ? https : http;
    const reqOpts = {
      protocol: u.protocol,
      hostname: u.hostname,
      port: targetPort,
      path: u.pathname + u.search,
      method,
      headers: reqHeaders,
      agent: false,
      timeout: timeoutMs,
    };
    if (tunnelSocket) {
      reqOpts.createConnection = () => tunnelSocket;
    }

    const req = mod.request(reqOpts, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        let buf = Buffer.concat(chunks);
        const enc = String(res.headers["content-encoding"] || "").toLowerCase();
        try {
          if (enc.includes("br")) buf = zlib.brotliDecompressSync(buf);
          else if (enc.includes("gzip")) buf = zlib.gunzipSync(buf);
          else if (enc.includes("deflate")) buf = zlib.inflateSync(buf);
        } catch { /* fallback raw */ }
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          text: buf.toString("utf8"),
          url,
        });
      });
      res.on("error", reject);
    });
    req.on("timeout", () => {
      req.destroy(new Error(`HTTP 请求超时 (${timeoutMs}ms)`));
    });
    req.on("error", (err) => {
      if (tunnelSocket && !tunnelSocket.destroyed) {
        try { tunnelSocket.destroy(); } catch { /* ignore */ }
      }
      reject(err);
    });
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

/**
 * 带 Cookie Jar 的自动跳转请求器（跨子域自动切换 Cookie 并吸收每跳 Set-Cookie）。
 */
async function jarRequest(jar, url, {
  method = "GET",
  headers = {},
  body = null,
  proxyUrl = "",
  maxHops = 8,
  stopAtLocalhost = false,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  let cur = url;
  const started = Date.now();
  const hops = [];
  for (let i = 0; i < maxHops; i++) {
    const u = new URL(cur);
    const cookieStr = jar.headerFor(u.hostname);
    const reqHdrs = i === 0 ? { ...headers } : {};
    if (cookieStr) reqHdrs.cookie = cookieStr;
    const res = await rawHttpRequest({
      url: cur,
      method: i === 0 ? method : "GET",
      headers: reqHdrs,
      body: i === 0 ? body : null,
      proxyUrl,
      timeoutMs,
    });
    jar.absorbSetCookies(res.headers["set-cookie"], u.hostname);
    const loc = String(res.headers.location || "").trim();
    hops.push({ status: res.status, host: u.hostname, path: u.pathname });
    if (res.status >= 300 && res.status < 400 && loc) {
      const next = new URL(loc, cur).href;
      if (stopAtLocalhost && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(next)) {
        return { status: res.status, url: next, text: "", headers: res.headers, hops, ms: Date.now() - started, localhostHit: true };
      }
      cur = next;
      continue;
    }
    return { status: res.status, url: cur, text: res.text, headers: res.headers, hops, ms: Date.now() - started, localhostHit: false };
  }
  return { status: 0, url: cur, text: "", headers: {}, hops, ms: Date.now() - started, localhostHit: false };
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'");
}

function decodeHtmlEntities(s) {
  return String(s || "")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractWizTokens(html) {
  const s = String(html || "");
  return {
    snlm: s.match(/"SNlM0e":"([^"]+)"/)?.[1] || "",
    fsid: s.match(/"FdrFJe":"([^"]+)"/)?.[1] || "",
    bl: s.match(/"cfb2h":"([^"]+)"/)?.[1] || "",
  };
}

function extractHrefs(html) {
  const out = [];
  const re = /href="([^"]+)"/gi;
  let m;
  while ((m = re.exec(String(html || ""))) !== null) {
    out.push(m[1]);
  }
  return out;
}

// ---------------------------------------------------------------- 纯 HTTP 探测①：关联地区 / 年龄 / 付款资料 / One 支付国家

async function fetchOneGi6jddHttp(jar, proxyUrl) {
  const r = await jarRequest(jar, "https://one.google.com/settings?hl=en", { proxyUrl });
  if (/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(r.url)) {
    return { signedIn: false, ok: false, paymentCountry: "", countryCode: "", storagePlan: "" };
  }
  const { snlm, fsid, bl } = extractWizTokens(r.text);
  if (!snlm) {
    return { signedIn: true, ok: false, paymentCountry: "", countryCode: "", storagePlan: "" };
  }
  const body = new URLSearchParams({
    "f.req": JSON.stringify([[["GI6Jdd", "[]", null, "generic"]]]),
    at: snlm,
  });
  const rpcUrl = `https://one.google.com/_/SubscriptionsManagementUi/data/batchexecute?rpcids=GI6Jdd${fsid ? `&f.sid=${encodeURIComponent(fsid)}` : ""}${bl ? `&bl=${encodeURIComponent(bl)}` : ""}&hl=en&rt=c`;
  const auth = jar.sapisidHash("https://one.google.com");
  const rr = await jarRequest(jar, rpcUrl, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      origin: "https://one.google.com",
      referer: "https://one.google.com/settings?hl=en",
      ...(auth ? { authorization: auth } : {}),
    },
    body: body.toString(),
    proxyUrl,
    maxHops: 2,
  });
  const parsed = familyCarpool.parseOneSettingsGi6jdd(rr.text);
  return { signedIn: true, ...parsed };
}

/**
 * 纯 HTTP 极速探测单号：关联地区 + 条款生效日 + 年龄状态 + 付款资料状态 + 准确支付国家（~1.5–2.5s，零浏览器）。
 */
async function probeAccountProfileHttp({ profileDir, proxyUrl = "", email = "" }) {
  const started = Date.now();
  const ck = await loadGoogleCookiesFromProfile(profileDir);
  if (!ck.usable) {
    return { ok: false, signedIn: false, fallbackToBrowser: true, reason: ck.reason, mode: "http" };
  }
  const jar = createCookieJar(ck.cookies);

  const [rTerms, rAge, rPay, rOne] = await Promise.all([
    jarRequest(jar, "https://policies.google.com/terms?hl=zh-CN", { proxyUrl }).catch(() => null),
    jarRequest(jar, "https://myaccount.google.com/age-verification?hl=zh-CN", { proxyUrl }).catch(() => null),
    jarRequest(jar, "https://payments.google.com/gp/w/u/0/home/settings?hl=zh-CN", { proxyUrl }).catch(() => null),
    fetchOneGi6jddHttp(jar, proxyUrl).catch(() => null),
  ]);

  const ageSignedIn = Boolean(rAge && rAge.status === 200 && !/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(rAge.url));
  const paySignedIn = Boolean(rPay && rPay.status === 200 && !/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(rPay.url));
  const oneSignedIn = Boolean(rOne && rOne.signedIn);
  const signedIn = ageSignedIn || paySignedIn || oneSignedIn;

  if (!signedIn) {
    return {
      ok: false,
      signedIn: false,
      fallbackToBrowser: true,
      reason: "cookies_expired",
      mode: "http",
      ms: Date.now() - started,
    };
  }

  // 1) Terms 关联国家
  let country = "";
  let effectiveDate = "";
  if (rTerms && rTerms.status === 200) {
    const parsedTerms = profileProbe.parseTermsPage(stripHtml(rTerms.text), false);
    country = parsedTerms.country || "";
    effectiveDate = parsedTerms.effectiveDate || "";
  }

  // 2) 年龄验证状态
  let ageStatus = "unknown";
  let ageMethods = [];
  if (rAge && ageSignedIn) {
    const parsedAge = profileProbe.parseAgeVerificationPage(rAge.url, stripHtml(rAge.text));
    ageStatus = parsedAge.ageStatus || "unknown";
    ageMethods = parsedAge.methods || [];
  }

  // 3) 付款资料状态（若命中 reauthprompt，立即免重验交叉拉 myaccount/payments-and-subscriptions 实锤）
  let paymentProfileStatus = "unknown";
  let paymentProbeReason = "";
  if (rPay && paySignedIn) {
    const payText = stripHtml(rPay.text);
    if (profileProbe.isPaymentReauthPrompt(rPay.url, payText)) {
      paymentProbeReason = "reauth_prompt";
      try {
        const rMa = await jarRequest(jar, "https://myaccount.google.com/payments-and-subscriptions?hl=zh-CN", { proxyUrl });
        const maParsed = profileProbe.parseMyAccountPaymentsPage(rMa.url, stripHtml(rMa.text), extractHrefs(rMa.text));
        if (maParsed.paymentProfileStatus && maParsed.paymentProfileStatus !== "unknown") {
          paymentProfileStatus = maParsed.paymentProfileStatus;
          paymentProbeReason = "reauth_cross_verified";
        } else {
          // 命中 payments reauthprompt 本身也意味着 Google 存在敏感付款资料需重验
          paymentProfileStatus = "has_profile";
          paymentProbeReason = "reauth_implied_profile";
        }
      } catch {
        paymentProfileStatus = "has_profile";
        paymentProbeReason = "reauth_implied_profile";
      }
    } else {
      const parsedPay = profileProbe.parsePaymentProfilePage(rPay.url, payText);
      paymentProfileStatus = parsedPay.paymentProfileStatus || "unknown";
    }
  }

  // 4) Google One GI6Jdd 准确支付国家（独立于关联地区）
  let paymentCountry = "";
  if (rOne && rOne.ok && rOne.paymentCountry && paymentProfileStatus !== "no_profile") {
    paymentCountry = familyCarpool.normalizePaymentCountry(rOne.paymentCountry);
  }

  return {
    ok: true,
    signedIn: true,
    fallbackToBrowser: false,
    mode: "http",
    email,
    country,
    effectiveDate,
    ageStatus,
    ageMethods,
    paymentProfileStatus,
    paymentProbeReason,
    paymentCountry,
    storagePlan: rOne?.storagePlan || "",
    ms: Date.now() - started,
  };
}

// ---------------------------------------------------------------- 纯 HTTP 探测②：Flow 积分 + Colab CCU

/**
 * 纯 HTTP 极速探测 Google Flow 剩余积分与 Google Colab 算力点（~1.5–2.5s，零浏览器）。
 */
async function probeFlowAndColabHttp({
  profileDir,
  proxyUrl = "",
  probeFlow = true,
  probeColab = true,
}) {
  const started = Date.now();
  const ck = await loadGoogleCookiesFromProfile(profileDir);
  if (!ck.usable) {
    return { ok: false, signedIn: false, fallbackToBrowser: true, reason: ck.reason, mode: "http" };
  }
  const jar = createCookieJar(ck.cookies);

  const tasks = [];
  // Colab CCU
  tasks.push(probeColab ? (async () => {
    const r = await jarRequest(jar, "https://colab.research.google.com/tun/m/ccu-info?authuser=0", {
      headers: {
        referer: "https://colab.research.google.com/notebook",
        origin: "https://colab.research.google.com",
      },
      proxyUrl,
    });
    if (r.status !== 200 || /accounts\.google\.com/i.test(r.url)) {
      return { signedIn: false, parsed: { ok: false, ccu: null, tier: "", eligibleGpus: [], activeRuntimes: 0 } };
    }
    return { signedIn: true, parsed: creditsProbe.parseColabCcuResponse(r.text) };
  })().catch(() => ({ signedIn: false, parsed: { ok: false } })) : Promise.resolve(null));

  // Flow nzlxg
  tasks.push(probeFlow ? (async () => {
    const r = await jarRequest(jar, "https://flow.google.com/?hl=en", { proxyUrl });
    if (/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(r.url)) {
      return { signedIn: false, parsed: { ok: false, remaining: null, total: null, resetAt: "", tier: "" } };
    }
    const { snlm, fsid, bl } = extractWizTokens(r.text);
    if (!snlm) {
      return { signedIn: true, parsed: creditsProbe.parseFlowDomFallback(stripHtml(r.text)) };
    }
    const body = new URLSearchParams({
      "f.req": JSON.stringify([[["nzlxg", "[]", null, "generic"]]]),
      at: snlm,
    });
    const rpcUrl = `https://flow.google.com/_/AiSandboxAngularFrontend/data/batchexecute?rpcids=nzlxg${fsid ? `&f.sid=${encodeURIComponent(fsid)}` : ""}${bl ? `&bl=${encodeURIComponent(bl)}` : ""}&hl=en&rt=c`;
    const auth = jar.sapisidHash("https://flow.google.com");
    const rr = await jarRequest(jar, rpcUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
        origin: "https://flow.google.com",
        referer: "https://flow.google.com/?hl=en",
        ...(auth ? { authorization: auth } : {}),
      },
      body: body.toString(),
      proxyUrl,
      maxHops: 2,
    });
    return { signedIn: true, parsed: creditsProbe.parseFlowNzlxgResponse(rr.text) };
  })().catch(() => ({ signedIn: false, parsed: { ok: false } })) : Promise.resolve(null));

  const [colabRes, flowRes] = await Promise.all(tasks);
  const signedIn = Boolean((colabRes && colabRes.signedIn) || (flowRes && flowRes.signedIn));
  if (!signedIn) {
    return { ok: false, signedIn: false, fallbackToBrowser: true, reason: "cookies_expired", mode: "http", ms: Date.now() - started };
  }

  const colabOk = !probeColab || Boolean(colabRes?.parsed?.ok);
  const flowOk = !probeFlow || Boolean(flowRes?.parsed?.ok);
  const out = {
    ok: colabOk || flowOk,
    signedIn: true,
    fallbackToBrowser: (!colabOk && !flowOk),
    mode: "http",
    ms: Date.now() - started,
  };
  if (probeFlow && flowRes?.parsed) {
    out.flow = {
      ok: Boolean(flowRes.parsed.ok),
      remaining: flowRes.parsed.remaining ?? null,
      total: flowRes.parsed.total ?? null,
      resetAt: flowRes.parsed.resetAt || "",
      tier: flowRes.parsed.tier || "",
      source: "http_nzlxg",
    };
  }
  if (probeColab && colabRes?.parsed) {
    out.colab = {
      ok: Boolean(colabRes.parsed.ok),
      ccu: colabRes.parsed.ccu ?? null,
      consumptionRateHourly: colabRes.parsed.consumptionRateHourly ?? 0,
      activeRuntimes: colabRes.parsed.activeRuntimes ?? 0,
      eligibleGpus: colabRes.parsed.eligibleGpus || [],
      ineligibleGpus: colabRes.parsed.ineligibleGpus || [],
      tier: colabRes.parsed.tier || "",
      source: "http_ccu_info",
    };
  }
  return out;
}

// ---------------------------------------------------------------- 纯 HTTP 探测③：家庭组拼车母号/子号状态（支付资料 + 支付国 + 家庭空位）

function parseFamilyDetailsHtml(url, html, selfEmail = "") {
  if (/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(String(url || ""))) {
    return { signedIn: false, role: "unknown", remainingSlots: -1, memberCount: 0, memberEmails: [] };
  }
  const rawHtml = String(html || "");
  const text = stripHtml(rawHtml).replace(/\s+/g, " ");
  const hasGetStarted = /get started|create a family group|开始使用|创建家庭群组/i.test(text);
  const memberLinks = [...new Set([...rawHtml.matchAll(/family\/member\/g\/(\d+)/gi)].map((m) => m[1]))];
  const hasSendInv = /send invitations?|invite family members?|发送邀请|邀请家庭成员/i.test(text);
  const slotsM = text.match(/(\d+)\s+invitations?\s+left/i) || text.match(/还可邀请\s*(\d+)\s*(?:位|人|名)/);
  let remainingSlots = slotsM ? Number(slotsM[1]) : -1;

  // 提取页面里的成员邮箱（排除 google.com 系统邮箱）
  const emails = [...new Set((rawHtml.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])
    .map((e) => e.toLowerCase())
    .filter((e) => !/@(?:google|gstatic|googleapis|googleusercontent|example)\./i.test(e)))];
  const selfLower = String(selfEmail || "").toLowerCase();

  let role = "none";
  if (hasGetStarted && memberLinks.length === 0 && !hasSendInv) {
    role = "none";
    remainingSlots = 5;
  } else if (hasSendInv || remainingSlots >= 0 || /family manager|家庭群组管理员/i.test(text)) {
    const isSelfManager = /you['’]re the family manager|您是家庭群组管理员|send invitations?|发送邀请/i.test(text) || remainingSlots >= 0;
    role = isSelfManager ? "manager" : "member";
    if (role === "manager" && remainingSlots < 0 && memberLinks.length > 0) {
      remainingSlots = Math.max(0, 6 - memberLinks.length);
    }
  } else if (memberLinks.length > 0 || /leave family group|退出家庭群组/i.test(text)) {
    role = "member";
  }

  return {
    signedIn: true,
    role,
    hasFamily: role === "manager" || role === "member",
    remainingSlots,
    memberCount: memberLinks.length || emails.length,
    memberEmails: emails.filter((e) => e !== selfLower),
  };
}

/**
 * 纯 HTTP 极速探测家庭组拼车工作台所需状态：支付资料 + Google One 准确支付国家 + 家庭组角色与空位（~1.5–2.5s）。
 */
async function probeMotherStatusHttp({ profileDir, proxyUrl = "", email = "" }) {
  const started = Date.now();
  const ck = await loadGoogleCookiesFromProfile(profileDir);
  if (!ck.usable) {
    return { ok: false, signedIn: false, fallbackToBrowser: true, reason: ck.reason, mode: "http" };
  }
  const jar = createCookieJar(ck.cookies);

  const [rPay, rOne, rFam] = await Promise.all([
    jarRequest(jar, "https://payments.google.com/gp/w/u/0/home/settings?hl=zh-CN", { proxyUrl }).catch(() => null),
    fetchOneGi6jddHttp(jar, proxyUrl).catch(() => null),
    jarRequest(jar, "https://myaccount.google.com/family/details?hl=en", { proxyUrl }).catch(() => null),
  ]);

  const paySignedIn = Boolean(rPay && rPay.status === 200 && !/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(rPay.url));
  const famInfo = rFam ? parseFamilyDetailsHtml(rFam.url, rFam.text, email) : { signedIn: false };
  const signedIn = paySignedIn || Boolean(rOne?.signedIn) || Boolean(famInfo.signedIn);
  if (!signedIn) {
    return { ok: false, signedIn: false, fallbackToBrowser: true, reason: "cookies_expired", mode: "http", ms: Date.now() - started };
  }

  let paymentProfileStatus = "unknown";
  if (rPay && paySignedIn) {
    const payText = stripHtml(rPay.text);
    if (profileProbe.isPaymentReauthPrompt(rPay.url, payText)) {
      paymentProfileStatus = "has_profile";
    } else {
      paymentProfileStatus = profileProbe.parsePaymentProfilePage(rPay.url, payText).paymentProfileStatus || "unknown";
    }
  }

  let paymentCountry = "";
  if (rOne && rOne.ok && rOne.paymentCountry && paymentProfileStatus !== "no_profile") {
    paymentCountry = familyCarpool.normalizePaymentCountry(rOne.paymentCountry);
  }
  if (paymentProfileStatus === "unknown" && paymentCountry) {
    paymentProfileStatus = "has_profile";
  }

  return {
    ok: true,
    signedIn: true,
    fallbackToBrowser: false,
    mode: "http",
    paymentProfileStatus,
    paymentCountry,
    storagePlan: rOne?.storagePlan || "",
    familyRole: famInfo.role || "unknown",
    hasFamily: Boolean(famInfo.hasFamily),
    remainingSlots: Number.isInteger(famInfo.remainingSlots) ? famInfo.remainingSlots : -1,
    memberCount: famInfo.memberCount || 0,
    memberEmails: famInfo.memberEmails || [],
    ms: Date.now() - started,
  };
}

// ---------------------------------------------------------------- 纯 HTTP 极速提 RT（已登录账号零浏览器直出）

/**
 * 纯 HTTP 解析 OAuthUi qu7pO batchexecute 响应中的 localhost 回调链接。
 */
function extractOAuthCallbackFromBatchResponse(rawText, expectedPort = 51121) {
  const portRe = new RegExp(`http://(?:localhost|127\\.0\\.0\\.1):${expectedPort}/oauth-callback[^"'\\s]+`, "i");
  for (const line of String(rawText || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("[")) continue;
    try {
      const outer = JSON.parse(trimmed);
      if (!Array.isArray(outer)) continue;
      for (const item of outer) {
        if (Array.isArray(item) && item[0] === "wrb.fr" && typeof item[2] === "string") {
          const m = item[2].match(portRe);
          if (m) {
            let decoded = m[0];
            try { decoded = JSON.parse(`"${m[0]}"`); } catch { /* ignore */ }
            return decoded.replace(/\\u0026/gi, "&").replace(/\\u003d/gi, "=").replace(/\\\//g, "/");
          }
        }
      }
    } catch { /* ignore */ }
  }
  return "";
}

/**
 * 已登录账号纯 HTTP 极速提 RT（零启动浏览器，耗时 ~2.5–3.5s）：
 * 1. 读取 Profile 解密 Cookies；
 * 2. 携带 PKCE S256 请求 accounts.google.com/o/oauth2/v2/auth；
 * 3. 若 Google 直接 302 回调 localhost 则立即拿 code；
 * 4. 若落入第一方原生确认页（/signin/oauth/v3/firstparty/nativeapp），解析 WIZ SNlM0e 与 data-p 提交 qu7pO 确认；
 * 5. 用 code + code_verifier 调用标准 oauth2.googleapis.com/token 换取 refresh_token。
 * 任何登录失效 / 2FA / 风控 / 未知授权页均优雅返回 { ok: false, fallbackToBrowser: true }。
 */
async function extractOAuthTokenHttp({
  profileDir,
  proxyUrl = "",
  email = "",
  clientId,
  clientSecret,
  scope = oauthMod.OAUTH_SCOPES,
  exchangeFetchImpl = null,
}) {
  const started = Date.now();
  const cid = String(clientId || "").trim();
  const csec = String(clientSecret || "").trim();
  if (!cid || !csec) {
    return { ok: false, fallbackToBrowser: false, reason: "missing_oauth_client", ms: 0 };
  }

  const ck = await loadGoogleCookiesFromProfile(profileDir);
  if (!ck.usable) {
    return { ok: false, fallbackToBrowser: true, reason: ck.reason, ms: Date.now() - started };
  }

  const jar = createCookieJar(ck.cookies);
  const pkce = oauthMod.createPkcePair();
  const state = crypto.randomBytes(16).toString("hex");
  const port = oauthMod.PREFERRED_CALLBACK_PORT || 51121;
  const redirectUri = `http://localhost:${port}${oauthMod.CALLBACK_PATH || "/oauth-callback"}`;
  const authUrl = oauthMod.buildAuthUrl({
    clientId: cid,
    redirectUri,
    state,
    codeChallenge: pkce.challenge,
    loginHint: email,
    scope,
  });

  const navRes = await jarRequest(jar, authUrl, {
    proxyUrl,
    maxHops: 10,
    stopAtLocalhost: true,
    timeoutMs: 18000,
  });

  let callbackUrl = "";
  if (navRes.localhostHit) {
    callbackUrl = navRes.url;
  } else if (/accounts\.google\.com\/signin\/oauth\/v3\/firstparty\/nativeapp/i.test(navRes.url)) {
    const { snlm, fsid, bl } = extractWizTokens(navRes.text);
    const dpMatch = navRes.text.match(/jsrenderer="WrMhxd"[^>]*data-p="%\.@\.([^"]+)"/)
      || navRes.text.match(/data-p="%\.@\.(\[null,&quot;[^"]+\])"[^>]*jscontroller="wafvFe"/);
    if (!snlm || !dpMatch) {
      return { ok: false, fallbackToBrowser: true, reason: "nativeapp_parse_miss", ms: Date.now() - started };
    }
    let lx = null;
    try {
      const rawDp = decodeHtmlEntities(dpMatch[1]);
      const parsed = JSON.parse(rawDp.startsWith("[") && rawDp.endsWith("]]") ? "[" + rawDp : rawDp);
      lx = Array.isArray(parsed) ? parsed[0] : null;
    } catch {
      return { ok: false, fallbackToBrowser: true, reason: "nativeapp_datap_invalid", ms: Date.now() - started };
    }
    if (!lx) {
      return { ok: false, fallbackToBrowser: true, reason: "nativeapp_lx_empty", ms: Date.now() - started };
    }

    const reqPayload = JSON.stringify([true, null, null, lx]);
    const body = new URLSearchParams({
      "f.req": JSON.stringify([[["qu7pO", reqPayload, null, "generic"]]]),
      at: snlm,
    });
    const srcPath = new URL(navRes.url).pathname;
    const rpcUrl = `https://accounts.google.com/_/OAuthUi/data/batchexecute?rpcids=qu7pO&source-path=${encodeURIComponent(srcPath)}&f.sid=${encodeURIComponent(fsid)}&bl=${encodeURIComponent(bl)}&hl=zh-CN&rt=c`;
    const rpcRes = await jarRequest(jar, rpcUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
        "x-same-domain": "1",
        origin: "https://accounts.google.com",
        referer: navRes.url,
      },
      body: body.toString(),
      proxyUrl,
      maxHops: 2,
      timeoutMs: 18000,
    });
    if (rpcRes.status !== 200) {
      return { ok: false, fallbackToBrowser: true, reason: `qu7pO_http_${rpcRes.status}`, ms: Date.now() - started };
    }
    callbackUrl = extractOAuthCallbackFromBatchResponse(rpcRes.text, port);
    if (!callbackUrl) {
      return { ok: false, fallbackToBrowser: true, reason: "qu7pO_no_callback", ms: Date.now() - started };
    }
  } else {
    // 落入了登录页 / 2FA / 第三方授权页 / 风控页 → 回落真实浏览器
    let landedPath = "";
    try { landedPath = new URL(navRes.url).pathname; } catch { /* ignore */ }
    return { ok: false, fallbackToBrowser: true, reason: `needs_browser:${landedPath || navRes.status}`, ms: Date.now() - started };
  }

  let parsedCb;
  try {
    parsedCb = oauthMod.parseCallbackUrl(callbackUrl, state);
  } catch (err) {
    return { ok: false, fallbackToBrowser: true, reason: String(err?.message || err), ms: Date.now() - started };
  }

  // 用 code 换取 refresh_token（优先走传入的代理 fetch，否则用 rawHttpRequest 走同一代理）
  const doExchangeFetch = exchangeFetchImpl || (async (u, opts) => {
    const r = await rawHttpRequest({
      url: u,
      method: opts?.method || "POST",
      headers: opts?.headers || {},
      body: opts?.body || null,
      proxyUrl,
      timeoutMs: 25000,
    });
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      text: async () => r.text,
    };
  });

  const token = await oauthMod.exchangeAuthCode({
    code: parsedCb.code,
    codeVerifier: pkce.verifier,
    redirectUri,
    clientId: cid,
    clientSecret: csec,
  }, doExchangeFetch);

  return {
    ok: true,
    fallbackToBrowser: false,
    mode: "http",
    token,
    clientId: cid,
    clientSecret: csec,
    ms: Date.now() - started,
  };
}

// ---------------------------------------------------------------- v0.14.1 纯 HTTP 家庭组拼车协议引擎（建家 / 开共享 / 发邀 / 并发入组）

const FAMILY_RPC_HEADER = [null, null, ["v2", 18, null, ["googleaccount"]]];

function extractFullWizTokens(html) {
  const s = String(html || "");
  return {
    snlm: s.match(/"SNlM0e":"([^"]+)"/)?.[1] || "",
    fsid: s.match(/"FdrFJe":"([^"]+)"/)?.[1] || "",
    bl: s.match(/"cfb2h":"([^"]+)"/)?.[1] || "",
    thykhd: s.match(/"thykhd":"([^"]+)"/)?.[1] || "",
  };
}

/**
 * 纯函数：解析 Google Boq/WIZ batchexecute 的 wrb.fr 响应行。
 * 返回 { ok, found, data, errorCode, rawPayload }
 */
function parseWrbEnvelope(rawText, rpcId) {
  const raw = String(rawText || "").replace(/^\)\]\}'\s*/, "");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("[")) continue;
    try {
      const outer = JSON.parse(trimmed);
      if (!Array.isArray(outer)) continue;
      for (const item of outer) {
        if (Array.isArray(item) && item[0] === "wrb.fr" && (!rpcId || item[1] === rpcId)) {
          const payloadStr = typeof item[2] === "string" ? item[2] : null;
          const errArr = Array.isArray(item[5]) ? item[5] : null;
          const errorCode = errArr && Number.isFinite(Number(errArr[0])) ? Number(errArr[0]) : 0;
          if (payloadStr !== null) {
            let parsed = null;
            try { parsed = JSON.parse(payloadStr); } catch { parsed = payloadStr; }
            return { ok: errorCode === 0, found: true, data: parsed, errorCode, rawPayload: payloadStr };
          }
          return { ok: false, found: true, data: null, errorCode: errorCode || -1, rawPayload: "" };
        }
      }
    } catch { /* ignore chunk length lines */ }
  }
  return { ok: false, found: false, data: null, errorCode: 0, rawPayload: "" };
}

/**
 * 纯函数：从 ZcSlGc（待确认家庭组邀请列表）响应中提取各条邀请的 invitation_token（field 11）与母号信息。
 * 优先匹配指定 motherEmail；未指定或未匹配到邮箱时返回首个有效邀请 token。
 */
function extractPendingInvitationTokens(zcSlGcData, motherEmail = "") {
  const list = Array.isArray(zcSlGcData?.[1]) ? zcSlGcData[1] : (Array.isArray(zcSlGcData) ? zcSlGcData : []);
  const items = [];
  for (const xv of list) {
    if (!Array.isArray(xv)) continue;
    const h8a = Array.isArray(xv[0]) ? xv[0] : xv;
    const token = typeof h8a?.[10] === "string" ? h8a[10].trim() : "";
    if (!token) continue;
    const role = Number(h8a?.[3]) || 3;
    const appId = typeof h8a?.[6] === "string" && h8a[6] ? h8a[6] : "googleaccount";
    // 从嵌套成员数组提取邀请方邮箱，方便精确匹配目标母号
    const rawStr = JSON.stringify(xv);
    const emails = [...new Set((rawStr.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []).map((e) => e.toLowerCase()))];
    items.push({ token, role, appId, emails });
  }
  const want = String(motherEmail || "").trim().toLowerCase();
  let preferred = null;
  if (want) {
    preferred = items.find((it) => it.emails.includes(want)) || null;
  }
  if (!preferred && items.length > 0) preferred = items[0];
  return { items, preferred };
}

/**
 * 纯函数：解析 xN05r（母号批量发家庭组邀请）响应数据。
 * data[1] 为成功创建的邀请条目，data[2] 为失败列表 [[email, [errCode]], ...]。
 */
function parseInviteMembersResponse(xN05rData, requestedEmails = []) {
  const cleanReq = [...new Set((requestedEmails || []).map((e) => String(e || "").trim().toLowerCase()).filter(Boolean))];
  if (!Array.isArray(xN05rData)) {
    return { ok: false, invitedEmails: [], failedItems: [] };
  }
  const failedMap = new Map();
  const rawFailed = Array.isArray(xN05rData[2]) ? xN05rData[2] : [];
  for (const f of rawFailed) {
    if (!Array.isArray(f)) continue;
    const em = String(f[0] || "").trim().toLowerCase();
    const code = Array.isArray(f[1]) ? Number(f[1][0]) : Number(f[1] || 0);
    if (em) failedMap.set(em, code);
  }

  const createdSet = new Set();
  const rawCreated = Array.isArray(xN05rData[1]) ? xN05rData[1] : [];
  for (const c of rawCreated) {
    if (!Array.isArray(c)) continue;
    const em = String(c[10] || (Array.isArray(c[1]) ? c[1][0] : "") || "").trim().toLowerCase();
    if (em) createdSet.add(em);
  }

  const invitedEmails = [];
  const failedItems = [];
  for (const em of cleanReq) {
    if (failedMap.has(em)) {
      const code = failedMap.get(em);
      failedItems.push({ email: em, code, reason: `邀请被拒（错误码 ${code || "unknown"}）` });
    } else if (createdSet.size === 0 || createdSet.has(em)) {
      invitedEmails.push(em);
    }
  }
  // 若有额外成功返回但未在 cleanReq 精确匹配的条目一并计入
  for (const em of createdSet) {
    if (!invitedEmails.includes(em) && !failedMap.has(em)) invitedEmails.push(em);
  }
  return {
    ok: invitedEmails.length > 0 || (cleanReq.length === 0),
    invitedEmails,
    failedItems,
  };
}

async function callAccountSettingsRpc(jar, wizCtx, rpcId, payload, proxyUrl = "") {
  const url = `https://myaccount.google.com/_/AccountSettingsUi/data/batchexecute?rpcids=${encodeURIComponent(rpcId)}${wizCtx.fsid ? `&f.sid=${encodeURIComponent(wizCtx.fsid)}` : ""}${wizCtx.bl ? `&bl=${encodeURIComponent(wizCtx.bl)}` : ""}&hl=en&rt=c`;
  const body = new URLSearchParams({
    "f.req": JSON.stringify([[[rpcId, JSON.stringify(payload), null, "generic"]]]),
    at: wizCtx.snlm,
  });
  const auth = jar.sapisidHash("https://myaccount.google.com");
  const res = await jarRequest(jar, url, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      "x-same-domain": "1",
      origin: "https://myaccount.google.com",
      referer: "https://myaccount.google.com/family/details?hl=en",
      ...(auth ? { authorization: auth } : {}),
    },
    body: body.toString(),
    proxyUrl,
    maxHops: 2,
    timeoutMs: 18000,
  });
  const wrb = parseWrbEnvelope(res.text, rpcId);
  return { status: res.status, ms: res.ms, ...wrb };
}

/**
 * 纯 HTTP 开启 Google One 家庭共享（one.google.com F4mztc）。
 */
async function enableGoogleOneSharingHttp(jar, proxyUrl = "") {
  const page = await jarRequest(jar, "https://one.google.com/settings?hl=en", { proxyUrl, timeoutMs: 18000 });
  if (/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(page.url)) {
    return { ok: false, sharingEnabled: "unknown", fallbackToBrowser: true, reason: "one_need_login" };
  }
  const alreadyOn = /Share Google One with family[\s\S]{0,700}(?:checked="true"|aria-checked="true")/i.test(page.text);
  if (alreadyOn) {
    return { ok: true, sharingEnabled: "yes", alreadyEnabled: true, fallbackToBrowser: false };
  }
  const wiz = extractFullWizTokens(page.text);
  if (!wiz.snlm || !wiz.thykhd) {
    return { ok: false, sharingEnabled: "unknown", fallbackToBrowser: true, reason: "one_tokens_missing" };
  }
  const rpcUrl = `https://one.google.com/_/SubscriptionsManagementUi/data/batchexecute?rpcids=F4mztc${wiz.fsid ? `&f.sid=${encodeURIComponent(wiz.fsid)}` : ""}${wiz.bl ? `&bl=${encodeURIComponent(wiz.bl)}` : ""}&hl=en&rt=c`;
  const payload = [true, [[null, 1]], [null, [wiz.thykhd], 1]];
  const body = new URLSearchParams({
    "f.req": JSON.stringify([[["F4mztc", JSON.stringify(payload), null, "generic"]]]),
    at: wiz.snlm,
  });
  const auth = jar.sapisidHash("https://one.google.com");
  const rr = await jarRequest(jar, rpcUrl, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      "x-same-domain": "1",
      origin: "https://one.google.com",
      referer: "https://one.google.com/settings?hl=en",
      ...(auth ? { authorization: auth } : {}),
    },
    body: body.toString(),
    proxyUrl,
    maxHops: 2,
    timeoutMs: 18000,
  });
  const wrb = parseWrbEnvelope(rr.text, "F4mztc");
  if (rr.status === 200 && wrb.ok) {
    return { ok: true, sharingEnabled: "yes", alreadyEnabled: false, fallbackToBrowser: false };
  }
  return {
    ok: false,
    sharingEnabled: "unknown",
    fallbackToBrowser: true,
    reason: `one_share_rpc_err:${wrb.errorCode || rr.status}`,
  };
}

/**
 * 纯 HTTP 母号一站式：建家（Wffnob + c5gch）+ 开启 Google One 家庭共享（F4mztc）+ 一次性批量发 1–5 份邀请（xN05r）。
 * 零开浏览器，全程约 2.5–4.5 秒；遇未登录 / 需重验 / CVC 验证自动返回 fallbackToBrowser: true 交给浏览器接管。
 */
async function setupMotherAndInviteHttp({
  profileDir,
  proxyUrl = "",
  email = "",
  ensureSharing = true,
  invitees = [],
  onLog = null,
}) {
  const started = Date.now();
  const log = (msg) => { if (typeof onLog === "function") onLog(msg); };
  const cleanInvitees = [...new Set((invitees || []).map((e) => String(e || "").trim().toLowerCase()).filter((e) => e.includes("@")))].slice(0, 5);

  const ck = await loadGoogleCookiesFromProfile(profileDir);
  if (!ck.usable) {
    return { ok: false, status: "need_login", fallbackToBrowser: true, reason: ck.reason, mode: "http" };
  }
  const jar = createCookieJar(ck.cookies);

  const page = await jarRequest(jar, "https://myaccount.google.com/family/details?hl=en", { proxyUrl, timeoutMs: 18000 });
  if (/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(page.url)) {
    return { ok: false, status: "need_login", fallbackToBrowser: true, reason: "母号 Cookie 已过期", mode: "http" };
  }
  const wiz = extractFullWizTokens(page.text);
  if (!wiz.snlm) {
    return { ok: false, status: "parse_failed", fallbackToBrowser: true, reason: "未获取到 AccountSettingsUi 令牌", mode: "http" };
  }

  const famBefore = parseFamilyDetailsHtml(page.url, page.text, email);
  if (famBefore.role === "member") {
    return { ok: false, status: "not_manager", fallbackToBrowser: false, reason: "该母号当前已是其他家庭组普通成员（非管理员）", mode: "http" };
  }

  // 1) 若尚未建家，走 Wffnob（取 auditToken）+ c5gch（确认建家）
  let createdFamily = false;
  if (famBefore.role === "none") {
    log("⚡ [纯HTTP] 检测到母号尚未建家，正在直调 Wffnob + c5gch 自动建家…");
    if (!wiz.thykhd) {
      return { ok: false, status: "create_needs_browser", fallbackToBrowser: true, reason: "缺少建家令牌，切换浏览器建家", mode: "http" };
    }
    const pre = await callAccountSettingsRpc(jar, wiz, "Wffnob", [FAMILY_RPC_HEADER], proxyUrl);
    const auditToken = Array.isArray(pre.data) && typeof pre.data[3] === "string" ? pre.data[3] : "";
    if (!pre.ok || !auditToken) {
      return { ok: false, status: "create_precheck_failed", fallbackToBrowser: true, reason: `建家预检需浏览器确认 (code=${pre.errorCode || pre.status})`, mode: "http" };
    }
    const crt = await callAccountSettingsRpc(jar, wiz, "c5gch", [FAMILY_RPC_HEADER, [auditToken], [null, [wiz.thykhd]]], proxyUrl);
    if (!crt.ok) {
      return { ok: false, status: "create_failed", fallbackToBrowser: true, reason: `纯 HTTP 建家返回 code=${crt.errorCode || crt.status}，切换浏览器处理`, mode: "http" };
    }
    createdFamily = true;
    log("⚡ [纯HTTP] 母号建家成功！");
  }

  // 2) 开启 Google One 家庭共享（F4mztc）
  let sharingEnabled = /sharing this plan with your family|sharing google one with your family/i.test(page.text) ? "yes" : "unknown";
  if (ensureSharing && sharingEnabled !== "yes") {
    log("⚡ [纯HTTP] 正在检查并开启 Google One 家庭共享…");
    try {
      const sh = await enableGoogleOneSharingHttp(jar, proxyUrl);
      if (sh.ok) {
        sharingEnabled = "yes";
        log(sh.alreadyEnabled ? "⚡ [纯HTTP] Google One 家庭共享已处于开启状态。" : "⚡ [纯HTTP] 已开启 Google One 家庭共享！");
      } else {
        log(`⚠ [纯HTTP] Google One 共享开关未直接命中（${sh.reason || "将保持继续"}）。`);
      }
    } catch { /* non-fatal */ }
  }

  // 3) 若传入了子号列表，1 条 xN05r POST 一次性批量发出全部 1–5 份邀请！
  const existingSet = new Set((famBefore.memberEmails || []).map((e) => e.toLowerCase()));
  const skippedAlready = [];
  const toSend = [];
  for (const em of cleanInvitees) {
    if (existingSet.has(em)) skippedAlready.push(em);
    else toSend.push(em);
  }

  let invitedEmails = [];
  let failedItems = [];
  if (toSend.length > 0) {
    log(`⚡ [纯HTTP] 正在单次 POST 向 ${toSend.length} 个子号批量发送邀请…`);
    const entries = toSend.map((em) => [null, [em], null, 3, null, null, null, null, null, 1, em]);
    const invRes = await callAccountSettingsRpc(jar, wiz, "xN05r", [FAMILY_RPC_HEADER, entries], proxyUrl);
    if (!invRes.ok) {
      return {
        ok: false,
        status: "invite_needs_browser",
        fallbackToBrowser: true,
        createdFamily,
        sharingEnabled,
        reason: `纯 HTTP 邀请返回 code=${invRes.errorCode || invRes.status}，自动切浏览器重试`,
        mode: "http",
      };
    }
    const parsedInv = parseInviteMembersResponse(invRes.data, toSend);
    invitedEmails = parsedInv.invitedEmails;
    failedItems = parsedInv.failedItems;
    if (invitedEmails.length === 0 && failedItems.length > 0) {
      // 全部被 Google 拒绝：回落浏览器给出完整可读提示或重验
      return {
        ok: false,
        status: "invite_rejected",
        fallbackToBrowser: true,
        createdFamily,
        sharingEnabled,
        failedItems,
        reason: failedItems.map((f) => `${f.email}: ${f.reason}`).join("；"),
        mode: "http",
      };
    }
    log(`⚡ [纯HTTP] 母号已发出 ${invitedEmails.length} 份邀请！${failedItems.length ? `（另有 ${failedItems.length} 份被拒）` : ""}`);
  }

  // 4) 回读一次 family/details 刷新精准空位与 familyGroupId
  let remainingSlots = famBefore.remainingSlots;
  let familyGroupId = "";
  try {
    const afterPage = await jarRequest(jar, "https://myaccount.google.com/family/details?hl=en", { proxyUrl, timeoutMs: 14000 });
    const famAfter = parseFamilyDetailsHtml(afterPage.url, afterPage.text, email);
    if (Number.isInteger(famAfter.remainingSlots) && famAfter.remainingSlots >= 0) {
      remainingSlots = famAfter.remainingSlots;
    }
    const gidM = afterPage.text.match(/family\/member\/g\/(\d+)/i);
    if (gidM) familyGroupId = `fam-${gidM[1].slice(0, 12)}`;
  } catch { /* non-fatal */ }

  return {
    ok: true,
    status: cleanInvitees.length > 0 ? "invited" : "ready",
    fallbackToBrowser: false,
    mode: "http",
    createdFamily,
    familyGroupId,
    remainingSlots: Number.isInteger(remainingSlots) && remainingSlots >= 0 ? remainingSlots : null,
    sharingEnabled,
    invitedEmails,
    skippedAlready,
    failedItems,
    ms: Date.now() - started,
  };
}

/**
 * 纯 HTTP 子号直达接受家庭组邀请（ZcSlGc 拉 invitation_token → SZ903d 确认入组）。
 * 零开浏览器，全程约 1.5–2.5 秒，支持 5 个子号全并发入组！
 */
async function acceptFamilyInviteHttp({
  profileDir,
  proxyUrl = "",
  email = "",
  motherEmail = "",
  onLog = null,
}) {
  const started = Date.now();
  const log = (msg) => { if (typeof onLog === "function") onLog(msg); };
  const ck = await loadGoogleCookiesFromProfile(profileDir);
  if (!ck.usable) {
    return { ok: false, status: "need_login", fallbackToBrowser: true, reason: ck.reason, mode: "http" };
  }
  const jar = createCookieJar(ck.cookies);

  const page = await jarRequest(jar, "https://myaccount.google.com/family/details?hl=en", { proxyUrl, timeoutMs: 18000 });
  if (/accounts\.google\.com\/(?:v3\/)?signin|ServiceLogin/i.test(page.url)) {
    return { ok: false, status: "need_login", fallbackToBrowser: true, reason: "子号 Cookie 已过期", mode: "http" };
  }
  const wiz = extractFullWizTokens(page.text);
  if (!wiz.snlm) {
    return { ok: false, status: "parse_failed", fallbackToBrowser: true, reason: "未获取到子号 WIZ 令牌", mode: "http" };
  }

  const famNow = parseFamilyDetailsHtml(page.url, page.text, email);
  if (famNow.role === "member") {
    log(`⚡ [纯HTTP] ${email} 已在家庭组内，无需重复接受。`);
    return { ok: true, status: "joined", alreadyJoined: true, fallbackToBrowser: false, mode: "http", ms: Date.now() - started };
  }

  // 拉取待确认邀请列表（若母号刚发完有短暂传播延迟，最多短重试 1 次 800ms）
  let picked = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const pend = await callAccountSettingsRpc(jar, wiz, "ZcSlGc", [null, null, true], proxyUrl);
    if (pend.ok) {
      const parsed = extractPendingInvitationTokens(pend.data, motherEmail);
      if (parsed.preferred) {
        picked = parsed.preferred;
        break;
      }
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  if (!picked || !picked.token) {
    return { ok: false, status: "no_invite", fallbackToBrowser: true, reason: "未查到待确认邀请（切换浏览器复查）", mode: "http", ms: Date.now() - started };
  }

  // 确认加入家庭组（SZ903d：field 1 = header，field 5 = invitation_token）
  log(`⚡ [纯HTTP] ${email} 已获取邀请令牌，正在直调 SZ903d 确认入组…`);
  const hdr = [null, null, ["v2", 18, null, [picked.appId || "googleaccount"]]];
  const joinRes = await callAccountSettingsRpc(jar, wiz, "SZ903d", [hdr, null, null, null, picked.token], proxyUrl);
  if (!joinRes.ok) {
    return { ok: false, status: "join_rpc_failed", fallbackToBrowser: true, reason: `SZ903d 返回 code=${joinRes.errorCode || joinRes.status}`, mode: "http", ms: Date.now() - started };
  }

  // _.A_h 响应：field 3 (index 2) 存在说明入组受阻（如异国 / 12个月冷却 / 已在别家）
  const errEnum = Array.isArray(joinRes.data) && joinRes.data[2] != null ? Number(joinRes.data[2]) : 0;
  if (errEnum > 0) {
    const errTextMap = {
      1: "邀请无效或已过期",
      2: "不在同一个支付国家/地区（请先关闭子号异国支付资料）",
      3: "该账号已在另一个家庭组内",
      4: "12 个月内只能切换一次家庭组",
      5: "目标家庭组名额已满",
      6: "账号年龄或类型不符合加入条件",
    };
    const msg = errTextMap[errEnum] || `Google 拒绝加入家庭组（错误码 ${errEnum}）`;
    return {
      ok: false,
      status: "blocked",
      fallbackToBrowser: !errTextMap[errEnum],
      errorEnum: errEnum,
      reason: msg,
      mode: "http",
      ms: Date.now() - started,
    };
  }

  log(`⚡ [纯HTTP] ${email} 极速入组成功（${Date.now() - started}ms）！`);
  return {
    ok: true,
    status: "joined",
    fallbackToBrowser: false,
    mode: "http",
    ms: Date.now() - started,
  };
}

module.exports = {
  teardownDpapiWorker,
  loadGoogleCookiesFromProfile,
  createCookieJar,
  parseElectronProxyResolution,
  rawHttpRequest,
  jarRequest,
  parseFamilyDetailsHtml,
  extractOAuthCallbackFromBatchResponse,
  parseWrbEnvelope,
  extractPendingInvitationTokens,
  parseInviteMembersResponse,
  probeAccountProfileHttp,
  probeFlowAndColabHttp,
  probeMotherStatusHttp,
  extractOAuthTokenHttp,
  setupMotherAndInviteHttp,
  acceptFamilyInviteHttp,
};

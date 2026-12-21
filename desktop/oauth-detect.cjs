"use strict";

/**
 * ChromeDeck v0.14.0 — OAuth 客户端零门槛自动识别与配置口令编解码（desktop/oauth-detect.cjs）
 *
 * 设计原则：
 * 1. 开源仓库不硬编码任何 client_id / client_secret（完全通过 GitHub Secret Scanning）。
 * 2. 若用户本机已安装 Antigravity IDE（Windows / macOS / Linux），一键扫描本地安装包内的
 *    公有桌面端 OAuth 客户端（RFC 8252 Installed App），经 Google Token 端点标准校验
 *    （invalid_grant = 精准配对，invalid_client = 不匹配）后自动加密存入本机 DPAPI 凭据库。
 * 3. 支持「一行配置口令」（cdeck-oauth://v1.<base64url>）供团队/群友 1 秒复制粘贴共享。
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const rt = require("./rt.cjs");

const SHARE_TOKEN_PREFIX = "cdeck-oauth://v1.";
const CLIENT_ID_RE = /\d{9,15}-[a-z0-9]{16,40}\.apps\.googleusercontent\.com/g;
// Go .rodata 字符串无 \0 结尾，Google GOCSPX 密钥固定 7 + 28 = 35 字符
const CLIENT_SECRET_35_RE = /GOCSPX-[A-Za-z0-9_-]{28}/g;
const ANTIGRAVITY_PRIMARY_PREFIX = "1071006060591-";

/**
 * 将 clientId + clientSecret 编码为一行「配置口令」，方便团队/群友一键复制分享。
 */
function encodeOAuthShareToken({ clientId = "", clientSecret = "" } = {}) {
  const cid = String(clientId || "").trim();
  const csec = String(clientSecret || "").trim();
  if (!cid || !csec) {
    throw new Error("当前尚未配置完整的 OAuth Client ID 与 Secret，无法生成配置口令。");
  }
  const json = JSON.stringify({ v: 1, id: cid, s: csec });
  const b64 = Buffer.from(json, "utf8").toString("base64url");
  return SHARE_TOKEN_PREFIX + b64;
}

/**
 * 解码「配置口令」（cdeck-oauth://v1.<base64url>），兼容前后附带的说明文字或空白。
 */
function decodeOAuthShareToken(rawInput) {
  const text = String(rawInput || "").trim();
  const match = text.match(/cdeck-oauth:\/\/v1\.([A-Za-z0-9_-]{16,})/i);
  if (!match) return null;
  try {
    const json = Buffer.from(match[1], "base64url").toString("utf8");
    const parsed = JSON.parse(json);
    const clientId = String(parsed?.id || parsed?.client_id || parsed?.clientId || "").trim();
    const clientSecret = String(parsed?.s || parsed?.client_secret || parsed?.clientSecret || "").trim();
    if (!clientId) return null;
    return {
      clientId,
      clientSecret,
      sourceType: "share_token",
      hasClientSecret: Boolean(clientSecret),
    };
  } catch {
    return null;
  }
}

/**
 * 枚举本机可能存在的 Antigravity 安装目录与二进制路径（纯 existsSync，耗时 <5ms）。
 */
function listLocalAntigravityInstallations(customDir = "") {
  const roots = [];
  const seen = new Set();
  const addRoot = (dir, label) => {
    const clean = String(dir || "").trim();
    if (!clean) return;
    const norm = path.resolve(clean);
    const key = process.platform === "win32" ? norm.toLowerCase() : norm;
    if (seen.has(key)) return;
    seen.add(key);
    roots.push({ dir: norm, label });
  };

  if (customDir) addRoot(customDir, "自定义路径");

  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";

  if (process.platform === "win32") {
    addRoot(path.join(localAppData, "Programs", "antigravity"), "Antigravity（用户安装）");
    addRoot(path.join(localAppData, "Programs", "Antigravity"), "Antigravity（用户安装）");
    addRoot(path.join(programFiles, "Antigravity"), "Antigravity（系统安装）");
    addRoot(path.join(programFiles, "antigravity"), "Antigravity（系统安装）");
  } else if (process.platform === "darwin") {
    addRoot("/Applications/Antigravity.app/Contents", "Antigravity.app");
    addRoot(path.join(home, "Applications", "Antigravity.app", "Contents"), "Antigravity.app（用户）");
  } else {
    addRoot("/usr/share/antigravity", "Antigravity (Linux)");
    addRoot("/opt/antigravity", "Antigravity (/opt)");
    addRoot(path.join(home, ".local", "share", "antigravity"), "Antigravity (~/.local)");
  }

  const found = [];
  for (const r of roots) {
    // 支持用户直接选中 exe/binary 文件
    try {
      if (fs.existsSync(r.dir) && fs.statSync(r.dir).isFile()) {
        found.push({
          label: r.label,
          rootDir: path.dirname(r.dir),
          binaryPath: r.dir,
          asarPath: "",
        });
        continue;
      }
    } catch { /* ignore */ }

    const resDir = fs.existsSync(path.join(r.dir, "resources"))
      ? path.join(r.dir, "resources")
      : (fs.existsSync(path.join(r.dir, "Resources")) ? path.join(r.dir, "Resources") : r.dir);

    const binCandidates = [
      path.join(resDir, "bin", "language_server.exe"),
      path.join(resDir, "bin", "language_server"),
      path.join(resDir, "app", "extensions", "antigravity", "bin", "language_server_windows_x64.exe"),
      path.join(resDir, "app", "extensions", "antigravity", "bin", "language_server_macos_arm64"),
      path.join(resDir, "app", "extensions", "antigravity", "bin", "language_server_macos_x64"),
      path.join(resDir, "app", "extensions", "antigravity", "bin", "language_server_linux_x64"),
    ];
    const binaryPath = binCandidates.find((p) => {
      try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch { return false; }
    }) || "";

    const asarCandidates = [
      path.join(resDir, "app.asar"),
      path.join(resDir, "app", "out", "main.js"),
    ];
    const asarPath = asarCandidates.find((p) => {
      try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch { return false; }
    }) || "";

    if (binaryPath) {
      found.push({ label: r.label, rootDir: r.dir, binaryPath, asarPath });
    }
  }
  return found;
}

/**
 * 枚举可能已保存 OAuth 客户端凭据的本机配套配置文件（Antigravity Tools / CLIProxyAPI / Gemini CLI 等）。
 */
function listLocalConfigFiles() {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
  const candidates = [
    { label: "Antigravity Tools 配置", file: path.join(home, ".antigravity_tools", "config.json") },
    { label: "Antigravity Tools OAuth", file: path.join(home, ".antigravity_tools", "oauth.json") },
    { label: "CLIProxyAPI 配置", file: path.join(home, ".cli-proxy-api", "config.json") },
    { label: "Antigravity 全局设置", file: path.join(appData, "Antigravity", "User", "settings.json") },
  ];
  return candidates.filter((c) => {
    try { return fs.existsSync(c.file) && fs.statSync(c.file).size <= 2 * 1024 * 1024; } catch { return false; }
  });
}

/**
 * 快速探查本机是否具备「一键自动识别 OAuth 客户端」条件（纯文件系统检查，<5ms，零网络、零读大文件）。
 */
function probeLocalOAuthAvailability() {
  const installs = listLocalAntigravityInstallations();
  const configs = listLocalConfigFiles();
  return {
    available: installs.length > 0 || configs.length > 0,
    hasAntigravity: installs.length > 0,
    antigravityPath: installs[0]?.binaryPath || "",
    antigravityLabel: installs[0]?.label || "",
    configCount: configs.length,
  };
}

/**
 * 从二进制文件提取候选 client_id 与 35 字符 GOCSPX- 密钥。
 */
function scanBinaryForOAuthCandidates(binaryPath, asarPath = "") {
  const preferredIds = new Set();
  if (asarPath) {
    try {
      const st = fs.statSync(asarPath);
      if (st.size <= 64 * 1024 * 1024) {
        const asarStr = fs.readFileSync(asarPath, "latin1");
        for (const m of asarStr.match(CLIENT_ID_RE) || []) {
          preferredIds.add(m);
        }
      }
    } catch { /* ignore */ }
  }

  const st = fs.statSync(binaryPath);
  if (st.size > 450 * 1024 * 1024) {
    throw new Error(`目标文件过大（${Math.round(st.size / 1048576)} MB），已跳过扫描。`);
  }
  const raw = fs.readFileSync(binaryPath, "latin1");
  const allIds = [...new Set(raw.match(CLIENT_ID_RE) || [])];
  const allSecrets = [...new Set(raw.match(CLIENT_SECRET_35_RE) || [])];

  // 排序策略：优先 1071006060591-（Antigravity 主桌面端），其次 app.asar 中出现过的，再次其余候选
  allIds.sort((a, b) => {
    const score = (id) => {
      if (id.startsWith(ANTIGRAVITY_PRIMARY_PREFIX)) return 3;
      if (preferredIds.has(id)) return 2;
      return 1;
    };
    return score(b) - score(a);
  });

  return { clientIds: allIds, clientSecrets: allSecrets };
}

/**
 * 一键从本机已安装的 Antigravity（或配套配置）自动识别并在线校验 OAuth 客户端凭据。
 * 通过向 Google Token 端点发标准无害探针，唯一匹配返回 invalid_grant 的成对凭据。
 */
async function detectLocalOAuthClient({ fetchImpl = null, customDir = "" } = {}) {
  const started = Date.now();
  const installs = listLocalAntigravityInstallations(customDir);
  const errors = [];

  for (const inst of installs) {
    try {
      const { clientIds, clientSecrets } = scanBinaryForOAuthCandidates(inst.binaryPath, inst.asarPath);
      if (clientIds.length === 0 || clientSecrets.length === 0) {
        errors.push(`${inst.label} 未包含可用 OAuth 客户端特征`);
        continue;
      }

      // 优先验证主桌面端 clientId（通常 3 个 secret 内 1 秒内命中）
      const idsToCheck = clientIds.slice(0, 3);
      for (const cid of idsToCheck) {
        // 并行校验该 clientId 对应的候选 secret（最多 6 个），约 0.4s 完成
        const checks = await Promise.all(
          clientSecrets.slice(0, 6).map(async (csec) => {
            const res = await rt.testOAuthClientCredentials({ clientId: cid, clientSecret: csec }, fetchImpl);
            return { clientId: cid, clientSecret: csec, res };
          }),
        );
        const hit = checks.find((x) => x.res?.ok);
        if (hit) {
          return {
            ok: true,
            source: "antigravity_local",
            sourceLabel: inst.label,
            filePath: inst.binaryPath,
            clientId: hit.clientId,
            clientSecret: hit.clientSecret,
            elapsedMs: Date.now() - started,
            message: `✓ 已从本机 ${inst.label} 自动识别并通过 Google 连通核验（耗时 ${Date.now() - started}ms）。`,
          };
        }
        const netErr = checks.find((x) => x.res?.code === "network_error");
        if (netErr) {
          throw new Error(netErr.res.message || "无法连接 oauth2.googleapis.com，请先确认系统代理/网络可用。");
        }
      }
      errors.push(`${inst.label} 中的候选凭据未通过 Google 核验`);
    } catch (err) {
      errors.push(`${inst.label}：${err.message || err}`);
    }
  }

  // 兜底：检查本机配套工具配置文件
  for (const cfg of listLocalConfigFiles()) {
    try {
      const text = fs.readFileSync(cfg.file, "utf8");
      const parsed = rt.parseOAuthClientJson(text);
      if (parsed.clientId && parsed.clientSecret) {
        const res = await rt.testOAuthClientCredentials(parsed, fetchImpl);
        if (res.ok) {
          return {
            ok: true,
            source: "local_config",
            sourceLabel: cfg.label,
            filePath: cfg.file,
            clientId: parsed.clientId,
            clientSecret: parsed.clientSecret,
            elapsedMs: Date.now() - started,
            message: `✓ 已从 ${cfg.label} 自动识别并通过 Google 核验（耗时 ${Date.now() - started}ms）。`,
          };
        }
      }
    } catch { /* ignore */ }
  }

  if (installs.length === 0) {
    return {
      ok: false,
      code: "not_installed",
      elapsedMs: Date.now() - started,
      message: "本机未检测到已安装的 Antigravity IDE。若你装在自定义目录可手动选择目录，或直接粘贴群友分享的「配置口令 / JSON」。",
    };
  }
  return {
    ok: false,
    code: "no_verified_pair",
    elapsedMs: Date.now() - started,
    message: `自动识别未成功：${errors.join("；") || "请检查网络连接后重试"}。`,
  };
}

module.exports = {
  SHARE_TOKEN_PREFIX,
  encodeOAuthShareToken,
  decodeOAuthShareToken,
  listLocalAntigravityInstallations,
  probeLocalOAuthAvailability,
  scanBinaryForOAuthCandidates,
  detectLocalOAuthClient,
};

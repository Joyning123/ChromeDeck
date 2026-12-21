"use strict";

const { app, BrowserWindow, ipcMain, safeStorage, net, session, shell, Tray, Menu, nativeImage, Notification, screen, dialog } = require("electron");
const crypto = require("node:crypto");
const { existsSync, mkdirSync, readFileSync } = require("node:fs");
const nodeNet = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const autofillMod = require("./autofill.cjs");
const antigravitySwitchMod = require("./antigravity-switch.cjs");
const autoOAuthMod = require("./auto-oauth.cjs");
const backupCdeckMod = require("./backup-cdeck.cjs");
const batchImportMod = require("./batch-import.cjs");
const browser = require("./browser.cjs");
const creditsProbe = require("./credits-probe.cjs");
const defaultChromeMod = require("./default-chrome.cjs");
const familyCarpool = require("./family-carpool.cjs");
const fingerprintMod = require("./fingerprint.cjs");
const fivesimMod = require("./fivesim.cjs");
const floatingMod = require("./floating.cjs");
const httpProto = require("./http-proto.cjs");
const oauthDetect = require("./oauth-detect.cjs");
const oauthMod = require("./oauth.cjs");
const profileProbe = require("./profile-probe.cjs");
const proxyBridge = require("./proxy-bridge.cjs");
const proxyPoolMod = require("./proxy-pool.cjs");
const queueMod = require("./queue.cjs");
const rt = require("./rt.cjs");
const secretsMod = require("./secrets.cjs");
const settingsMod = require("./settings.cjs");
const storeMod = require("./store.cjs");
const trashMod = require("./trash.cjs");
const updaterMod = require("./updater.cjs");
const verifyMod = require("./verify.cjs");
const verifyFlowMod = require("../lib/verify-flow.js");
const waveAMod = require("./wave-a.cjs");
const windowTiler = require("./window-tiler.cjs");
const { buildZip } = require("./zip.cjs");
const APP_VERSION = String(require("../package.json").version || "0.11.0");

function resolveDataDirectory() {
  const override = process.env.CHROME_ACCOUNT_WORKSPACE_DATA_DIR;
  if (override && path.isAbsolute(override)) {
    return path.normalize(override);
  }
  const exeDir = path.dirname(process.execPath);
  const pointerFile = path.join(exeDir, "data-dir.txt");
  if (existsSync(pointerFile)) {
    try {
      const target = readFileSync(pointerFile, "utf8").replace(/^\uFEFF/, "").trim();
      if (target && path.isAbsolute(target)) return path.normalize(target);
    } catch { /* ignore */ }
  }
  // 打包便携版默认在程序同盘的 data 目录存放，避免占用 C 盘空间
  if (app.isPackaged) {
    return path.join(exeDir, "data");
  }
  const home = process.env.LOCALAPPDATA || app.getPath("appData");
  return path.join(home, "local.chrome.accountworkspace");
}

const directory = resolveDataDirectory();
const webData = path.join(directory, "ui");
mkdirSync(webData, { recursive: true });
app.setPath("userData", webData);

const documentPath = path.join(__dirname, "..", "src", "renderer", "index.html");
const documentUrl = pathToFileURL(documentPath).href;
const icon = path.join(__dirname, "..", "src", "renderer", "assets", "logo.png");

const cipher = {
  get available() {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  },
  encrypt(text) {
    return safeStorage.encryptString(text).toString("base64");
  },
  decrypt(value) {
    return safeStorage.decryptString(Buffer.from(value, "base64"));
  },
};

let store = null;
let vault = null;
let secretsVault = null;
let settingsStore = null;
let proxyPool = null;
let fivesimStore = null;
let fivesimClient = null;
let floating = null;
let autofill = null;
let autoOAuth = null;
let verifyController = null;
let verifyQueue = null;
let trashStore = null;
let oauthClientStore = null;
let defaultChromeMgr = null;
const defaultBrowserManagers = new Map();
let carpoolJobState = { running: false, cancelled: false, action: "" };
let creditsJobState = { running: false, cancelled: false };
let antigravitySwitcher = null;
let tray = null;
let isQuitting = false;
let trayTipShown = false;
const queueBrowserSessions = new Map();
const proxyManager = proxyBridge.createProxyBridgeManager();
const proxySessions = new Map();
let batchCancelRequested = false;
let batchActive = false;
let activeOAuth = null;
let activeOAuthAccountId = "";
let autoQuotaTimer = null;
let autoQuotaState = {
  enabled: true,
  intervalMin: 8,
  running: false,
  nextRunAt: "",
  lastRunAt: "",
  lastOkCount: 0,
  lastFailCount: 0,
  lastSkippedCount: 0,
  currentDone: 0,
  currentTotal: 0,
};

function getStore() {
  if (!store) throw new Error("账号数据库尚未就绪，请稍后重试。");
  return store;
}
function getVault() {
  if (!vault) throw new Error("RT 凭据库尚未就绪，请稍后重试。");
  return vault;
}
function getSecretsVault() {
  if (!secretsVault) throw new Error("安全凭据库尚未就绪，请稍后重试。");
  return secretsVault;
}
function getSettingsStore() {
  if (!settingsStore) throw new Error("全局设置尚未就绪，请稍后重试。");
  return settingsStore;
}
function getProxyPool() {
  if (!proxyPool) throw new Error("代理池尚未就绪，请稍后重试。");
  return proxyPool;
}
function getFiveSimStore() {
  if (!fivesimStore) throw new Error("5sim 配置库尚未就绪，请稍后重试。");
  return fivesimStore;
}
function getFiveSimClient() {
  if (!fivesimClient) throw new Error("5sim 客户端尚未就绪，请稍后重试。");
  return fivesimClient;
}
function getVerifyQueue() {
  if (!verifyQueue) throw new Error("验证队列调度器尚未就绪，请稍后重试。");
  return verifyQueue;
}
function getTrashStore() {
  if (!trashStore) throw new Error("回收站备份尚未就绪，请稍后重试。");
  return trashStore;
}
function getDefaultChrome(browserKind = "") {
  const kind = ["chrome", "edge", "brave"].includes(String(browserKind || "").trim().toLowerCase())
    ? String(browserKind).trim().toLowerCase()
    : (getSettingsStore().get().defaultBrowserTarget || "chrome");
  if (!defaultBrowserManagers.has(kind)) {
    const mgr = defaultChromeMod.createDefaultChromeManager({
      dataDirectory: getStore().directory,
      browserKind: kind,
    });
    defaultBrowserManagers.set(kind, mgr);
    if (kind === "chrome") defaultChromeMgr = mgr;
  }
  return defaultBrowserManagers.get(kind);
}
function getAntigravitySwitcher() {
  if (!antigravitySwitcher) {
    antigravitySwitcher = antigravitySwitchMod.createAntigravitySwitcher({
      dataDirectory: getStore().directory,
      getCustomExePath: () => getSettingsStore().get().antigravityExePath || "",
      getDefaultChromeManager: () => getDefaultChrome(),
    });
  }
  return antigravitySwitcher;
}

function resolveEffectiveProxy(account) {
  if (!account || account.networkMode !== "proxy") {
    return { proxyUrl: "", proxyName: "", maskedUrl: "" };
  }
  if (account.proxyId) {
    try {
      const entry = getProxyPool().getSecret(account.proxyId);
      if (entry?.proxyUrl) {
        return { proxyUrl: entry.proxyUrl, proxyName: entry.name || "", maskedUrl: entry.maskedUrl || "" };
      }
    } catch { /* fallback */ }
  }
  try {
    const sec = getSecretsVault().get(account.id);
    if (sec?.proxyUrl) {
      return { proxyUrl: sec.proxyUrl, proxyName: "", maskedUrl: secretsMod.maskProxyUrl(sec.proxyUrl) };
    }
  } catch { /* ignore */ }
  return { proxyUrl: "", proxyName: "", maskedUrl: "" };
}

function resolveEffectiveLaunchUrl(account) {
  const own = String(account?.launchUrl || "").trim();
  if (own) return own;
  return String(getSettingsStore().get().defaultLaunchUrl || "").trim();
}

// ---------------------------------------------------------------- 网络传输（修复国内代理 25s 卡死问题 + 单号独立代理）

async function fetchViaBridge(bridgeLocalUrl, url, options) {
  let sess = proxySessions.get(bridgeLocalUrl);
  if (!sess) {
    const hash = crypto.createHash("sha1").update(bridgeLocalUrl).digest("hex").slice(0, 12);
    sess = session.fromPartition("caw-proxy-" + hash, { cache: false });
    await sess.setProxy({ proxyRules: bridgeLocalUrl, proxyBypassRules: "<-loopback>" });
    proxySessions.set(bridgeLocalUrl, sess);
  }
  return sess.fetch(url, options);
}

/**
 * 按账号的网络模式构造对应的 fetch 实现：
 * - proxy：走该账号独立代理（经本地 proxy-bridge + 独立 Electron session，支持 HTTP/SOCKS5 账密认证）
 * - direct：走 Node 原生 fetch（强制直连，绕过系统代理）
 * - system / unknown：优先走 Electron net.fetch（自动遵守 Windows 系统代理 / PAC / TUN，不再白等 25s 直连超时！）
 */
async function createTransport(networkMode, proxyUrl) {
  const mode = networkMode || "system";
  if (mode === "proxy" && proxyUrl) {
    const bridge = await proxyManager.ensureBridge(proxyUrl);
    return (url, options) => fetchViaBridge(bridge.localUrl, url, options);
  }
  if (mode === "direct") {
    return (url, options) => fetch(url, options);
  }
  return async (url, options) => {
    try {
      return await net.fetch(url, options);
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      return fetch(url, options);
    }
  };
}

async function transportForAccount(accountId) {
  const acc = getStore().get(accountId);
  const { proxyUrl } = resolveEffectiveProxy(acc);
  return createTransport(acc.networkMode, proxyUrl);
}

let systemProxyCache = { url: "", at: 0 };

async function resolveSystemProxyCached() {
  const now = Date.now();
  if (now - systemProxyCache.at < 15000) return systemProxyCache.url;
  let resolved = "";
  try {
    const raw = await session.defaultSession.resolveProxy("https://www.google.com");
    resolved = httpProto.parseElectronProxyResolution(raw);
  } catch {
    resolved = "";
  }
  systemProxyCache = { url: resolved, at: now };
  return resolved;
}

/**
 * 为纯 HTTP 协议引擎解析目标账号对应的裸代理 URL：
 * - direct：返回 ""（强制直连）
 * - proxy：返回该账号独立 HTTP/SOCKS5 代理（含账密，走 proxyBridge.openTunnel）
 * - system：查询 Electron 系统代理（自动识别 Clash / v2rayN / PAC）
 */
async function resolveHttpProxyUrlForAccount(account) {
  const mode = account?.networkMode || "system";
  if (mode === "direct") return "";
  if (mode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (proxyUrl) return proxyUrl;
  }
  return resolveSystemProxyCached();
}

function exitIpBucketKey(account) {
  if (!account) return "__system__";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (proxyUrl) {
      try {
        const u = new URL(proxyUrl);
        return `proxy:${u.hostname}:${u.port || ""}`;
      } catch {
        return `proxy:${proxyUrl}`;
      }
    }
  }
  return account.networkMode === "direct" ? "__direct__" : "__system__";
}

function createPerKeyPacer(minGapMs) {
  const gap = Math.max(0, Number(minGapMs) || 0);
  const nextReadyByKey = new Map();
  return async (key) => {
    if (gap <= 0) return;
    const now = Date.now();
    const prevReady = nextReadyByKey.get(key) || 0;
    const scheduled = Math.max(now, prevReady);
    nextReadyByKey.set(key, scheduled + gap);
    const wait = scheduled - now;
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
  };
}

function createSemaphore(limit) {
  const max = Math.max(1, Number(limit) || 1);
  let active = 0;
  const waiters = [];
  return async (fn) => {
    if (active >= max) {
      await new Promise((resolve) => waiters.push(resolve));
    }
    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
      const next = waiters.shift();
      if (next) next();
    }
  };
}

const probeBrowserSemaphore = createSemaphore(2);

// ---------------------------------------------------------------- 账号与浏览器操作

const ENV_CACHE_TTL_MS = 60000;
const envProbeCache = {
  defaultChrome: { value: null, at: 0, refreshing: false },
  antigravityEnv: { value: null, at: 0, refreshing: false },
  shardxRuntime: { value: null, at: 0, key: "" },
};

function invalidateEnvCache(which = "all") {
  if (which === "all" || which === "defaultChrome") envProbeCache.defaultChrome.at = 0;
  if (which === "all" || which === "antigravityEnv") envProbeCache.antigravityEnv.at = 0;
  if (which === "all" || which === "shardxRuntime") envProbeCache.shardxRuntime.at = 0;
}

function getCachedDefaultChromeStatus(force = false) {
  const now = Date.now();
  const slot = envProbeCache.defaultChrome;
  if (!force && slot.value && (now - slot.at) < ENV_CACHE_TTL_MS) {
    return slot.value;
  }
  if (!force && slot.value && !slot.refreshing) {
    // Stale-while-revalidate：立即返回旧值，异步微任务刷新，绝不阻塞主进程
    slot.refreshing = true;
    setTimeout(() => {
      try {
        slot.value = getDefaultChrome().getStatus();
        slot.at = Date.now();
      } catch { /* ignore */ } finally {
        slot.refreshing = false;
      }
    }, 50);
    return slot.value;
  }
  slot.value = getDefaultChrome().getStatus();
  slot.at = now;
  return slot.value;
}

function getCachedAntigravityEnv(force = false) {
  const now = Date.now();
  const slot = envProbeCache.antigravityEnv;
  if (!force && slot.value && (now - slot.at) < ENV_CACHE_TTL_MS) {
    return slot.value;
  }
  if (!force && slot.value && !slot.refreshing) {
    slot.refreshing = true;
    setTimeout(() => {
      try {
        slot.value = getAntigravitySwitcher().detectEnvironment();
        slot.at = Date.now();
      } catch { /* ignore */ } finally {
        slot.refreshing = false;
      }
    }, 80);
    return slot.value;
  }
  slot.value = getAntigravitySwitcher().detectEnvironment();
  slot.at = now;
  return slot.value;
}

function getShardXRuntime(force = false) {
  const cfg = getSettingsStore().get();
  const dir = getStore().directory;
  const key = `${dir}|${cfg.shardxPath || ""}`;
  const now = Date.now();
  const slot = envProbeCache.shardxRuntime;
  if (!force && slot.value && slot.key === key && (now - slot.at) < ENV_CACHE_TTL_MS) {
    return slot.value;
  }
  slot.value = fingerprintMod.resolveShardXRuntime({
    dataDirectory: dir,
    customPath: cfg.shardxPath || "",
  });
  slot.key = key;
  slot.at = now;
  return slot.value;
}

function accountProfileDir(account) {
  return getStore().profileDirectory(account.id, account?.browserEngine || "chrome");
}

function allProfileDirsFor(accountId) {
  const s = getStore();
  return ["chrome", "shardx", "edge", "brave"].map((eng) => s.profileDirectory(accountId, eng));
}

function getBrowserEnvOptions(account) {
  const cfg = getSettingsStore().get();
  const runtime = getShardXRuntime();
  return {
    chromePath: cfg.chromePath || "",
    edgePath: cfg.edgePath || "",
    bravePath: cfg.bravePath || "",
    preventWebRtcLeak: cfg.preventWebRtcLeak !== false,
    varyWindowSize: cfg.varyWindowSize !== false,
    matchRegionLang: Boolean(cfg.matchRegionLang),
    enableFingerprintSeed: Boolean(cfg.enableFingerprintSeed),
    browserEngine: account?.browserEngine || "chrome",
    shardxBinaryPath: runtime.binaryPath || "",
    shardxFingerprintsDir: runtime.fingerprintsDir || "",
  };
}

function collectCustomGroups(accounts = null) {
  const cfg = getSettingsStore().get();
  const list = Array.isArray(accounts) ? accounts : getStore().list();
  const seen = new Set();
  const out = [];
  for (const name of cfg.customGroups || []) {
    const clean = String(name || "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  for (const acc of list) {
    const clean = String(acc?.accountGroup || "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function registerCustomGroupName(name) {
  const clean = String(name || "").trim();
  if (!clean) return;
  const st = getSettingsStore();
  const cur = st.get().customGroups || [];
  if (!cur.includes(clean)) {
    st.save({ customGroups: [...cur, clean] });
  }
}

function hasAccountBrowserProfile(account) {
  try {
    const dir = accountProfileDir(account);
    if (!dir || !existsSync(dir)) return false;
    return (
      existsSync(path.join(dir, "Default", "Network", "Cookies")) ||
      existsSync(path.join(dir, "Default", "Cookies"))
    );
  } catch {
    return false;
  }
}

let backfilledVerifyStoreDir = "";

async function handleWorkspaceData(args) {
  const s = getStore();
  if (backfilledVerifyStoreDir !== s.directory) {
    backfilledVerifyStoreDir = s.directory;
    try { s.backfillVerificationFromQuotas(); } catch { /* non-fatal */ }
  }
  const cfg = getSettingsStore().get();
  // 批量预扫描存在目录，避免 1000+ 账号重复无效 stat
  const rawAccounts = s.list();
  const accounts = rawAccounts.map((acc) => ({
    ...acc,
    verifyRound: storeMod.resolveVerifyRound(acc),
    hasBrowserProfile: hasAccountBrowserProfile(acc),
  }));
  return {
    appVersion: APP_VERSION,
    dpapiAvailable: cipher.available,
    accounts,
    customGroups: collectCustomGroups(accounts),
    usage: s.usageOverview(args?.day || null),
    chromeAvailable: browser.isAvailable(cfg.chromePath),
    dataDirectory: s.directory,
    settings: cfg,
    proxyPool: getProxyPool().list().items,
    proxyUsedHosts: getProxyPool().getAgyUsedHostMap(),
    fivesim: getFiveSimStore().getPublic(),
    oauthClient: rt.getDefaultClientSummary(),
    oauthLocalAvailability: oauthDetect.probeLocalOAuthAvailability(),
    extensions: verifyMod.listInstalledExtensions(s.directory, cfg.customQrExtensionDir || ""),
    defaultChrome: getCachedDefaultChromeStatus(false),
    installedBrowsers: browser.detectInstalledBrowsers({
      chromePath: cfg.chromePath || "",
      edgePath: cfg.edgePath || "",
      bravePath: cfg.bravePath || "",
      shardxPath: getShardXRuntime(false).binaryPath || "",
    }),
    antigravityEnv: getCachedAntigravityEnv(false),
    shardxRuntime: getShardXRuntime(false),
    fpTimezoneOptions: fingerprintMod.TIMEZONE_OPTIONS,
    fpLangOptions: fingerprintMod.LANG_OPTIONS,
  };
}

async function handleSaveAccount(args) {
  const s = getStore();
  const existing = args?.id ? s.get(String(args.id)) : null;
  const draft = { ...(args?.draft || {}) };
  if (existing) {
    if (draft.termsEffectiveDate === undefined) draft.termsEffectiveDate = existing.termsEffectiveDate || "";
    if (draft.ageStatus === undefined) draft.ageStatus = existing.ageStatus || "unknown";
    if (draft.paymentProfileStatus === undefined) draft.paymentProfileStatus = existing.paymentProfileStatus || "unknown";
    if (draft.paymentCountry === undefined) draft.paymentCountry = existing.paymentCountry || "";
    if (draft.accountGroup === undefined) draft.accountGroup = existing.accountGroup || "";
    if (draft.createdAt === undefined) draft.createdAt = existing.createdAt || "";
    if (draft.browserEngine === undefined) draft.browserEngine = existing.browserEngine || "chrome";
    if (draft.fpTemplate === undefined) draft.fpTemplate = existing.fpTemplate || "";
    if (draft.fpSeed === undefined) draft.fpSeed = existing.fpSeed || 0;
    if (draft.fpCpu === undefined) draft.fpCpu = existing.fpCpu || 0;
    if (draft.fpMemory === undefined) draft.fpMemory = existing.fpMemory || 0;
    if (draft.fpTimezone === undefined) draft.fpTimezone = existing.fpTimezone || "";
    if (draft.fpLang === undefined) draft.fpLang = existing.fpLang || "";
    if (draft.familyGroupId === undefined) draft.familyGroupId = existing.familyGroupId || "";
    if (draft.familyGroupName === undefined) draft.familyGroupName = existing.familyGroupName || "";
    if (draft.familyRole === undefined) draft.familyRole = existing.familyRole || "";
    if (draft.familySlot === undefined) draft.familySlot = existing.familySlot || 0;
    if (draft.familyRemainingSlots === undefined) draft.familyRemainingSlots = existing.familyRemainingSlots ?? null;
    if (draft.familySharingEnabled === undefined) draft.familySharingEnabled = existing.familySharingEnabled || "unknown";
    if (draft.familyPendingInvites === undefined) draft.familyPendingInvites = existing.familyPendingInvites || [];
    if (draft.familyCheckedAt === undefined) draft.familyCheckedAt = existing.familyCheckedAt || "";
    if (draft.flowCredits === undefined) draft.flowCredits = existing.flowCredits ?? null;
    if (draft.flowTotalCredits === undefined) draft.flowTotalCredits = existing.flowTotalCredits ?? null;
    if (draft.flowResetAt === undefined) draft.flowResetAt = existing.flowResetAt || "";
    if (draft.flowTier === undefined) draft.flowTier = existing.flowTier || "";
    if (draft.flowCheckedAt === undefined) draft.flowCheckedAt = existing.flowCheckedAt || "";
    if (draft.colabCcu === undefined) draft.colabCcu = existing.colabCcu ?? null;
    if (draft.colabTier === undefined) draft.colabTier = existing.colabTier || "";
    if (draft.colabEligibleGpus === undefined) draft.colabEligibleGpus = existing.colabEligibleGpus || [];
    if (draft.colabCheckedAt === undefined) draft.colabCheckedAt = existing.colabCheckedAt || "";
    if (draft.consoleVerified === undefined) draft.consoleVerified = existing.consoleVerified || "unknown";
    if (draft.consoleVerifiedAt === undefined) draft.consoleVerifiedAt = existing.consoleVerifiedAt || "";
    if (draft.verifyPassCount === undefined) draft.verifyPassCount = Number(existing.verifyPassCount) || 0;
  } else if (!draft.browserEngine) {
    draft.browserEngine = getSettingsStore().get().defaultNewAccountEngine || "chrome";
  }
  const secretsInput = args?.secrets || null;

  // 若用户在详情页填了 2FA 密钥且两步验证状态仍是未核对，自动帮标为已开启
  if (secretsInput && String(secretsInput.totpSecret || "").trim()) {
    // 先校验密钥合法性，避免元数据保存成功但密钥校验失败
    secretsMod.parseTotpInput(secretsInput.totpSecret);
    if (!draft.twoFactor || draft.twoFactor === "unknown") {
      draft.twoFactor = "enabled";
    }
  }
  if (draft.networkMode === "proxy" && draft.proxyId) {
    const entry = getProxyPool().getSecret(draft.proxyId);
    if (!entry) throw new Error("所选代理池节点不存在，请重新选择。");
    draft.proxyLabel = entry.name && entry.name !== entry.maskedUrl
      ? `${entry.name} (${entry.maskedUrl})`
      : entry.maskedUrl;
    if (!draft.exitRegion && entry.exitRegion) draft.exitRegion = entry.exitRegion;
  } else {
    draft.proxyId = "";
    if (secretsInput && String(secretsInput.proxyUrl || "").trim()) {
      const normalizedProxy = secretsMod.normalizeProxyUrl(secretsInput.proxyUrl);
      draft.proxyLabel = secretsMod.maskProxyUrl(normalizedProxy);
    } else if (secretsInput && Object.prototype.hasOwnProperty.call(secretsInput, "proxyUrl")) {
      draft.proxyLabel = "";
    }
  }

  const allowEmailChange = Boolean(args?.allowEmailChange);
  const emailChanged = Boolean(existing && storeMod.normalizeEmail(draft.email) !== existing.email);
  const saved = s.save(draft, args?.id || null, { allowEmailChange });
  if (saved.accountGroup) registerCustomGroupName(saved.accountGroup);
  if (secretsInput) {
    getSecretsVault().put(saved.id, secretsInput);
  }

  let rtEmailMismatch = "";
  if (emailChanged) {
    const vh = getVault();
    const prevRt = vh.get(saved.id);
    if (prevRt) {
      vh.put(saved.id, { ...prevRt, email: saved.email });
      if (prevRt.accountEmail && storeMod.canonicalEmailKey(prevRt.accountEmail) !== storeMod.canonicalEmailKey(saved.email)) {
        rtEmailMismatch = prevRt.accountEmail;
      }
    }
    try {
      const pDir = accountProfileDir(saved);
      if (existsSync(pDir)) {
        const cfg = getSettingsStore().get();
        browser.brandProfile(pDir, saved, { preventWebRtcLeak: cfg.preventWebRtcLeak !== false });
      }
    } catch { /* ignore */ }
  }

  // 支持新建/编辑账号时一并填入可选 refresh_token（可选联网核验归属防串号）
  const inlineRt = String(args?.refreshToken || "").trim();
  let rtSavedResult = null;
  if (inlineRt) {
    const res = await rtSave({
      accountId: saved.id,
      email: saved.email,
      refreshToken: inlineRt,
      clientLabel: "antigravity",
      verifyIdentity: args?.verifyRt !== false,
      forceSave: Boolean(args?.forceSaveRt),
    });
    if (res?.mismatch) {
      return { ...saved, rtMismatch: res, rtEmailMismatch };
    }
    rtSavedResult = res;
  }

  floating?.pushState();
  return { ...saved, rtEmailMismatch, rtSaved: Boolean(rtSavedResult) };
}

async function handleRenameAccountEmail(args) {
  const accountId = String(args?.accountId || "").trim();
  const newEmail = String(args?.newEmail || "").trim();
  if (!accountId || !newEmail) throw new Error("缺少账号标识或新邮箱。");
  const s = getStore();
  const renamed = s.renameEmail(accountId, newEmail);
  const saved = renamed.account;
  let rtEmailMismatch = "";
  const vh = getVault();
  const prevRt = vh.get(saved.id);
  if (prevRt) {
    if (args?.clearMismatchedRt && prevRt.accountEmail && storeMod.canonicalEmailKey(prevRt.accountEmail) !== storeMod.canonicalEmailKey(saved.email)) {
      vh.remove(saved.id);
    } else {
      vh.put(saved.id, { ...prevRt, email: saved.email });
      if (prevRt.accountEmail && storeMod.canonicalEmailKey(prevRt.accountEmail) !== storeMod.canonicalEmailKey(saved.email)) {
        rtEmailMismatch = prevRt.accountEmail;
      }
    }
  }
  try {
    const pDir = accountProfileDir(saved);
    if (existsSync(pDir)) {
      const cfg = getSettingsStore().get();
      browser.brandProfile(pDir, saved, { preventWebRtcLeak: cfg.preventWebRtcLeak !== false });
    }
  } catch { /* ignore */ }
  floating?.pushState();
  return { ...renamed, rtEmailMismatch };
}

async function handleImportBatchCards(args) {
  const s = getStore();
  const secVault = getSecretsVault();
  const vaultHandle = getVault();
  const rawRows = batchImportMod.parseBatchCards(args?.text || "");
  const dedup = waveAMod.analyzeBatchCardsDedup(rawRows, s.list());
  const duplicatePolicy = ["skip", "merge", "overwrite"].includes(args?.duplicatePolicy)
    ? args.duplicatePolicy
    : "overwrite";

  const rawTags = args?.defaultTags;
  const defaultTags = Array.isArray(rawTags)
    ? rawTags.map((t) => String(t || "").trim()).filter(Boolean)
    : String(rawTags || "").split(/[,，、;；|]/).map((t) => t.trim()).filter(Boolean);
  const defaultRegion = String(args?.region || "").trim();
  const defaultAccountGroup = String(args?.accountGroup || "").trim();
  if (defaultAccountGroup) registerCustomGroupName(defaultAccountGroup);
  const defaultNetworkMode = ["system", "direct", "proxy"].includes(args?.networkMode)
    ? args.networkMode
    : "";
  const defaultBrowserEngine = ["chrome", "shardx", "edge", "brave"].includes(args?.browserEngine)
    ? args.browserEngine
    : (getSettingsStore().get().defaultNewAccountEngine || "chrome");
  const defaultProxyUrl = defaultNetworkMode === "proxy" && String(args?.proxyUrl || "").trim()
    ? secretsMod.normalizeProxyUrl(args.proxyUrl)
    : "";
  const defaultProxyLabel = defaultProxyUrl ? secretsMod.maskProxyUrl(defaultProxyUrl) : "";

  const existingByEmail = new Map();
  const existingByCanonical = new Map();
  for (const acc of s.list()) {
    existingByEmail.set(acc.email.toLowerCase(), acc);
    existingByCanonical.set(storeMod.canonicalEmailKey(acc.email), acc);
  }

  let created = 0;
  let updated = 0;
  let skippedDuplicates = 0;
  const rtToWrite = [];
  const importedAccounts = [];
  const createdIds = [];
  const updatedIds = [];
  const skippedExistingIds = [];

  for (const row of dedup.uniqueRows) {
    const existing = existingByEmail.get(row.email.toLowerCase()) || existingByCanonical.get(storeMod.canonicalEmailKey(row.email)) || null;
    if (existing && duplicatePolicy === "skip") {
      skippedDuplicates += 1;
      skippedExistingIds.push(existing.id);
      continue;
    }

    const isMerge = Boolean(existing && duplicatePolicy === "merge");
    const mergedTags = [...new Set([...(existing?.tags || []), ...defaultTags])];
    const draft = existing
      ? {
          email: existing.email,
          name: existing.name,
          tags: mergedTags,
          notes: existing.notes,
          authorization: existing.authorization,
          recoveryEmail: isMerge
            ? (existing.recoveryEmail || row.recoveryEmail)
            : (row.recoveryEmail || existing.recoveryEmail),
          twoFactor: row.totpSecret ? "enabled" : existing.twoFactor,
          subscription: existing.subscription,
          subscriptionExpires: existing.subscriptionExpires,
          checkedOn: existing.checkedOn,
          region: isMerge
            ? (existing.region || defaultRegion)
            : (defaultRegion || existing.region),
          termsEffectiveDate: existing.termsEffectiveDate || "",
          ageStatus: existing.ageStatus || "unknown",
          paymentProfileStatus: existing.paymentProfileStatus || "unknown",
          accountGroup: isMerge
            ? (existing.accountGroup || defaultAccountGroup || "")
            : (defaultAccountGroup || existing.accountGroup || ""),
          networkMode: isMerge
            ? (existing.networkMode || defaultNetworkMode || "system")
            : (defaultNetworkMode || existing.networkMode),
          exitRegion: existing.exitRegion,
          proxyLabel: isMerge
            ? (existing.proxyLabel || defaultProxyLabel)
            : (defaultProxyLabel || existing.proxyLabel),
          proxyId: existing.proxyId || "",
          launchUrl: existing.launchUrl,
          profileColor: existing.profileColor,
          antigravityState: existing.antigravityState,
          antigravityCheckedOn: existing.antigravityCheckedOn,
          consoleVerified: existing.consoleVerified || "unknown",
          consoleVerifiedAt: existing.consoleVerifiedAt || "",
          verifyPassCount: Number(existing.verifyPassCount) || 0,
          createdAt: existing.createdAt || "",
          browserEngine: existing.browserEngine || "chrome",
          fpTemplate: existing.fpTemplate || "",
          fpSeed: existing.fpSeed || 0,
          fpCpu: existing.fpCpu || 0,
          fpMemory: existing.fpMemory || 0,
          fpTimezone: existing.fpTimezone || "",
          fpLang: existing.fpLang || "",
          familyGroupId: existing.familyGroupId || "",
          familyGroupName: existing.familyGroupName || "",
          familyRole: existing.familyRole || "",
          familySlot: existing.familySlot || 0,
        }
      : {
          email: row.email,
          name: "",
          tags: mergedTags,
          notes: "",
          authorization: "unknown",
          recoveryEmail: row.recoveryEmail,
          twoFactor: row.totpSecret ? "enabled" : "unknown",
          subscription: "",
          subscriptionExpires: "",
          checkedOn: "",
          region: defaultRegion,
          termsEffectiveDate: "",
          ageStatus: "unknown",
          paymentProfileStatus: "unknown",
          accountGroup: defaultAccountGroup,
          networkMode: defaultNetworkMode || "system",
          exitRegion: "",
          proxyLabel: defaultProxyLabel,
          proxyId: "",
          launchUrl: "",
          profileColor: "",
          antigravityState: "unknown",
          antigravityCheckedOn: "",
          createdAt: new Date().toISOString(),
          browserEngine: defaultBrowserEngine,
          fpTemplate: "",
          fpSeed: 0,
          fpCpu: 0,
          fpMemory: 0,
          fpTimezone: "",
          fpLang: "",
        };

    const saved = s.save(draft, existing?.id || null);
    if (existing) {
      updated += 1;
      updatedIds.push(saved.id);
    } else {
      created += 1;
      createdIds.push(saved.id);
    }
    existingByEmail.set(saved.email.toLowerCase(), saved);
    existingByCanonical.set(storeMod.canonicalEmailKey(saved.email), saved);
    importedAccounts.push({ id: saved.id, email: saved.email, isNew: !existing });

    // 合并写入 DPAPI 加密安全凭据（merge 模式下仅补填缺失凭据，不覆盖已有密码/2FA）
    let prevSec = null;
    try { prevSec = secVault.get(saved.id); } catch { prevSec = null; }
    const useNewTotp = isMerge ? (!prevSec?.totpSecret && Boolean(row.totpSecret)) : Boolean(row.totpSecret);
    const nextSec = {
      password: isMerge ? (prevSec?.password || row.password || "") : (row.password || prevSec?.password || ""),
      totpSecret: useNewTotp ? row.totpSecret : (prevSec?.totpSecret || ""),
      totpDigits: useNewTotp ? row.totpDigits : (prevSec?.totpDigits || 6),
      totpPeriod: useNewTotp ? row.totpPeriod : (prevSec?.totpPeriod || 30),
      totpAlgorithm: useNewTotp ? row.totpAlgorithm : (prevSec?.totpAlgorithm || "SHA1"),
      recoveryCodes: prevSec?.recoveryCodes || "",
      proxyUrl: isMerge ? (prevSec?.proxyUrl || defaultProxyUrl || "") : (defaultProxyUrl || prevSec?.proxyUrl || ""),
    };
    if (nextSec.password || nextSec.totpSecret || nextSec.recoveryCodes || nextSec.proxyUrl) {
      secVault.put(saved.id, nextSec);
    }

    // 若文本行携带 refresh_token，先收集待处理队列（merge 模式下仅当库内尚无 RT 时补填）
    const existingRt = isMerge ? vaultHandle.get(saved.id) : null;
    if (row.refreshToken && !(isMerge && existingRt?.refreshToken)) {
      rtToWrite.push({
        account: saved,
        refreshToken: row.refreshToken,
      });
    }
  }

  const verifyRt = Boolean(args?.verifyRt);
  const rtMismatched = [];
  const rtInvalid = [];
  let rtSavedCount = 0;

  if (rtToWrite.length > 0) {
    const known = rt.clientByLabel("antigravity");
    const readyRecords = [];
    const { byCanonicalEmail } = accountMaps();

    if (verifyRt) {
      let cursor = 0;
      const workerCount = Math.min(4, rtToWrite.length);
      const worker = async () => {
        while (true) {
          const idx = cursor++;
          if (idx >= rtToWrite.length) break;
          const item = rtToWrite[idx];
          const acc = item.account;
          const prevRt = vaultHandle.get(acc.id);
          const candidate = {
            email: acc.email,
            refreshToken: item.refreshToken,
            clientLabel: "antigravity",
            clientId: known?.clientId || "",
            clientSecret: known?.clientSecret || "",
          };
          const record = buildRecord(candidate, acc, prevRt);
          try {
            const doFetch = await transportForAccount(acc.id);
            const verified = await rt.verifyRefreshTokenIdentity(record, doFetch);
            if (storeMod.canonicalEmailKey(verified.email) !== storeMod.canonicalEmailKey(acc.email)) {
              const realAcc = byCanonicalEmail.get(storeMod.canonicalEmailKey(verified.email)) || null;
              rtMismatched.push({
                accountId: acc.id,
                declaredEmail: acc.email,
                realEmail: verified.email,
                matchedRealAccountId: realAcc?.id || "",
                refreshToken: item.refreshToken,
                maskedToken: rt.maskToken(item.refreshToken),
              });
              continue;
            }
            const nowIso = new Date().toISOString();
            readyRecords.push({
              accountId: acc.id,
              record: {
                ...record,
                accountEmail: verified.email,
                accessToken: verified.accessToken,
                expiresAt: verified.expiresAt,
                scope: verified.scope || record.scope,
                lastRefreshAt: nowIso,
                lastError: "",
                lastErrorAt: "",
              },
            });
          } catch (err) {
            rtInvalid.push({
              accountId: acc.id,
              email: acc.email,
              maskedToken: rt.maskToken(item.refreshToken),
              error: String(err.message || err),
            });
          }
        }
      };
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    } else {
      for (const item of rtToWrite) {
        const acc = item.account;
        const prevRt = vaultHandle.get(acc.id);
        const candidate = {
          email: acc.email,
          refreshToken: item.refreshToken,
          clientLabel: "antigravity",
          clientId: known?.clientId || "",
          clientSecret: known?.clientSecret || "",
        };
        readyRecords.push({ accountId: acc.id, record: buildRecord(candidate, acc, prevRt) });
      }
    }

    if (readyRecords.length > 0) {
      vaultHandle.putMany(readyRecords);
      rtSavedCount = readyRecords.length;
      for (const entry of readyRecords) {
        try {
          const cur = s.get(entry.accountId);
          if (cur.authorization !== "authorized") {
            syncAccountCheckMetadata(entry.accountId, { authorization: "authorized" });
          }
        } catch { /* ignore */ }
      }
    }
  }

  floating?.pushState();
  const allMatchedIds = [...new Set([...createdIds, ...updatedIds, ...skippedExistingIds])];
  return {
    total: dedup.totalUnique,
    totalRaw: dedup.totalRaw,
    internalDupCount: dedup.internalDupCount,
    created,
    updated,
    skippedDuplicates,
    rtSaved: rtSavedCount,
    rtMismatched,
    rtInvalid,
    accounts: importedAccounts,
    createdIds,
    updatedIds,
    skippedExistingIds,
    allMatchedIds,
  };
}

async function handleDeleteAccount(args) {
  const id = String(args?.id || "");
  const removeProfile = Boolean(args?.removeProfile);
  const s = getStore();
  const account = s.get(id);
  const allDirs = allProfileDirsFor(account.id);

  if (removeProfile && allDirs.some((d) => browser.isProfileRunning(d))) {
    throw new Error("该账号的浏览器窗口正在运行，请先点「关闭」后再勾选删除 Profile。");
  }

  let trashBackup = { batchId: "", count: 0 };
  try {
    let secSnap = null;
    let rtSnap = null;
    try { secSnap = getSecretsVault().get(account.id); } catch { /* ignore */ }
    try { rtSnap = getVault().get(account.id); } catch { /* ignore */ }
    trashBackup = getTrashStore().backupMany([{ account, secrets: secSnap, rt: rtSnap }], { reason: "single_delete" });
  } catch { /* ignore */ }

  s.deleteAccount(account.id);
  verifyController?.clearAccount(account.id);
  try { getVault().remove(account.id); } catch { /* ignore */ }
  try { getSecretsVault().remove(account.id); } catch { /* ignore */ }

  let profileRemoved = false;
  if (removeProfile) {
    for (const dir of allDirs) {
      if (browser.removeProfileDir(dir)) profileRemoved = true;
    }
  }
  floating?.pushState();
  return {
    id: account.id,
    email: account.email,
    profileRemoved,
    trashBatchId: trashBackup.batchId,
    trashCount: trashBackup.count,
  };
}

async function handleBatchDeleteAccounts(args) {
  const rawIds = Array.isArray(args?.accountIds) ? args.accountIds.map((x) => String(x || "").trim()).filter(Boolean) : [];
  const uniqueIds = [...new Set(rawIds)];
  if (uniqueIds.length === 0) throw new Error("请先勾选要删除的账号。");

  const actionRaw = String(args?.profileAction || "keep").trim();
  const profileAction = ["keep", "move_backup", "delete"].includes(actionRaw) ? actionRaw : "keep";
  const s = getStore();
  const targets = [];
  for (const id of uniqueIds) {
    try { targets.push(s.get(id)); } catch { /* ignore missing */ }
  }
  if (targets.length === 0) throw new Error("未找到可删除的目标账号。");

  let movedBackupDir = "";
  let movedProfilesDir = "";
  let logFile = "";
  if (profileAction === "move_backup") {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    movedBackupDir = path.join(s.directory, `removed-batch-${stamp}`);
    movedProfilesDir = path.join(movedBackupDir, "profiles");
    logFile = path.join(movedBackupDir, "removed.log");
    fs.mkdirSync(movedProfilesDir, { recursive: true });
  }

  const deleted = [];
  const skippedRunning = [];
  const errors = [];
  const trashSnapshots = [];

  for (const account of targets) {
    const allDirs = allProfileDirsFor(account.id);
    const running = allDirs.some((d) => browser.isProfileRunning(d));
    if (profileAction !== "keep" && running) {
      skippedRunning.push({ id: account.id, email: account.email });
      continue;
    }

    try {
      let secSnap = null;
      let rtSnap = null;
      try { secSnap = getSecretsVault().get(account.id); } catch { /* ignore */ }
      try { rtSnap = getVault().get(account.id); } catch { /* ignore */ }
      trashSnapshots.push({ account, secrets: secSnap, rt: rtSnap });

      s.deleteAccount(account.id);
      verifyController?.clearAccount(account.id);
      try { getVault().remove(account.id); } catch { /* ignore */ }
      try { getSecretsVault().remove(account.id); } catch { /* ignore */ }

      const movedDirs = [];
      let profileRemoved = false;
      if (profileAction === "move_backup") {
        for (const dir of allDirs) {
          if (!fs.existsSync(dir)) continue;
          const dest = path.join(movedProfilesDir, path.basename(dir));
          fs.renameSync(dir, dest);
          movedDirs.push(dest);
        }
        try {
          fs.appendFileSync(logFile, `${new Date().toISOString()} | ${account.id} | ${account.email} | ${movedDirs.join(", ") || "no-profile"}\n`, "utf8");
        } catch { /* ignore */ }
      } else if (profileAction === "delete") {
        for (const dir of allDirs) {
          if (browser.removeProfileDir(dir)) profileRemoved = true;
        }
      }

      deleted.push({ id: account.id, email: account.email, profileRemoved, movedDirs });
    } catch (err) {
      errors.push({ id: account.id, email: account.email, error: String(err.message || err) });
    }
  }

  let trashBackup = { batchId: "", count: 0 };
  if (trashSnapshots.length > 0) {
    try {
      trashBackup = getTrashStore().backupMany(trashSnapshots, { reason: "batch_delete" });
    } catch { /* ignore */ }
  }

  floating?.pushState();
  return {
    deletedCount: deleted.length,
    deleted,
    skippedRunning,
    errors,
    profileAction,
    movedBackupDir: deleted.length > 0 ? movedBackupDir : "",
    trashBatchId: trashBackup.batchId,
    trashCount: trashBackup.count,
  };
}

async function handleTrashList() {
  return { items: getTrashStore().listSummaries() };
}

async function handleTrashRestore(args) {
  const entries = getTrashStore().popEntries({
    batchId: String(args?.batchId || "").trim(),
    trashIds: Array.isArray(args?.trashIds) ? args.trashIds : [],
  });
  if (entries.length === 0) {
    return { restoredCount: 0, skippedCount: 0, restored: [], skipped: [] };
  }
  const s = getStore();
  const secVault = getSecretsVault();
  const rtVault = getVault();
  const restored = [];
  const skipped = [];

  for (const entry of entries) {
    const acc = entry.account;
    try {
      const ensured = s.ensureByEmail(acc.email, acc.id);
      if (!ensured.created) {
        skipped.push({ email: acc.email, reason: "工作台已存在同邮箱账号" });
        continue;
      }
      const draft = { ...acc };
      delete draft.id;
      delete draft.lastOpenedAt;
      delete draft.rowOrder;
      s.save(draft, ensured.account.id);
      if (acc.accountGroup) registerCustomGroupName(acc.accountGroup);
      if (entry.secrets) {
        try { secVault.put(ensured.account.id, entry.secrets); } catch { /* ignore */ }
      }
      if (entry.rt && entry.rt.refreshToken) {
        try { rtVault.put(ensured.account.id, entry.rt); } catch { /* ignore */ }
      }
      restored.push({ id: ensured.account.id, email: acc.email });
    } catch (err) {
      skipped.push({ email: acc.email, reason: String(err.message || err) });
    }
  }

  floating?.pushState();
  return {
    restoredCount: restored.length,
    skippedCount: skipped.length,
    restored,
    skipped,
  };
}

async function handleTrashClear() {
  return getTrashStore().clear();
}

async function handleQuickUpdateAccount(args) {
  const accountId = String(args?.accountId || "").trim();
  if (!accountId) throw new Error("缺少账号标识。");
  const s = getStore();
  const acc = s.get(accountId);
  const draft = { ...acc };
  delete draft.id;
  delete draft.lastOpenedAt;
  delete draft.rowOrder;
  if (Object.prototype.hasOwnProperty.call(args || {}, "notes")) {
    draft.notes = String(args.notes ?? "").trim();
  }
  if (Object.prototype.hasOwnProperty.call(args || {}, "accountGroup")) {
    const g = String(args.accountGroup ?? "").trim();
    draft.accountGroup = g;
    if (g) registerCustomGroupName(g);
  }
  if (Object.prototype.hasOwnProperty.call(args || {}, "tags") && Array.isArray(args.tags)) {
    draft.tags = args.tags;
  }
  const saved = s.save(draft, accountId);
  floating?.pushState();
  return { account: saved };
}

async function handleNotifyDesktop(args) {
  if (process.env.CHROME_ACCOUNT_WORKSPACE_TEST_HIDDEN === "1") return { shown: false };
  try {
    if (!Notification.isSupported()) return { shown: false };
    const title = String(args?.title || "Chrome 账号工作台").slice(0, 80);
    const body = String(args?.body || "").slice(0, 220);
    if (!body) return { shown: false };
    const n = new Notification({ title, body, icon, silent: false });
    n.on("click", () => {
      if (window && !window.isDestroyed()) {
        if (window.isMinimized()) window.restore();
        window.show();
        window.focus();
      }
    });
    n.show();
    return { shown: true };
  } catch {
    return { shown: false };
  }
}

async function handleCustomGroupCreate(args) {
  const name = String(args?.name || "").trim();
  if (!name) throw new Error("请输入分组名称。");
  if (name.length > 32) throw new Error("分组名称最多 32 个字符。");
  const existing = collectCustomGroups();
  if (existing.includes(name)) throw new Error(`分组「${name}」已存在。`);
  registerCustomGroupName(name);
  return { name, customGroups: collectCustomGroups() };
}

async function handleCustomGroupRename(args) {
  const oldName = String(args?.oldName || "").trim();
  const newName = String(args?.newName || "").trim();
  if (!oldName || !newName) throw new Error("分组名称不能为空。");
  if (newName.length > 32) throw new Error("分组名称最多 32 个字符。");
  if (oldName === newName) return { oldName, newName, updated: 0, customGroups: collectCustomGroups() };

  const st = getSettingsStore();
  const curGroups = collectCustomGroups();
  const nextGroups = [];
  const seen = new Set();
  for (const g of curGroups) {
    const val = g === oldName ? newName : g;
    if (!val || seen.has(val)) continue;
    seen.add(val);
    nextGroups.push(val);
  }
  if (!seen.has(newName)) nextGroups.push(newName);
  st.save({ customGroups: nextGroups });

  const s = getStore();
  let updated = 0;
  for (const acc of s.list()) {
    if (acc.accountGroup === oldName) {
      syncAccountCheckMetadata(acc.id, { accountGroup: newName });
      updated += 1;
    }
  }
  floating?.pushState();
  return { oldName, newName, updated, customGroups: collectCustomGroups() };
}

async function handleCustomGroupDelete(args) {
  const name = String(args?.name || "").trim();
  if (!name) throw new Error("缺少要删除的分组名称。");

  const st = getSettingsStore();
  const nextGroups = (st.get().customGroups || []).filter((g) => g !== name);
  st.save({ customGroups: nextGroups });

  const s = getStore();
  let cleared = 0;
  for (const acc of s.list()) {
    if (acc.accountGroup === name) {
      syncAccountCheckMetadata(acc.id, { accountGroup: "" });
      cleared += 1;
    }
  }
  floating?.pushState();
  return { name, cleared, customGroups: collectCustomGroups() };
}

async function handleCustomGroupAssign(args) {
  const rawIds = Array.isArray(args?.accountIds) ? args.accountIds.map((x) => String(x || "").trim()).filter(Boolean) : [];
  const ids = [...new Set(rawIds)];
  if (ids.length === 0) throw new Error("请先勾选要分配分组的账号。");
  const groupName = String(args?.groupName || "").trim();
  if (groupName.length > 32) throw new Error("分组名称最多 32 个字符。");
  if (groupName) registerCustomGroupName(groupName);

  const s = getStore();
  let updated = 0;
  for (const id of ids) {
    try {
      const acc = s.get(id);
      if (acc.accountGroup !== groupName) {
        syncAccountCheckMetadata(acc.id, { accountGroup: groupName });
        updated += 1;
      }
    } catch { /* ignore */ }
  }
  floating?.pushState();
  return { groupName, updated, total: ids.length, customGroups: collectCustomGroups() };
}

async function handleOpenAccount(args) {
  const s = getStore();
  const account = s.get(String(args?.id || ""));
  const profileDir = accountProfileDir(account);

  let bridgeProxyUrl = "";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (!proxyUrl) {
      throw new Error("该账号已设为「独立代理」，但尚未绑定代理池节点或代理地址。请先在「代理池」分配或在「详情」配置。");
    }
    const bridge = await proxyManager.ensureBridge(proxyUrl);
    bridgeProxyUrl = bridge.localUrl;
  }

  browser.launchProfile(profileDir, account, {
    ...getBrowserEnvOptions(account),
    networkMode: account.networkMode,
    bridgeProxyUrl,
    launchUrl: resolveEffectiveLaunchUrl(account),
  });
  s.recordLaunch(account.id);
  if (args?.openFloating && floating) {
    try { floating.openForAccount(account.id, { focus: false }); } catch { /* ignore */ }
  } else {
    floating?.pushState();
  }
  if (args?.autoFill && autofill) {
    try { autofill.startAutoFill(account.id); } catch { /* ignore */ }
  }
  return { launched: true };
}

async function handleCloseAccount(args) {
  const s = getStore();
  const account = s.get(String(args?.id || ""));
  verifyController?.clearAccount(account.id);
  const dirs = allProfileDirsFor(account.id);
  let closedCount = 0;
  for (const dir of dirs) {
    if (browser.isProfileRunning(dir)) {
      const res = await browser.closeProfile(dir);
      closedCount += Number(res?.closed) || 0;
    }
  }
  return { closed: closedCount };
}

// ---------------------------------------------------------------- 串行验证队列浏览器与 5sim 适配

const queueSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const queueFiveSimBuyMutex = queueMod.createAsyncMutex();

const FIVESIM_COUNTRY_DIAL_MAP = {
  indonesia: { dialCode: "+62", hints: ["+62", "indonesia", "印度尼西亚", "id"] },
  philippines: { dialCode: "+63", hints: ["+63", "philippines", "菲律宾", "ph"] },
  vietnam: { dialCode: "+84", hints: ["+84", "vietnam", "越南", "vn"] },
  usa: { dialCode: "+1", hints: ["+1", "united states", "usa", "美国", "us"] },
  england: { dialCode: "+44", hints: ["+44", "united kingdom", "england", "英国", "gb"] },
  netherlands: { dialCode: "+31", hints: ["+31", "netherlands", "荷兰", "nl"] },
  brazil: { dialCode: "+55", hints: ["+55", "brazil", "巴西", "br"] },
  colombia: { dialCode: "+57", hints: ["+57", "colombia", "哥伦比亚", "co"] },
  malaysia: { dialCode: "+60", hints: ["+60", "malaysia", "马来西亚", "my"] },
  thailand: { dialCode: "+66", hints: ["+66", "thailand", "泰国", "th"] },
};

function allocateQueueFreePort() {
  return new Promise((resolve, reject) => {
    const srv = nodeNet.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function isAccountBrowserRunning(accountId) {
  const s = getStore();
  const account = s.get(String(accountId || ""));
  const dirs = allProfileDirsFor(account.id);
  return dirs.some((dir) => browser.isProfileRunning(dir));
}

function sendQueueCdpOneShot(wsUrl, method, params = {}, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { ws.close(); } catch { /* ignore */ }
      reject(new Error(`CDP ${method} 超时`));
    }, timeoutMs);
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch { /* ignore */ }
      if (err) reject(err);
      else resolve(val);
    };
    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
    ws.addEventListener("message", (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || ""));
        if (msg.id === 1) {
          if (msg.error) finish(new Error(msg.error.message || JSON.stringify(msg.error)));
          else finish(null, msg.result);
        }
      } catch (err) {
        finish(err);
      }
    });
    ws.addEventListener("error", () => finish(new Error("无法连接到 Chrome 调试通道")));
  });
}

async function waitForQueueCdpReady(port, timeoutMs = 18000) {
  const deadline = Date.now() + timeoutMs;
  let browserWs = "";
  while (Date.now() < deadline) {
    try {
      if (!browserWs) {
        const verRes = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1500) });
        if (verRes.ok) {
          const ver = await verRes.json();
          if (ver?.webSocketDebuggerUrl) browserWs = ver.webSocketDebuggerUrl;
        }
      }
      if (browserWs) {
        const listRes = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(1500) });
        if (listRes.ok) {
          const list = await listRes.json();
          const hasPage = Array.isArray(list) && list.some((t) => t.type === "page" && t.webSocketDebuggerUrl);
          if (hasPage) return { browserWs };
        }
      }
    } catch { /* retry */ }
    await queueSleep(250);
  }
  throw new verifyFlowMod.VerifyFlowError("等待验证浏览器调试端口就绪超时", { step: "openAccount", code: "CDP_READY_TIMEOUT" });
}

async function launchQueueAccountBrowser(accountId, targetUrl = queueMod.CONSOLE_VERIFY_ENTRY_URL, opts = {}) {
  const s = getStore();
  const account = s.get(String(accountId || ""));
  const profileDir = accountProfileDir(account);
  const effectiveUrl = String(targetUrl || "").trim() || queueMod.CONSOLE_VERIFY_ENTRY_URL;

  let bridgeProxyUrl = "";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (!proxyUrl) {
      throw new verifyFlowMod.VerifyFlowError("该账号已设为「独立代理」，但尚未绑定代理地址。", {
        step: "openAccount",
        code: "NO_PROXY",
      });
    }
    const bridge = await proxyManager.ensureBridge(proxyUrl);
    bridgeProxyUrl = bridge.localUrl;
  }

  const extInfo = verifyMod.resolveQrSmsHelperDir({
    dataDirectory: s.directory,
    overrideDir: getSettingsStore().get().customQrExtensionDir || "",
  });
  const port = await allocateQueueFreePort();
  const extraArgs = [`--remote-debugging-port=${port}`];
  if (opts?.offscreen) {
    extraArgs.push("--window-position=-2400,-2400", "--disable-features=CalculateNativeWinOcclusion");
  }
  if (extInfo?.path) {
    extraArgs.push("--enable-unsafe-extension-debugging", `--load-extension=${extInfo.path}`);
  }

  browser.launchProfile(profileDir, account, {
    ...getBrowserEnvOptions(account),
    networkMode: account.networkMode,
    bridgeProxyUrl,
    launchUrl: extInfo?.path ? "about:blank" : effectiveUrl,
    extraArgs,
  });
  queueBrowserSessions.set(account.id, { port, browserWs: "", profileDir });
  s.recordLaunch(account.id);

  try {
    const { browserWs } = await waitForQueueCdpReady(port, 18000);
    queueBrowserSessions.set(account.id, { port, browserWs, profileDir });

    if (extInfo?.path) {
      try {
        await sendQueueCdpOneShot(browserWs, "Extensions.loadUnpacked", { path: extInfo.path }, 8000);
      } catch {
        // ShardX / Fingerprint-Chromium 等内核由 --load-extension 承载，忽略 CDP 重复加载报错
      }
      // 给 MV3 Service Worker 留 350ms 注册 declarativeNetRequest 规则
      await queueSleep(350);
    }

    // 新建独立标签页直达 Console 并清理旧会话恢复残留的过期标签（如 oauth-callback / 过期 accounts.google.com），防止误判
    const listRes = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) });
    const targets = listRes.ok ? await listRes.json() : [];
    const oldPageTargets = Array.isArray(targets)
      ? targets.filter((t) => t.type === "page" && t.id)
      : [];
    const created = await sendQueueCdpOneShot(browserWs, "Target.createTarget", { url: effectiveUrl }, 10000);
    let preferredTargetId = String(created?.targetId || "");
    if (preferredTargetId) {
      try { await sendQueueCdpOneShot(browserWs, "Target.activateTarget", { targetId: preferredTargetId }, 3000); } catch { /* ignore */ }
      for (const old of oldPageTargets) {
        if (old.id !== preferredTargetId) {
          try { await sendQueueCdpOneShot(browserWs, "Target.closeTarget", { targetId: old.id }, 2000); } catch { /* ignore */ }
        }
      }
    } else if (oldPageTargets[0]?.webSocketDebuggerUrl) {
      preferredTargetId = oldPageTargets[0].id || "";
      await sendQueueCdpOneShot(oldPageTargets[0].webSocketDebuggerUrl, "Page.navigate", { url: effectiveUrl }, 10000);
      try { await sendQueueCdpOneShot(oldPageTargets[0].webSocketDebuggerUrl, "Page.bringToFront", {}, 3000); } catch { /* ignore */ }
    }

    const page = queueMod.createCdpPageAdapter({ port, timeoutMs: 25000, preferredTargetId });
    const loadDeadline = Date.now() + 25000;
    while (Date.now() < loadDeadline) {
      try {
        const ready = await page.evaluate(
          () => document.readyState === "complete" && location.href !== "about:blank",
          undefined,
          { preferConsole: true },
        );
        if (ready) break;
      } catch { /* retry */ }
      await queueSleep(400);
    }
    return { port, page, browserWs, preferredTargetId };
  } catch (err) {
    await closeQueueAccountBrowser(account.id);
    throw err;
  }
}

async function closeQueueAccountBrowser(accountId) {
  const key = String(accountId || "");
  const sess = queueBrowserSessions.get(key);
  queueBrowserSessions.delete(key);
  if (sess?.browserWs) {
    try { await sendQueueCdpOneShot(sess.browserWs, "Browser.close", {}, 3000); } catch { /* ignore */ }
  }
  try { await handleCloseAccount({ id: key }); } catch { /* ignore */ }
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    try {
      if (!isAccountBrowserRunning(key)) break;
    } catch {
      break;
    }
    await queueSleep(200);
  }
  if (sess?.profileDir && typeof browser.sanitizeOffscreenWindowPlacement === "function") {
    try { browser.sanitizeOffscreenWindowPlacement(sess.profileDir); } catch { /* ignore */ }
  }
}

function classifyVerifyMethodFromProbe(probe) {
  return queueMod.classifyVerifyMethodFromProbe(probe);
}

function syncVerifyProbeAccountTags(accountId, probe) {
  if (!accountId || !probe || typeof probe !== "object") return [];
  try {
    const s = getStore();
    const acc = s.get(String(accountId));
    const curTags = Array.isArray(acc.tags) ? [...acc.tags] : [];
    const nextSet = new Set(curTags);
    const category = classifyVerifyMethodFromProbe(probe);

    if (category === "sms") {
      // 实测可进入短信/验证码框 → 清理此前误标或过期的「无法降级 / 人脸」标签，归入「未验证接码」
      nextSet.delete("无法降级");
      nextSet.delete("人脸");
    } else if (category === "face") {
      // 实测包含人脸/自拍验证（无 SMS 选项）→ 归入「未验证人脸」，并移除互斥的「无法降级」
      nextSet.add("人脸");
      nextSet.delete("无法降级");
    } else if (category === "qr") {
      // 实测确认仅纯扫码（不含人脸/自拍选项）→ 若未被标为「人脸」，标记「无法降级」归入「仅扫码验证」
      if (!nextSet.has("人脸")) {
        nextSet.add("无法降级");
      }
    }

    // 同步离线扫描一次本地浏览器 History（补齐缺生日/人脸等历史卡点信号，零网络开销）
    try {
      const primaryDir = accountProfileDir(acc);
      const histRes = profileProbe.scanProfileVerifyBlockers(primaryDir, { antigravityState: acc.antigravityState });
      for (const t of histRes.tagsToAdd || []) {
        if ((t === "无法降级" || t === "人脸") && category === "sms") continue;
        if (t === "无法降级" && (category === "face" || nextSet.has("人脸"))) continue;
        if (t === "缺生日" && acc.ageStatus === "verified") continue;
        nextSet.add(t);
      }
    } catch { /* ignore */ }

    const nextTags = [...nextSet];
    const tagsChanged = nextTags.length !== curTags.length || nextTags.some((t, i) => curTags[i] !== t);
    const patch = {};
    if (tagsChanged) patch.tags = nextTags;

    const nowIso = new Date().toISOString();
    if (category === "console_verified" || category === "already_verified" || probe.consoleVerified === "verified") {
      if (acc.consoleVerified !== "verified") {
        patch.consoleVerified = "verified";
        patch.consoleVerifiedAt = nowIso;
      }
      const curPass = Math.max(0, Math.floor(Number(acc.verifyPassCount) || 0));
      if (curPass < 1) patch.verifyPassCount = 1;
    } else if (probe.consoleVerified === "unverified") {
      if (acc.consoleVerified !== "unverified") {
        patch.consoleVerified = "unverified";
        patch.consoleVerifiedAt = nowIso;
      }
    }

    if (Object.keys(patch).length > 0) {
      syncAccountCheckMetadata(acc.id, patch);
      floating?.pushState();
      if (window && !window.isDestroyed()) {
        try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
      }
    }
    return nextTags;
  } catch {
    return [];
  }
}

async function probeDirectValidationUrl(accountId, validationUrl, opts = {}) {
  const { page } = await launchQueueAccountBrowser(accountId, validationUrl, { offscreen: opts.offscreen !== false });
  let probe = null;
  try {
    probe = await queueMod.fastPollDirectVerifyLanding(page, {
      timeoutMs: opts.timeoutMs ?? 16000,
      pollIntervalMs: opts.pollIntervalMs ?? 700,
    });
    return probe;
  } finally {
    await closeQueueAccountBrowser(accountId);
    if (probe) syncVerifyProbeAccountTags(accountId, probe);
  }
}

async function handleProbeVerifyMethod(args) {
  const accountId = String(args?.accountId || "").trim();
  if (!accountId) throw new Error("缺少账号标识。");
  const s = getStore();
  const account = s.get(accountId);
  if (isAccountBrowserRunning(account.id)) {
    return {
      accountId: account.id,
      email: account.email,
      skipped: true,
      category: "running",
      challengeType: "running",
      reason: "该账号当前已有浏览器窗口在运行，已跳过。",
      tags: Array.isArray(account.tags) ? account.tags : [],
    };
  }

  const mode = String(args?.mode || "fast");
  let probe = null;

  if (mode === "fast") {
    const rec = getVault().get(account.id);
    let validationUrl = String(rec?.validationUrl || "").trim();
    const checkedMs = Date.parse(rec?.checkedAt || "");
    const isFresh = Boolean(validationUrl) && Number.isFinite(checkedMs) && (Date.now() - checkedMs) < 2 * 60 * 1000;
    let refreshedNow = false;
    if (!isFresh || args?.refreshRt) {
      refreshedNow = true;
      try {
        const rtRes = await rtCheck({ accountId: account.id, livePing: false });
        if (rtRes?.antigravityState === "available") {
          const latest = s.get(account.id);
          return {
            accountId: account.id,
            email: account.email,
            skipped: false,
            category: "already_verified",
            challengeType: "already_verified",
            reason: "rt_check 已确认账号可用，无需验证。",
            tags: Array.isArray(latest.tags) ? latest.tags : [],
          };
        }
        if (rtRes?.antigravityState === "restricted") {
          const latest = s.get(account.id);
          return {
            accountId: account.id,
            email: account.email,
            skipped: false,
            category: "disabled",
            challengeType: "disabled",
            reason: "rt_check 返回受限/已封号。",
            tags: Array.isArray(latest.tags) ? latest.tags : [],
          };
        }
        validationUrl = String(rtRes?.validationUrl || "").trim();
      } catch { /* fallback to existing or console if rt_check fails */ }
    }
    if (validationUrl) {
      probe = await probeDirectValidationUrl(account.id, validationUrl, {
        offscreen: true,
        timeoutMs: Number(args?.timeoutMs) || 16000,
      });
      if (probe?.challengeType === "session_expired" && !refreshedNow) {
        try {
          const rtRes = await rtCheck({ accountId: account.id, livePing: false });
          const freshUrl = String(rtRes?.validationUrl || "").trim();
          if (freshUrl) {
            probe = await probeDirectValidationUrl(account.id, freshUrl, {
              offscreen: true,
              timeoutMs: Number(args?.timeoutMs) || 16000,
            });
          }
        } catch { /* keep probe */ }
      }
    }
  }

  if (!probe) {
    probe = await probeQueueAccountLanding(account.id, "", {
      offscreen: args?.offscreen !== false,
      timeoutMs: Number(args?.timeoutMs) || queueMod.DEFAULT_PROBE_TIMEOUT_MS,
      pollIntervalMs: queueMod.DEFAULT_PROBE_INTERVAL_MS,
    });
  }

  const latest = s.get(account.id);
  const category = classifyVerifyMethodFromProbe(probe);
  return {
    accountId: account.id,
    email: account.email,
    skipped: false,
    category,
    challengeType: probe?.challengeType || "other",
    consoleVerified: latest.consoleVerified || "unknown",
    verifyPassCount: Number(latest.verifyPassCount) || 0,
    verifyRound: storeMod.resolveVerifyRound(latest),
    hasPhoneInput: Boolean(probe?.hasPhoneInput),
    hasOtpInput: Boolean(probe?.hasOtpInput),
    hasSmsChoice: Boolean(probe?.hasSmsChoice),
    selectionOptions: Array.isArray(probe?.selectionOptions) ? probe.selectionOptions : [],
    finalUrl: String(probe?.finalUrl || ""),
    reason: String(probe?.reason || ""),
    elapsedMs: Number(probe?.elapsedMs) || 0,
    tags: Array.isArray(latest.tags) ? latest.tags : [],
  };
}

async function handleAutoFillBirthday(args) {
  const accountId = String(args?.accountId || "").trim();
  if (!accountId) throw new Error("缺少账号标识。");
  const s = getStore();
  const account = s.get(accountId);
  const profileDir = accountProfileDir(account);

  if (isAccountBrowserRunning(account.id)) {
    return {
      accountId: account.id,
      email: account.email,
      ok: false,
      skipped: true,
      status: "running",
      birthday: "",
      reason: "该账号当前已有浏览器窗口在运行，已跳过。",
    };
  }

  let bridgeProxyUrl = "";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (proxyUrl) {
      const bridge = await proxyManager.ensureBridge(proxyUrl);
      bridgeProxyUrl = bridge.localUrl;
    }
  }

  const chromePath = getSettingsStore().get().chromePath || "";
  let shardxPath = "";
  if (account.browserEngine === "shardx") {
    const runtime = getShardXRuntime();
    if (!runtime.available) throw new Error("未检测到 ShardX C++ 指纹内核 158，无法后台补填生日。");
    shardxPath = runtime.binaryPath;
    fingerprintMod.writeProfileFingerprint(profileDir, account, {
      fingerprintsDir: runtime.fingerprintsDir,
    });
  }

  const res = await profileProbe.autoFillAccountBirthday({
    browser,
    profileDir,
    account,
    bridgeProxyUrl,
    chromePath,
    shardxBinaryPath: shardxPath,
    minYear: Number(args?.minYear) || 1990,
    maxYear: Number(args?.maxYear) || 2000,
    birthday: args?.birthday || null,
  });

  if (res.ok) {
    const curTags = Array.isArray(account.tags) ? [...account.tags] : [];
    const nextTags = curTags.filter((t) => t !== "缺生日");
    const patch = { checkedOn: localDateIso() };
    if (nextTags.length !== curTags.length) patch.tags = nextTags;
    if (res.ageStatusAfter && res.ageStatusAfter !== "unknown") {
      patch.ageStatus = res.ageStatusAfter;
    } else if (account.ageStatus === "needs_birthday") {
      patch.ageStatus = "verified";
    }
    syncAccountCheckMetadata(account.id, patch);
    floating?.pushState();
    if (window && !window.isDestroyed()) {
      try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
    }
  }

  const latest = s.get(account.id);
  return {
    ...res,
    accountId: account.id,
    email: account.email,
    ageStatus: latest.ageStatus,
    tags: Array.isArray(latest.tags) ? latest.tags : [],
  };
}

async function probeQueueAccountLanding(accountId, _validationUrl, opts = {}) {
  const { page } = await launchQueueAccountBrowser(accountId, queueMod.CONSOLE_VERIFY_ENTRY_URL, {
    offscreen: opts.offscreen === true,
  });
  let probe = null;
  try {
    probe = await queueMod.probeConsoleLandingOnPage(page, {
      timeoutMs: opts.timeoutMs ?? queueMod.DEFAULT_PROBE_TIMEOUT_MS,
      pollIntervalMs: opts.pollIntervalMs ?? queueMod.DEFAULT_PROBE_INTERVAL_MS,
    });
    return probe;
  } finally {
    await closeQueueAccountBrowser(accountId);
    if (probe) syncVerifyProbeAccountTags(accountId, probe);
  }
}

async function openQueueAccountForVerify(accountId) {
  const session = await launchQueueAccountBrowser(accountId, queueMod.CONSOLE_VERIFY_ENTRY_URL);
  try {
    const probe = await queueMod.probeConsoleLandingOnPage(session.page, {
      timeoutMs: queueMod.DEFAULT_PROBE_TIMEOUT_MS,
      pollIntervalMs: queueMod.DEFAULT_PROBE_INTERVAL_MS,
    });
    if (!probe || (probe.hasPhoneInput !== true && probe.hasOtpInput !== true)) {
      const code = String(probe?.challengeType || "OPEN_FAILED").toUpperCase();
      throw new verifyFlowMod.VerifyFlowError(probe?.reason || `未能到达短信验证页（${code}）`, {
        step: "openAccount",
        code,
      });
    }
    return session;
  } catch (err) {
    await closeQueueAccountBrowser(accountId);
    throw err;
  }
}

function buildQueueFiveSimClient() {
  const secret = getFiveSimStore().getSecret();
  if (!secret.apiKey) {
    throw new verifyFlowMod.VerifyFlowError("尚未配置 5sim API Key，请先在「5sim 接码设置」保存密钥。", {
      step: "init",
      code: "NO_FIVESIM_KEY",
    });
  }
  const adapted = verifyFlowMod.adaptFiveSimClient(getFiveSimClient(), secret.apiKey, {
    country: secret.country,
    operator: secret.operator,
    product: secret.product,
    maxPrice: secret.maxPrice,
  });
  return queueMod.wrapFiveSimBuyWithMutex(adapted, queueFiveSimBuyMutex);
}

function buildQueueVerifyConfig() {
  const secret = getFiveSimStore().getSecret();
  const dialInfo = FIVESIM_COUNTRY_DIAL_MAP[secret.country] || {
    dialCode: "+62",
    hints: ["+62", secret.country || "indonesia"],
  };
  return {
    country: secret.country,
    operator: secret.operator,
    product: secret.product,
    maxPrice: secret.maxPrice,
    dialCode: dialInfo.dialCode,
    countryHints: dialInfo.hints,
    timeouts: {
      waitCodeMs: Math.max(20, Number(secret.smsTimeoutSec) || 90) * 1000,
    },
  };
}

async function handleVerifyAntigravity(args) {
  const s = getStore();
  const account = s.get(String(args?.id || ""));
  const profileDir = accountProfileDir(account);

  let bridgeProxyUrl = "";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (!proxyUrl) {
      throw new Error("该账号已设为「独立代理」，但尚未绑定代理地址。请先在「代理池」或「详情」配置代理。");
    }
    const bridge = await proxyManager.ensureBridge(proxyUrl);
    bridgeProxyUrl = bridge.localUrl;
  }

  const result = await verifyController.verifyAntigravity({
    account,
    profileDir,
    bridgeProxyUrl,
    dataDirectory: s.directory,
    overrideExtDir: getSettingsStore().get().customQrExtensionDir || "",
    targetUrl: args?.url || verifyMod.ANTIGRAVITY_VERIFY_URL,
    browserOptions: getBrowserEnvOptions(account),
  });

  s.recordLaunch(account.id);
  if (args?.openFloating && floating) {
    try { floating.openForAccount(account.id, { focus: false }); } catch { /* ignore */ }
  } else {
    floating?.pushState();
  }
  if (args?.autoFill && autofill) {
    try { autofill.startAutoFill(account.id); } catch { /* ignore */ }
  }
  return result;
}

async function handleOpenAccountUrl(args) {
  const s = getStore();
  const account = s.get(String(args?.id || ""));
  const url = String(args?.url || "").trim();
  if (!/^https?:\/\//i.test(url)) throw new Error("网址须以 http:// 或 https:// 开头。");

  let bridgeProxyUrl = "";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (!proxyUrl) throw new Error("该账号已设为「独立代理」，但尚未配置代理地址。");
    const bridge = await proxyManager.ensureBridge(proxyUrl);
    bridgeProxyUrl = bridge.localUrl;
  }

  browser.launchProfile(accountProfileDir(account), account, {
    ...getBrowserEnvOptions(account),
    networkMode: account.networkMode,
    bridgeProxyUrl,
    launchUrl: url,
  });
  s.recordLaunch(account.id);
  if (args?.openFloating && floating) {
    try { floating.openForAccount(account.id, { focus: false }); } catch { /* ignore */ }
  }
  let autoReauthStarted = false;
  const isPaymentsTarget = /payments\.google\.com/i.test(url);
  if (isPaymentsTarget && args?.autoReauthPayments !== false && autofill) {
    try {
      const sec = getSecretsVault().get(account.id);
      if (sec && (sec.password || sec.totpSecret)) {
        autofill.startAutoFill(account.id);
        autoReauthStarted = true;
      }
    } catch { /* non-fatal */ }
  }
  return { opened: true, url, autoReauthStarted };
}

async function prepareOffscreenProbeContext(accountId) {
  const s = getStore();
  const account = s.get(accountId);
  const profileDir = accountProfileDir(account);

  let bridgeProxyUrl = "";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (proxyUrl) {
      const bridge = await proxyManager.ensureBridge(proxyUrl);
      bridgeProxyUrl = bridge.localUrl;
    }
  }

  const cfg = getSettingsStore().get();
  let probeChromePath = cfg.chromePath || "";
  let probeEdgePath = cfg.edgePath || "";
  let probeBravePath = cfg.bravePath || "";
  let probeShardxPath = "";
  const probeExtraArgs = [];
  if (account.browserEngine === "shardx") {
    const runtime = getShardXRuntime();
    if (!runtime.available) throw new Error("未检测到 ShardX C++ 指纹内核 158，无法后台探测该账号。");
    probeShardxPath = runtime.binaryPath;
    fingerprintMod.writeProfileFingerprint(profileDir, account, {
      fingerprintsDir: runtime.fingerprintsDir,
    });
  }

  let credentials = { password: "", totpSecret: "", recoveryEmail: String(account.recoveryEmail || "") };
  try {
    const sec = getSecretsVault().get(account.id);
    if (sec) {
      credentials = {
        password: String(sec.password || ""),
        totpSecret: String(sec.totpSecret || ""),
        recoveryEmail: String(account.recoveryEmail || ""),
      };
    }
  } catch { /* non-fatal */ }

  return {
    account,
    profileDir,
    bridgeProxyUrl,
    probeChromePath,
    probeEdgePath,
    probeBravePath,
    probeShardxPath,
    probeExtraArgs,
    credentials,
  };
}

async function handleProbeProfileInfo(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const s = getStore();
  const account = s.get(accountId);
  const profileDir = accountProfileDir(account);

  // v0.14.0 极速通道：优先使用 Cookie→HTTP 纯协议并行探测（~1.5–2.5s，零开浏览器）；
  // 若 Profile 未登录、Cookie 过期、被 v20 拦截或用户强制浏览器模式，自动无感回落浏览器 CDP。
  let res = null;
  if (!args?.forceBrowser && existsSync(profileDir) && !browser.isProfileRunning(profileDir)) {
    try {
      const httpProxyUrl = await resolveHttpProxyUrlForAccount(account);
      const fastRes = await httpProto.probeAccountProfileHttp({
        profileDir,
        proxyUrl: httpProxyUrl,
        email: account.email,
      });
      if (fastRes && fastRes.signedIn && !fastRes.fallbackToBrowser) {
        res = fastRes;
      }
    } catch { /* non-fatal, fallback to browser */ }
  }

  if (!res) {
    res = await probeBrowserSemaphore(async () => {
      const ctx = await prepareOffscreenProbeContext(accountId);
      const { bridgeProxyUrl, probeChromePath, probeEdgePath, probeBravePath, probeShardxPath, probeExtraArgs, credentials } = ctx;
      return profileProbe.probeAccountProfile({
        browser,
        profileDir: ctx.profileDir,
        account: ctx.account,
        bridgeProxyUrl,
        chromePath: probeChromePath,
        edgePath: probeEdgePath,
        bravePath: probeBravePath,
        shardxBinaryPath: probeShardxPath,
        extraArgs: probeExtraArgs,
        credentials,
      });
    });
  }

  if (res.signedIn) {
    const patch = { checkedOn: localDateIso() };
    if (res.country) patch.region = res.country;
    if (res.effectiveDate) patch.termsEffectiveDate = res.effectiveDate;
    if (res.ageStatus && res.ageStatus !== "unknown") patch.ageStatus = res.ageStatus;
    if (res.paymentProfileStatus && res.paymentProfileStatus !== "unknown") patch.paymentProfileStatus = res.paymentProfileStatus;
    if (res.paymentCountry) patch.paymentCountry = familyCarpool.normalizePaymentCountry(res.paymentCountry);
    else if (res.paymentProfileStatus === "no_profile") patch.paymentCountry = "";
    if (res.ageStatus === "needs_birthday") {
      const curTags = Array.isArray(account.tags) ? account.tags : [];
      if (!curTags.includes("缺生日")) patch.tags = [...curTags, "缺生日"];
    } else if (res.ageStatus === "verified") {
      const curTags = Array.isArray(account.tags) ? account.tags : [];
      if (curTags.includes("缺生日")) patch.tags = curTags.filter((t) => t !== "缺生日");
    }
    syncAccountCheckMetadata(account.id, patch);
    floating?.pushState();
  }
  return { ...res, email: account.email };
}

async function handleProbePaymentDetails(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const ctx = await prepareOffscreenProbeContext(accountId);
  const { account, profileDir, bridgeProxyUrl, probeChromePath, probeEdgePath, probeBravePath, probeShardxPath, probeExtraArgs, credentials } = ctx;

  const res = await profileProbe.probePaymentProfileDetails({
    browser,
    profileDir,
    account,
    bridgeProxyUrl,
    chromePath: probeChromePath,
    edgePath: probeEdgePath,
    bravePath: probeBravePath,
    shardxBinaryPath: probeShardxPath,
    extraArgs: probeExtraArgs,
    credentials,
  });

  if (res.signedIn && res.paymentProfileStatus && res.paymentProfileStatus !== "unknown") {
    const patch = {
      checkedOn: localDateIso(),
      paymentProfileStatus: res.paymentProfileStatus,
    };
    if (res.country) patch.paymentCountry = familyCarpool.normalizePaymentCountry(res.country);
    else if (res.paymentProfileStatus === "no_profile") patch.paymentCountry = "";
    syncAccountCheckMetadata(account.id, patch);
    floating?.pushState();
  }
  return { ...res, email: account.email };
}

async function handleClosePaymentProfile(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const ctx = await prepareOffscreenProbeContext(accountId);
  const { account, profileDir, bridgeProxyUrl, probeChromePath, probeEdgePath, probeBravePath, probeShardxPath, probeExtraArgs, credentials } = ctx;

  const res = await profileProbe.closePaymentProfile({
    browser,
    profileDir,
    account,
    bridgeProxyUrl,
    chromePath: probeChromePath,
    edgePath: probeEdgePath,
    bravePath: probeBravePath,
    shardxBinaryPath: probeShardxPath,
    extraArgs: probeExtraArgs,
    credentials,
  });

  if (res.ok && (res.status === "closed" || res.status === "already_no_profile")) {
    syncAccountCheckMetadata(account.id, {
      checkedOn: localDateIso(),
      paymentProfileStatus: "no_profile",
      paymentCountry: "",
    });
    floating?.pushState();
  }
  return { ...res, email: account.email };
}

async function handleAccountToggleTag(args) {
  const accountId = String(args?.accountId || "").trim();
  const tag = String(args?.tag || "").trim();
  if (!accountId || !tag) throw new Error("缺少账号标识或标签名。");
  const s = getStore();
  const acc = s.get(accountId);
  const cur = Array.isArray(acc.tags) ? [...acc.tags] : [];
  const has = cur.includes(tag);
  const wantAdd = args?.force === true ? true : (args?.force === false ? false : !has);
  const nextTags = wantAdd
    ? (has ? cur : [...cur, tag])
    : cur.filter((t) => t !== tag);
  const patch = { tags: nextTags };
  if (tag === "缺生日") {
    if (wantAdd && acc.ageStatus === "unknown") patch.ageStatus = "needs_birthday";
    if (!wantAdd && acc.ageStatus === "needs_birthday") patch.ageStatus = "unknown";
  }
  syncAccountCheckMetadata(accountId, patch);
  floating?.pushState();
  if (window && !window.isDestroyed()) {
    try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
  }
  return { ok: true, accountId, tag, active: wantAdd, tags: nextTags };
}

async function handleScanVerifyBlockers(args) {
  const s = getStore();
  const all = s.list();
  const reqIds = Array.isArray(args?.accountIds) && args.accountIds.length > 0
    ? new Set(args.accountIds.map(String))
    : null;
  const targets = all.filter((acc) => {
    if (reqIds) return reqIds.has(acc.id);
    return acc.antigravityState === "needs_verification" || acc.antigravityState === "unknown";
  });

  let scanned = 0;
  let updatedAccounts = 0;
  const addedCounts = { noDowngrade: 0, face: 0, birthday: 0 };
  const hits = [];

  for (const acc of targets) {
    scanned += 1;
    const primaryDir = accountProfileDir(acc);
    const altDir = s.profileDirectory(acc.id, acc.browserEngine === "shardx" ? "chrome" : "shardx");
    const r1 = profileProbe.scanProfileVerifyBlockers(primaryDir, { antigravityState: acc.antigravityState });
    const res = r1.foundHistory
      ? r1
      : profileProbe.scanProfileVerifyBlockers(altDir, { antigravityState: acc.antigravityState });

    const toAdd = new Set(res.tagsToAdd || []);
    if (acc.ageStatus === "verified") toAdd.delete("缺生日");
    if (acc.ageStatus === "needs_birthday") toAdd.add("缺生日");
    if (toAdd.has("人脸") || (Array.isArray(acc.tags) && acc.tags.includes("人脸"))) {
      toAdd.delete("无法降级");
    }
    if (toAdd.size === 0) continue;

    const curTags = Array.isArray(acc.tags) ? [...acc.tags] : [];
    const newlyAdded = [];
    for (const t of toAdd) {
      if (!curTags.includes(t)) {
        curTags.push(t);
        newlyAdded.push(t);
        if (t === "无法降级") addedCounts.noDowngrade += 1;
        else if (t === "人脸") addedCounts.face += 1;
        else if (t === "缺生日") addedCounts.birthday += 1;
      }
    }

    const patch = {};
    if (newlyAdded.length > 0) patch.tags = curTags;
    if (res.signals?.needsBirthday && acc.ageStatus === "unknown") {
      patch.ageStatus = "needs_birthday";
    }
    if (Object.keys(patch).length > 0) {
      syncAccountCheckMetadata(acc.id, patch);
      updatedAccounts += 1;
      hits.push({
        accountId: acc.id,
        email: acc.email,
        newlyAdded,
        allBlockers: [...toAdd],
      });
    }
  }

  if (updatedAccounts > 0) {
    floating?.pushState();
  }
  return {
    scanned,
    updatedAccounts,
    addedCounts,
    hits,
  };
}

async function handleSecretsCopyField(args) {
  const accountId = String(args?.accountId || "");
  const field = String(args?.field || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const account = getStore().get(accountId);
  const rec = getSecretsVault().get(accountId);
  if (field === "password") {
    if (!rec?.password) throw new Error("该账号尚未保存登录密码。");
    return { value: rec.password, email: account.email };
  }
  if (field === "totpSecret") {
    if (!rec?.totpSecret) throw new Error("该账号尚未保存 2FA 原密钥。");
    return { value: rec.totpSecret, email: account.email };
  }
  throw new Error("不支持复制该字段。");
}

async function handleBatchApplyAccounts(args) {
  const s = getStore();
  const all = s.list();
  const reqIds = Array.isArray(args?.accountIds) && args.accountIds.length > 0
    ? new Set(args.accountIds)
    : null;
  const targets = reqIds ? all.filter((a) => reqIds.has(a.id)) : all;
  if (targets.length === 0) throw new Error("没有符合条件的目标账号。");

  let poolEntry = null;
  if (args?.applyNetwork && args?.networkMode === "proxy" && args?.proxyId) {
    poolEntry = getProxyPool().getSecret(args.proxyId);
    if (!poolEntry) throw new Error("所选代理池节点不存在。");
  }

  let updated = 0;
  for (const acc of targets) {
    const draft = { ...acc };
    delete draft.id;
    delete draft.lastOpenedAt;
    delete draft.rowOrder;
    if (args?.applyLaunchUrl) {
      draft.launchUrl = String(args.launchUrl || "").trim();
    }
    if (args?.applyNetwork) {
      draft.networkMode = args.networkMode || "system";
      if (draft.networkMode === "proxy" && poolEntry) {
        draft.proxyId = poolEntry.id;
        draft.proxyLabel = poolEntry.name && poolEntry.name !== poolEntry.maskedUrl
          ? `${poolEntry.name} (${poolEntry.maskedUrl})`
          : poolEntry.maskedUrl;
        if (poolEntry.exitRegion) draft.exitRegion = poolEntry.exitRegion;
      } else if (draft.networkMode !== "proxy") {
        draft.proxyId = "";
        draft.proxyLabel = "";
      }
    }
    if (args?.applyEngine && ["chrome", "shardx"].includes(args?.browserEngine)) {
      draft.browserEngine = args.browserEngine;
    }
    s.save(draft, acc.id);
    updated += 1;
  }
  floating?.pushState();
  return { updated };
}

// ---------------------------------------------------------------- 代理池管理与分配

async function handleProxyPoolUpsert(args) {
  const saved = getProxyPool().upsertOne(args);
  // 同步刷新所有绑定该代理 ID 的账号展示标签
  const s = getStore();
  const label = saved.name && saved.name !== saved.maskedUrl
    ? `${saved.name} (${saved.maskedUrl})`
    : saved.maskedUrl;
  for (const acc of s.list()) {
    if (acc.proxyId === saved.id) {
      syncAccountCheckMetadata(acc.id, { proxyLabel: label });
    }
  }
  return { item: saved, items: getProxyPool().list().items };
}

async function handleProxyPoolDelete(args) {
  const id = String(args?.id || "");
  if (!id) throw new Error("缺少代理节点 ID。");
  const removed = getProxyPool().remove(id);
  const s = getStore();
  for (const acc of s.list()) {
    if (acc.proxyId === id) {
      const hasLegacy = Boolean(getSecretsVault().get(acc.id)?.proxyUrl);
      syncAccountCheckMetadata(acc.id, {
        proxyId: "",
        proxyLabel: hasLegacy ? secretsMod.maskProxyUrl(getSecretsVault().get(acc.id).proxyUrl) : "",
        networkMode: hasLegacy ? "proxy" : "system",
      });
    }
  }
  return { removed, items: getProxyPool().list().items };
}

async function handleProxyPoolTest(args) {
  const id = String(args?.id || "");
  const entry = getProxyPool().getSecret(id);
  if (!entry?.proxyUrl) throw new Error("未找到该代理节点。");
  try {
    const res = await handleTestProxy({ networkMode: "proxy", proxyUrl: entry.proxyUrl });
    const updated = getProxyPool().updateProbe(id, res);
    // 把测出的出口地区同步到已绑定账号
    if (res.loc) {
      for (const acc of getStore().list()) {
        if (acc.proxyId === id) syncAccountCheckMetadata(acc.id, { exitRegion: res.loc });
      }
    }
    return { item: updated, items: getProxyPool().list().items };
  } catch (error) {
    const updated = getProxyPool().updateProbe(id, { ok: false, error: String(error.message || error) });
    return { item: updated, items: getProxyPool().list().items };
  }
}

async function handleProxyPoolTestAll() {
  const list = getProxyPool().list().items;
  if (list.length === 0) throw new Error("代理池为空，请先导入或添加代理。");
  let okCount = 0;
  let failCount = 0;
  for (const item of list) {
    const r = await handleProxyPoolTest({ id: item.id });
    if (r.item?.lastOk) okCount += 1;
    else failCount += 1;
  }
  return { okCount, failCount, items: getProxyPool().list().items };
}

async function handleProxyPoolAssign(args) {
  const mode = String(args?.mode || "single");
  const s = getStore();
  const allAccounts = s.list();
  const reqIds = Array.isArray(args?.accountIds) && args.accountIds.length > 0
    ? new Set(args.accountIds)
    : null;
  let targets = reqIds ? allAccounts.filter((a) => reqIds.has(a.id)) : allAccounts;
  if (args?.onlyUnauthorized && !reqIds) {
    const rtIds = new Set(getVault().list().items.map((x) => x.accountId));
    targets = targets.filter((a) => !rtIds.has(a.id));
  } else if (args?.onlyUnassigned && !reqIds) {
    targets = targets.filter((a) => a.networkMode !== "proxy" || !a.proxyId);
  }
  if (targets.length === 0) throw new Error("没有可分配的目标账号。");

  if (mode === "clear") {
    const fallbackMode = args?.fallbackMode === "direct" ? "direct" : "system";
    for (const acc of targets) {
      syncAccountCheckMetadata(acc.id, { networkMode: fallbackMode, proxyId: "", proxyLabel: "" });
    }
    return { assigned: targets.length };
  }

  const poolItems = getProxyPool().list().items;
  if (poolItems.length === 0) throw new Error("代理池为空，请先导入至少一条代理。");

  if (mode === "round_robin" || mode === "random") {
    const onlyAgyUnused = Boolean(args?.onlyAgyUnused);
    const eligiblePool = onlyAgyUnused ? poolItems.filter((p) => !p.agyUsed) : poolItems;
    if (onlyAgyUnused && eligiblePool.length === 0) {
      throw new Error("代理池中已没有未导过 AGY 的空闲节点（如需继续分配用于养号，请取消勾选「仅用未导过 AGY 的 IP」）。");
    }
    const healthy = eligiblePool.filter((p) => p.lastOk !== false);
    const candidates = [...(healthy.length > 0 ? healthy : eligiblePool)];
    // 计算现有负载，优先分配给负载最轻的节点实现均衡；random 模式在同等负载下随机打散
    const loadMap = new Map(candidates.map((p) => [p.id, 0]));
    for (const acc of allAccounts) {
      if (acc.networkMode === "proxy" && acc.proxyId && loadMap.has(acc.proxyId)) {
        loadMap.set(acc.proxyId, loadMap.get(acc.proxyId) + 1);
      }
    }
    const orderedTargets = [...targets];
    if (mode === "random") {
      for (let i = orderedTargets.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [orderedTargets[i], orderedTargets[j]] = [orderedTargets[j], orderedTargets[i]];
      }
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
    }
    for (const acc of orderedTargets) {
      let chosen;
      if (mode === "random") {
        let minLoad = Infinity;
        for (const c of candidates) {
          const lv = loadMap.get(c.id) || 0;
          if (lv < minLoad) minLoad = lv;
        }
        const ties = candidates.filter((c) => (loadMap.get(c.id) || 0) === minLoad);
        chosen = ties[crypto.randomInt(0, ties.length)];
      } else {
        candidates.sort((a, b) => (loadMap.get(a.id) || 0) - (loadMap.get(b.id) || 0));
        chosen = candidates[0];
      }
      const label = chosen.name && chosen.name !== chosen.maskedUrl
        ? `${chosen.name} (${chosen.maskedUrl})`
        : chosen.maskedUrl;
      syncAccountCheckMetadata(acc.id, {
        networkMode: "proxy",
        proxyId: chosen.id,
        proxyLabel: label,
        exitRegion: chosen.exitRegion || acc.exitRegion,
      });
      loadMap.set(chosen.id, (loadMap.get(chosen.id) || 0) + 1);
    }
    return { assigned: orderedTargets.length, usedProxies: candidates.length, mode };
  }

  const proxyId = String(args?.proxyId || "");
  const chosen = poolItems.find((p) => p.id === proxyId);
  if (!chosen) throw new Error("请选择一个有效的代理池节点。");
  const label = chosen.name && chosen.name !== chosen.maskedUrl
    ? `${chosen.name} (${chosen.maskedUrl})`
    : chosen.maskedUrl;
  for (const acc of targets) {
    syncAccountCheckMetadata(acc.id, {
      networkMode: "proxy",
      proxyId: chosen.id,
      proxyLabel: label,
      exitRegion: chosen.exitRegion || acc.exitRegion,
    });
  }
  return { assigned: targets.length, proxyName: chosen.name };
}

async function handlePreviewBatchCards(args) {
  const raw = String(args?.text || "");
  const base = batchImportMod.previewBatchCards(raw);
  if (!base.ok || base.empty) {
    return {
      ...base,
      totalUnique: 0,
      internalDupCount: 0,
      freshCount: 0,
      duplicateCount: 0,
      duplicates: [],
    };
  }
  const rows = batchImportMod.parseBatchCards(raw);
  const dedup = waveAMod.analyzeBatchCardsDedup(rows, getStore().list());
  return {
    ...base,
    totalUnique: dedup.totalUnique,
    internalDupCount: dedup.internalDupCount,
    freshCount: dedup.freshCount,
    duplicateCount: dedup.duplicateCount,
    duplicates: dedup.duplicates.slice(0, 200),
  };
}

async function handleProxyPoolReclaimPreview(args) {
  const s = getStore();
  const accounts = s.list();
  const usage = s.usageOverview();
  const poolItems = getProxyPool().list().items;
  const result = waveAMod.evaluateProxyReclaim(accounts, usage.accounts || {}, args || {});
  const loadBefore = waveAMod.summarizeProxyPoolLoad(accounts, poolItems);
  return {
    ...result,
    loadBefore,
  };
}

async function handleProxyPoolReclaimApply(args) {
  const s = getStore();
  const reqIds = Array.isArray(args?.accountIds) ? args.accountIds.filter(Boolean) : [];
  if (reqIds.length === 0) throw new Error("请至少勾选 1 个待回收代理的账号。");
  const idSet = new Set(reqIds);
  const fallbackMode = args?.fallbackMode === "direct" ? "direct" : "system";
  const allBefore = s.list();
  const poolItems = getProxyPool().list().items;
  const loadBefore = waveAMod.summarizeProxyPoolLoad(allBefore, poolItems);

  let unbound = 0;
  const touchedProxies = new Set();
  for (const acc of allBefore) {
    if (!idSet.has(acc.id)) continue;
    const isBound = acc.networkMode === "proxy" || Boolean(String(acc.proxyId || "").trim());
    if (!isBound) continue;
    if (acc.proxyId) touchedProxies.add(acc.proxyId);
    syncAccountCheckMetadata(acc.id, {
      networkMode: fallbackMode,
      proxyId: "",
      proxyLabel: "",
    });
    unbound += 1;
  }

  const allAfter = s.list();
  const loadAfter = waveAMod.summarizeProxyPoolLoad(allAfter, poolItems);
  floating?.pushState();
  return {
    unbound,
    proxiesTouched: touchedProxies.size,
    fallbackMode,
    loadBefore,
    loadAfter,
  };
}

async function handleMatchAccountList(args) {
  const text = String(args?.text || "");
  const emails = waveAMod.extractEmailsFromText(text);
  const result = waveAMod.matchEmailListAgainstAccounts(emails, getStore().list());
  return {
    ...result,
    emails,
  };
}

async function handleExtractEmailsFromFile(args) {
  let fileName = String(args?.fileName || "").trim();
  let buf = null;

  if (args?.base64) {
    buf = Buffer.from(String(args.base64), "base64");
    if (buf.length > 20 * 1024 * 1024) throw new Error("文件超过 20 MB，请拆分后再筛选。");
  } else if (args?.filePath) {
    const filePath = String(args.filePath).trim();
    buf = readFileSync(filePath);
    if (buf.length > 20 * 1024 * 1024) throw new Error("文件超过 20 MB，请拆分后再筛选。");
    fileName = fileName || path.basename(filePath);
  } else {
    const pick = await dialog.showOpenDialog(window || null, {
      title: "选择包含邮箱名单的文件（支持 Excel / CSV / TXT / JSON）",
      properties: ["openFile"],
      filters: [
        { name: "表格与文本名单", extensions: ["xlsx", "csv", "txt", "tsv", "json"] },
        { name: "所有文件", extensions: ["*"] },
      ],
    });
    if (pick.canceled || !pick.filePaths?.length) {
      return { canceled: true };
    }
    const picked = pick.filePaths[0];
    buf = readFileSync(picked);
    if (buf.length > 20 * 1024 * 1024) throw new Error("文件超过 20 MB，请拆分后再筛选。");
    fileName = path.basename(picked);
  }

  const emails = waveAMod.extractEmailsFromBuffer(buf, fileName);
  const result = waveAMod.matchEmailListAgainstAccounts(emails, getStore().list());
  return {
    canceled: false,
    fileName,
    emails,
    ...result,
  };
}

async function handleOpenDataDir() {
  const err = await shell.openPath(getStore().directory);
  if (err) throw new Error("无法打开数据目录：" + err);
  return { ok: true };
}

async function handleOpenProfileDir(args) {
  const s = getStore();
  const account = s.get(String(args?.id || ""));
  const profileDir = path.resolve(accountProfileDir(account));
  const profilesBase = path.resolve(s.profilesRoot());
  if (!profileDir.startsWith(profilesBase + path.sep)) {
    throw new Error("Profile 路径超出工作台目录范围。");
  }
  mkdirSync(profileDir, { recursive: true });
  const err = await shell.openPath(profileDir);
  if (err) throw new Error("无法打开 Profile 目录：" + err);
  return { path: profileDir };
}

async function handleCleanProfileCache(args) {
  const s = getStore();
  const account = s.get(String(args?.id || ""));
  return browser.cleanProfileCache(accountProfileDir(account));
}

async function handleExportAccountsCsv() {
  const text = getStore().exportAccountsCsv();
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "");
  return { text, filename: `accounts-backup-${stamp}.csv` };
}

async function handleAccountCopyBundle(args) {
  const accountId = String(args?.accountId || "");
  const includeRt = Boolean(args?.includeRt);
  if (!accountId) throw new Error("缺少账号标识。");
  const account = getStore().get(accountId);
  const sec = getSecretsVault().get(accountId);
  const rtRec = includeRt ? getVault().get(accountId) : null;
  if (includeRt && !rtRec?.refreshToken) {
    throw new Error("该账号尚未保存 RT，请先授权/导入 RT，或点「复制全套」复制不含 RT 的信息。");
  }
  const res = batchImportMod.formatAccountBundleLine(
    {
      email: account.email,
      password: sec?.password || "",
      totpSecret: sec?.totpSecret || "",
      recoveryEmail: account.recoveryEmail || "",
      refreshToken: includeRt ? (rtRec?.refreshToken || "") : "",
    },
    { includePassword: true, includeTotp: true, includeRecovery: true, includeRt },
  );
  return {
    text: res.line,
    fields: res.fields,
    hasRt: res.hasRt,
    email: account.email,
  };
}

async function handleExportAccountsBundle(args) {
  const s = getStore();
  const allAccounts = s.list();
  const byId = new Map(allAccounts.map((a) => [a.id, a]));
  let targets = allAccounts;
  if (Array.isArray(args?.accountIds) && args.accountIds.length > 0) {
    targets = args.accountIds.map((id) => byId.get(id)).filter(Boolean);
  }
  if (targets.length === 0) throw new Error("没有可导出的账号。");

  const secVault = getSecretsVault();
  const rtVault = getVault();
  const includePassword = args?.includePassword !== false;
  const includeTotp = args?.includeTotp !== false;
  const includeRecovery = args?.includeRecovery !== false;
  const includeRt = Boolean(args?.includeRt);
  const format = args?.format === "csv" ? "csv" : "txt";

  const entries = targets.map((account) => {
    let sec = null;
    try { sec = secVault.get(account.id); } catch { sec = null; }
    let rtRec = null;
    if (includeRt) {
      try { rtRec = rtVault.get(account.id); } catch { rtRec = null; }
    }
    return {
      account,
      email: account.email,
      password: sec?.password || "",
      totpSecret: sec?.totpSecret || "",
      recoveryEmail: account.recoveryEmail || "",
      refreshToken: rtRec?.refreshToken || "",
    };
  });

  const built = batchImportMod.buildAccountsExport(entries, {
    format,
    includePassword,
    includeTotp,
    includeRecovery,
    includeRt,
  });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "");
  const rtSuffix = includeRt ? "-with-rt" : "";
  const filename = format === "csv"
    ? `accounts-full${rtSuffix}-${stamp}.csv`
    : `accounts-cards${rtSuffix}-${stamp}.txt`;
  return { ...built, filename };
}

// ---------------------------------------------------------------- 安全凭据 / 2FA / 代理测试

async function handleSecretsStatus() {
  const status = getSecretsVault().listSummaries();
  const byId = new Set(getStore().list().map((a) => a.id));
  return {
    encrypted: status.encrypted,
    items: status.items.filter((item) => byId.has(item.accountId)),
    failures: status.failures.filter((item) => byId.has(item.accountId)),
  };
}

async function handleSecretsGet(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  getStore().get(accountId);
  const record = getSecretsVault().get(accountId);
  if (!record) {
    return {
      password: "",
      totpSecret: "",
      totpDigits: 6,
      totpPeriod: 30,
      totpAlgorithm: "SHA1",
      recoveryCodes: "",
      proxyUrl: "",
      totp: null,
      encrypted: cipher.available,
    };
  }
  let totp = null;
  if (record.totpSecret) {
    try {
      totp = secretsMod.generateTotp(record.totpSecret, {
        digits: record.totpDigits,
        period: record.totpPeriod,
        algorithm: record.totpAlgorithm,
      });
    } catch {
      totp = null;
    }
  }
  return { ...record, totp, encrypted: cipher.available };
}

async function handleTotpCode(args) {
  const parsed = secretsMod.parseTotpInput(args?.secret || "");
  if (!parsed.secret) return { code: "", remaining: 0, period: 30, secret: "" };
  const result = secretsMod.generateTotp(parsed.secret, {
    digits: args?.digits || parsed.digits,
    period: args?.period || parsed.period,
    algorithm: args?.algorithm || parsed.algorithm,
  });
  return { ...result, secret: parsed.secret };
}

async function handleTotpForAccount(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const account = getStore().get(accountId);
  const record = getSecretsVault().get(accountId);
  if (!record?.totpSecret) {
    throw new Error("该账号尚未保存 2FA 密钥，请先在「详情」或批量导入中填写。");
  }
  const result = secretsMod.generateTotp(record.totpSecret, {
    digits: record.totpDigits,
    period: record.totpPeriod,
    algorithm: record.totpAlgorithm,
  });
  return { ...result, email: account.email };
}

function getFloatingPayload(accountId) {
  const s = getStore();
  const account = s.list().find((a) => a.id === accountId);
  if (!account) return null;

  let sec = null;
  try { sec = getSecretsVault().get(account.id); } catch { sec = null; }
  let totp = null;
  if (sec?.totpSecret) {
    try {
      totp = secretsMod.generateTotp(sec.totpSecret, {
        digits: sec.totpDigits,
        period: sec.totpPeriod,
        algorithm: sec.totpAlgorithm,
      });
    } catch { totp = null; }
  }

  let rtRec = null;
  try { rtRec = getVault().get(account.id); } catch { rtRec = null; }
  const rtHasToken = Boolean(rtRec && rtRec.refreshToken);
  const rtAuthorized = Boolean(rtHasToken && !rtRec.lastError);
  const running = browser.isProfileRunning(accountProfileDir(account));
  const oauthPending = Boolean(activeOAuth && activeOAuthAccountId === account.id);
  const afState = autofill ? autofill.getAutoFillState() : { active: false, accountId: "", lastMessage: "" };
  const autofillActive = Boolean(afState.active && afState.accountId === account.id);

  const cfg = getSettingsStore().get();

  return {
    accountId: account.id,
    email: account.email,
    name: account.name || "",
    theme: cfg.theme || "cobalt",
    customAccent: cfg.customAccent || "",
    uiLanguage: cfg.uiLanguage || "zh-CN",
    minimalMode: Boolean(cfg.minimalMode),
    recoveryEmail: account.recoveryEmail || "",
    profileColor: account.profileColor || "",
    region: account.region || "",
    networkMode: account.networkMode || "system",
    browserEngine: account.browserEngine || "chrome",
    proxyDisplay: sec?.proxyUrl ? secretsMod.maskProxyUrl(sec.proxyUrl) : (account.proxyLabel || ""),
    running,
    rtAuthorized,
    rtHasToken,
    rtLastError: rtRec?.lastError || "",
    antigravityState: account.antigravityState || "unknown",
    consoleVerified: account.consoleVerified || "unknown",
    verifyPassCount: Number(account.verifyPassCount) || 0,
    verifyRound: storeMod.resolveVerifyRound(account),
    ageStatus: account.ageStatus || "unknown",
    tags: Array.isArray(account.tags) ? account.tags : [],
    checkStatus: rtRec?.checkStatus || "",
    pingStatus: rtRec?.pingStatus || "",
    tierLabel: rtRec?.tierLabel || "",
    ineligibleCode: rtRec?.ineligibleCode || "",
    validationRequired: Boolean(rtRec?.validationRequired),
    oauthPending,
    autofillActive,
    autofillMessage: autofillActive ? afState.lastMessage : "",
    password: sec?.password || "",
    totpSecret: sec?.totpSecret || "",
    totpDigits: sec?.totpDigits || 6,
    totpPeriod: sec?.totpPeriod || 30,
    totpAlgorithm: sec?.totpAlgorithm || "SHA1",
    totp,
    fivesim: getFiveSimStore().getPublic(),
  };
}

function getAutofillCredentials(accountId) {
  const s = getStore();
  const account = s.list().find((a) => a.id === accountId);
  if (!account) return null;
  let sec = null;
  try { sec = getSecretsVault().get(account.id); } catch { sec = null; }
  return {
    accountId: account.id,
    email: account.email || "",
    password: sec?.password || "",
    recoveryEmail: account.recoveryEmail || "",
    hasTotp: Boolean(sec?.totpSecret),
    generateFreshTotp: () => {
      if (!sec?.totpSecret) throw new Error("该账号尚未保存 2FA 密钥。");
      return secretsMod.generateTotp(sec.totpSecret, {
        digits: sec.totpDigits,
        period: sec.totpPeriod,
        algorithm: sec.totpAlgorithm,
      });
    },
  };
}

async function handleFloatingOpen(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const account = getStore().get(accountId);
  if (!floating) throw new Error("浮窗控制器尚未就绪。");
  return floating.openForAccount(account.id, { focus: args?.focus !== false });
}

async function handleFloatingClose() {
  return floating ? floating.close() : { closed: true };
}

async function handleDetectLocalProxies() {
  return proxyBridge.detectLocalProxies();
}

async function handleTestProxy(args) {
  const mode = String(args?.networkMode || "system");
  let rawProxy = String(args?.proxyUrl || "").trim();
  if (mode === "proxy" && !rawProxy && args?.proxyId) {
    const entry = getProxyPool().getSecret(String(args.proxyId));
    if (entry?.proxyUrl) rawProxy = entry.proxyUrl;
  }
  const proxyUrl = mode === "proxy" ? secretsMod.normalizeProxyUrl(rawProxy) : "";
  if (mode === "proxy" && !proxyUrl) {
    throw new Error("请先填写或选择一个代理地址。");
  }
  const doFetch = await createTransport(mode, proxyUrl);
  const started = Date.now();
  const response = await doFetch("https://www.cloudflare.com/cdn-cgi/trace", {
    headers: { "user-agent": "curl/8.0" },
    signal: AbortSignal.timeout(15000),
  });
  const latencyMs = Date.now() - started;
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`代理探测失败（HTTP ${response.status}）`);
  }
  const fields = {};
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx > 0) fields[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return {
    ok: true,
    ip: fields.ip || "",
    loc: fields.loc || "",
    colo: fields.colo || "",
    latencyMs,
  };
}

// ---------------------------------------------------------------- RT 凭据与额度

function labelFromClientId(clientId) {
  const known = rt.KNOWN_CLIENTS.find((client) => client.clientId === clientId);
  return known ? known.label : "custom";
}

function buildRecord(candidate, account, previous) {
  const clientId = candidate.clientId || "";
  const clientLabel = candidate.clientLabel
    || (clientId ? labelFromClientId(clientId) : "antigravity");
  const known = rt.clientByLabel(clientLabel);
  const sameToken = Boolean(previous && previous.refreshToken === candidate.refreshToken);
  return {
    email: candidate.email || account.email,
    refreshToken: candidate.refreshToken,
    clientLabel,
    clientId: candidate.clientId || known?.clientId || "",
    clientSecret: candidate.clientSecret || known?.clientSecret || "",
    scope: candidate.scope || previous?.scope || rt.DEFAULT_SCOPE,
    savedAt: new Date().toISOString(),
    obtainedAt: candidate.obtainedAt || previous?.obtainedAt || "",
    accessToken: sameToken ? previous.accessToken || "" : "",
    expiresAt: sameToken ? previous.expiresAt || "" : "",
    lastRefreshAt: previous?.lastRefreshAt || "",
    quotaCheckedAt: previous?.quotaCheckedAt || "",
    projectId: candidate.projectId || previous?.projectId || "",
    lastError: "",
    lastErrorAt: "",
  };
}

function accountMaps() {
  const accounts = getStore().list();
  const byEmail = new Map();
  const byCanonicalEmail = new Map();
  const byId = new Map();
  for (const acc of accounts) {
    byEmail.set(acc.email.toLowerCase(), acc);
    byCanonicalEmail.set(storeMod.canonicalEmailKey(acc.email), acc);
    byId.set(acc.id, acc);
  }
  return { byEmail, byCanonicalEmail, byId };
}

async function rtStatus() {
  const status = getVault().list();
  const { byId } = accountMaps();
  return {
    encrypted: status.encrypted,
    items: status.items.filter((item) => byId.has(item.accountId)),
    failures: status.failures.filter((item) => byId.has(item.accountId)),
  };
}

async function rtImport(args) {
  const text = String(args?.text || "");
  const accountId = args?.accountId || "";
  const autoCreate = Boolean(args?.autoCreate);
  const verifyIdentity = Boolean(args?.verifyIdentity);
  const candidates = rt.parseCandidates(text);
  // 若默认 OAuth 客户端尚未配置，且导入文本/JSON 中携带了完整 client_id + client_secret，自动顺手吸取加密入库
  if (oauthClientStore && !rt.getDefaultClientSummary().configured) {
    const withClient = candidates.find((c) => c.clientId && c.clientSecret);
    if (withClient) {
      try {
        const savedClient = oauthClientStore.save({
          clientId: withClient.clientId,
          clientSecret: withClient.clientSecret,
        });
        rt.setDefaultClientCredentials(savedClient);
      } catch { /* non-fatal */ }
    }
  }
  const { byEmail, byCanonicalEmail, byId } = accountMaps();
  const vaultHandle = getVault();
  const s = getStore();
  const saved = [];
  const createdAccounts = [];
  const unmatched = [];
  const mismatched = [];
  const invalid = [];
  const toWrite = [];
  const target = accountId ? byId.get(accountId) : null;

  const ensureAccountForEmail = (emailStr) => {
    const clean = String(emailStr || "").trim().toLowerCase();
    if (!clean) return null;
    let acc = byEmail.get(clean) || byCanonicalEmail.get(storeMod.canonicalEmailKey(clean)) || null;
    if (!acc && autoCreate) {
      try {
        const ensured = s.ensureByEmail(clean);
        acc = ensured.account;
        byEmail.set(acc.email.toLowerCase(), acc);
        byCanonicalEmail.set(storeMod.canonicalEmailKey(acc.email), acc);
        byId.set(acc.id, acc);
        if (ensured.created) createdAccounts.push(acc.email);
      } catch {
        acc = null;
      }
    }
    return acc;
  };

  if (verifyIdentity) {
    // 联网核验每条 RT 的真实归属 Google 邮箱（4 路并发，0 Token 纯 userinfo 校验，防张冠李戴）
    const results = new Array(candidates.length);
    let cursor = 0;
    const workerCount = Math.min(4, candidates.length);
    const worker = async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= candidates.length) break;
        const candidate = candidates[idx];
        if (target && idx > 0) {
          results[idx] = { kind: "unmatched", candidate, reason: "已绑定到指定账号，本条忽略" };
          continue;
        }
        const preAccount = target
          || (candidate.email ? (byEmail.get(candidate.email) || byCanonicalEmail.get(storeMod.canonicalEmailKey(candidate.email)) || null) : null);
        const probeRec = buildRecord(candidate, preAccount || { email: candidate.email || "" }, preAccount ? vaultHandle.get(preAccount.id) : null);
        if (!probeRec.clientSecret) {
          results[idx] = { kind: "invalid", candidate, error: "缺少 client_secret，无法联网核验该 RT。" };
          continue;
        }
        try {
          const doFetch = preAccount
            ? await transportForAccount(preAccount.id)
            : await createTransport("system", "");
          const verified = await rt.verifyRefreshTokenIdentity(probeRec, doFetch);
          results[idx] = { kind: "verified", candidate, probeRec, verified };
        } catch (err) {
          results[idx] = { kind: "invalid", candidate, error: String(err.message || err), code: err?.code || "" };
        }
      }
    };
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (!r) continue;
      if (r.kind === "unmatched") {
        unmatched.push({
          email: r.candidate.email || "",
          maskedToken: rt.maskToken(r.candidate.refreshToken),
          reason: r.reason,
        });
        continue;
      }
      if (r.kind === "invalid") {
        invalid.push({
          email: r.candidate.email || "",
          maskedToken: rt.maskToken(r.candidate.refreshToken),
          error: r.error,
          code: r.code || "",
        });
        continue;
      }
      const realEmail = r.verified.email;
      const declaredEmail = target ? target.email : (r.candidate.email || "");
      const hasConflict = Boolean(
        declaredEmail && storeMod.canonicalEmailKey(declaredEmail) !== storeMod.canonicalEmailKey(realEmail),
      );
      if (hasConflict) {
        const realExisting = byEmail.get(realEmail) || byCanonicalEmail.get(storeMod.canonicalEmailKey(realEmail)) || null;
        const targetAcc = target || byEmail.get(declaredEmail) || byCanonicalEmail.get(storeMod.canonicalEmailKey(declaredEmail)) || null;
        mismatched.push({
          declaredEmail,
          targetAccountId: targetAcc?.id || "",
          realEmail,
          matchedRealAccountId: realExisting?.id || "",
          refreshToken: r.candidate.refreshToken,
          maskedToken: rt.maskToken(r.candidate.refreshToken),
          clientLabel: r.probeRec.clientLabel || "antigravity",
          clientId: r.probeRec.clientId || "",
          clientSecret: r.probeRec.clientSecret || "",
          reason: `RT 实际属于 ${realEmail}，与目标账号 ${declaredEmail} 不一致（已拦截）`,
        });
        continue;
      }

      // 裸 RT（无声明邮箱）按实测 realEmail 自动匹配/新建账号；有声明邮箱且核验一致则正常绑定
      const account = target || ensureAccountForEmail(realEmail);
      if (!account) {
        unmatched.push({
          email: realEmail,
          maskedToken: rt.maskToken(r.candidate.refreshToken),
          reason: `核验归属 ${realEmail}，但工作台尚未添加该账号`,
        });
        continue;
      }
      const previous = vaultHandle.get(account.id);
      const nowIso = new Date().toISOString();
      const record = {
        ...buildRecord(r.candidate, account, previous),
        accountEmail: realEmail,
        accessToken: r.verified.accessToken,
        expiresAt: r.verified.expiresAt,
        scope: r.verified.scope || r.probeRec.scope,
        lastRefreshAt: nowIso,
        lastError: "",
        lastErrorAt: "",
      };
      toWrite.push({ accountId: account.id, record });
      saved.push({ accountId: account.id, email: account.email, verifiedEmail: realEmail });
    }
  } else {
    for (const [index, candidate] of candidates.entries()) {
      let account = null;
      if (target) {
        if (index === 0) account = target;
      } else if (candidate.email) {
        account = ensureAccountForEmail(candidate.email);
      }

      if (!account) {
        unmatched.push({
          email: candidate.email || "",
          maskedToken: rt.maskToken(candidate.refreshToken),
          reason: target ? "已绑定到指定账号，本条忽略" : "工作台里没有这个邮箱",
        });
        continue;
      }

      const previous = vaultHandle.get(account.id);
      const record = buildRecord(candidate, account, previous);
      toWrite.push({ accountId: account.id, record });
      saved.push({ accountId: account.id, email: account.email });
    }
  }

  if (toWrite.length > 0) {
    vaultHandle.putMany(toWrite);
    for (const entry of toWrite) {
      try {
        const cur = s.get(entry.accountId);
        if (cur.authorization !== "authorized") {
          syncAccountCheckMetadata(entry.accountId, { authorization: "authorized" });
        }
      } catch { /* ignore */ }
    }
  }
  floating?.pushState();

  return { saved, createdAccounts, unmatched, mismatched, invalid, parsed: candidates.length };
}

async function rtVerifyToken(args) {
  const accountId = String(args?.accountId || "").trim();
  const clientLabel = String(args?.clientLabel || "antigravity");
  const known = rt.clientByLabel(clientLabel);
  const candidate = rt.candidateFromManual({
    email: String(args?.email || ""),
    refreshToken: args?.refreshToken,
    clientId: args?.clientId || known?.clientId || "",
    clientSecret: args?.clientSecret || known?.clientSecret || "",
    scope: args?.scope || "",
  });
  candidate.clientLabel = clientLabel;
  if (!candidate.clientSecret) {
    throw new Error("缺少 client_secret，无法联网核验该 RT。");
  }
  const doFetch = accountId
    ? await transportForAccount(accountId)
    : await createTransport("system", "");
  const verified = await rt.verifyRefreshTokenIdentity(candidate, doFetch);
  let targetEmail = String(args?.email || "").trim().toLowerCase();
  if (accountId && !targetEmail) {
    try { targetEmail = getStore().get(accountId).email; } catch { /* ignore */ }
  }
  const { byCanonicalEmail } = accountMaps();
  const realAcc = byCanonicalEmail.get(storeMod.canonicalEmailKey(verified.email)) || null;
  const matched = !targetEmail || storeMod.canonicalEmailKey(targetEmail) === storeMod.canonicalEmailKey(verified.email);
  return {
    ok: true,
    realEmail: verified.email,
    verified: verified.verified,
    name: verified.name || "",
    targetEmail,
    matched,
    matchedRealAccountId: realAcc?.id || "",
  };
}

async function rtSave(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const s = getStore();
  const account = s.get(accountId);

  const clientLabel = String(args?.clientLabel || "antigravity");
  const known = rt.clientByLabel(clientLabel);
  const candidate = rt.candidateFromManual({
    email: args?.email || account.email,
    refreshToken: args?.refreshToken,
    clientId: args?.clientId || known?.clientId || "",
    clientSecret: args?.clientSecret || known?.clientSecret || "",
    scope: args?.scope || "",
  });
  candidate.clientLabel = clientLabel;
  if (clientLabel === "custom" && !candidate.clientId) {
    throw new Error("自定义客户端需要填写 client_id。");
  }

  const vaultHandle = getVault();
  let record = buildRecord(candidate, account, vaultHandle.get(accountId));
  if (!record.clientSecret) {
    throw new Error("缺少 client_secret，无法用这条令牌刷新。");
  }

  let verifiedEmail = "";
  if (args?.verifyIdentity && !args?.forceSave) {
    const doFetch = await transportForAccount(accountId);
    const verified = await rt.verifyRefreshTokenIdentity(record, doFetch);
    verifiedEmail = verified.email;
    if (storeMod.canonicalEmailKey(verifiedEmail) !== storeMod.canonicalEmailKey(account.email)) {
      const { byCanonicalEmail } = accountMaps();
      const realAcc = byCanonicalEmail.get(storeMod.canonicalEmailKey(verifiedEmail)) || null;
      return {
        saved: false,
        mismatch: true,
        targetAccountId: account.id,
        targetEmail: account.email,
        realEmail: verifiedEmail,
        matchedRealAccountId: realAcc?.id || "",
        refreshToken: candidate.refreshToken,
        clientLabel,
        clientId: candidate.clientId,
        clientSecret: candidate.clientSecret,
      };
    }
    const nowIso = new Date().toISOString();
    record = {
      ...record,
      accountEmail: verifiedEmail,
      accessToken: verified.accessToken,
      expiresAt: verified.expiresAt,
      scope: verified.scope || record.scope,
      lastRefreshAt: nowIso,
      lastError: "",
      lastErrorAt: "",
    };
  }

  vaultHandle.put(accountId, record);
  if (account.authorization !== "authorized") {
    syncAccountCheckMetadata(accountId, { authorization: "authorized" });
  }
  floating?.pushState();
  return { saved: true, mismatch: false, summary: vaultHandle.summary(accountId, record), email: account.email, verifiedEmail };
}

async function rtDelete(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const removed = getVault().remove(accountId);
  floating?.pushState();
  return { removed };
}

async function rtGetSecret(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const account = getStore().get(accountId);
  const record = getVault().get(accountId);
  if (!record || !record.refreshToken) {
    throw new Error("该账号还没有保存 RT。");
  }
  return {
    refreshToken: record.refreshToken,
    email: account.email,
    clientLabel: record.clientLabel || "antigravity",
  };
}

async function rtEnsureToken(accountId, fetchImpl) {
  const vaultHandle = getVault();
  const record = vaultHandle.get(accountId);
  if (!record) throw new Error("这个账号还没有保存 RT。先导入或手填一条刷新令牌。");

  const stillValid = record.accessToken && record.expiresAt
    && Date.parse(record.expiresAt) > Date.now() + 60000;
  if (stillValid) return { record, refreshed: false };

  try {
    const token = await rt.refreshAccessToken(record, fetchImpl);
    const next = {
      ...record,
      accessToken: token.accessToken,
      expiresAt: token.expiresAt,
      scope: token.scope || record.scope,
      idToken: token.idToken || record.idToken || "",
      lastRefreshAt: new Date().toISOString(),
      lastError: "",
      lastErrorAt: "",
    };
    vaultHandle.put(accountId, next);
    return { record: next, refreshed: true };
  } catch (error) {
    vaultHandle.put(accountId, {
      ...record,
      accessToken: "",
      expiresAt: "",
      lastError: String(error.message || error),
      lastErrorAt: new Date().toISOString(),
    });
    throw error;
  }
}

async function rtRefresh(args) {
  const accountId = String(args?.accountId || "");
  const doFetch = await transportForAccount(accountId);
  const { record, refreshed } = await rtEnsureToken(accountId, doFetch);
  let identity = null;
  let identityError = "";
  try {
    identity = await rt.fetchIdentity(record.accessToken, doFetch);
  } catch (error) {
    identityError = String(error.message || error);
  }

  const vaultHandle = getVault();
  const next = identity?.email ? { ...record, accountEmail: identity.email } : record;
  if (next !== record) vaultHandle.put(accountId, next);
  return {
    refreshed,
    summary: vaultHandle.summary(accountId, next),
    identityEmail: identity?.email || "",
    identityVerified: identity ? identity.verified : null,
    identityError,
  };
}

function localDateIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function syncAccountCheckMetadata(accountId, patch) {
  const s = getStore();
  const acc = s.get(accountId);
  const nextDraft = { ...acc };
  delete nextDraft.id;
  delete nextDraft.lastOpenedAt;
  delete nextDraft.rowOrder;
  for (const key of [
    "antigravityState", "antigravityCheckedOn", "authorization",
    "consoleVerified", "consoleVerifiedAt", "verifyPassCount",
    "region", "termsEffectiveDate", "ageStatus", "paymentProfileStatus", "accountGroup", "checkedOn",
    "networkMode", "proxyId", "proxyLabel", "exitRegion",
    "familyGroupId", "familyGroupName", "familyRole", "familySlot",
    "tags",
  ]) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) {
      nextDraft[key] = patch[key];
    }
  }
  if (patch.subscription && !acc.subscription) nextDraft.subscription = patch.subscription;
  try { s.save(nextDraft, accountId); } catch { /* ignore */ }
  // 账号验证通过变为 available 后，自动卸载/关闭该账号当前会话中的外部验证扩展，防止常驻污染
  if (patch.antigravityState === "available" && verifyController?.disableExtension) {
    Promise.resolve(verifyController.disableExtension(accountId)).catch(() => { /* ignore */ });
  }
}

async function rtCheck(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const doFetch = await transportForAccount(accountId);
  const vaultHandle = getVault();
  const s = getStore();

  let record;
  try {
    const ensured = await rtEnsureToken(accountId, doFetch);
    record = ensured.record;
  } catch (error) {
    const existing = vaultHandle.get(accountId);
    if (existing) {
      vaultHandle.put(accountId, {
        ...existing,
        checkStatus: "token_invalid",
        checkedAt: new Date().toISOString(),
        lastError: String(error.message || error),
        lastErrorAt: new Date().toISOString(),
      });
    }
    floating?.pushState();
    throw error;
  }

  const livePing = args?.livePing !== false;
  const check = await rt.checkAntigravityAccount(record, record.accessToken, doFetch, { livePing });
  const written = [];
  const failures = [];
  for (const group of check.groups || []) {
    if (group.fivePercent == null && group.weekPercent == null) continue;
    try {
      s.saveUsage(accountId, {
        kind: "quota",
        source: "rt_sync",
        observedAt: check.checkedAt,
        group: group.group,
        fivePercent: group.fivePercent == null ? "" : String(group.fivePercent),
        fiveReset: group.fiveReset || "",
        weekPercent: group.weekPercent == null ? "" : String(group.weekPercent),
        weekReset: group.weekReset || "",
      });
      written.push(group.group);
    } catch (error) {
      failures.push({ group: group.group, error: String(error.message || error) });
    }
  }

  const prevAcc = s.get(accountId);
  const prevState = prevAcc?.antigravityState || "unknown";
  const prevPassCount = Math.max(0, Math.floor(Number(prevAcc?.verifyPassCount) || 0));
  const isHealthy = check.checkStatus === "available";
  const updated = {
    ...record,
    projectId: check.projectId || record.projectId || "",
    checkStatus: check.checkStatus,
    tierLabel: check.tierLabel || record.tierLabel || "",
    tierId: check.tierId || record.tierId || "",
    validationRequired: Boolean(check.validationRequired),
    validationUrl: check.validationUrl || "",
    ineligibleCode: check.ineligibleCode || "",
    ineligibleMessage: check.ineligibleMessage || "",
    checkedAt: check.checkedAt,
    quotaCheckedAt: written.length > 0 ? check.checkedAt : (record.quotaCheckedAt || ""),
    pingStatus: check.pingStatus || "",
    pingModel: check.pingModel || "",
    pingLatencyMs: Number(check.pingLatencyMs) || 0,
    pingReason: check.pingReason || "",
    pingCheckedAt: check.pingCheckedAt || "",
    hasFullQuota: Boolean(check.hasFullQuota),
    quotaKind: check.quotaKind || "",
    lastError: isHealthy ? "" : (check.summaryError || ""),
    lastErrorAt: isHealthy ? "" : check.checkedAt,
  };
  vaultHandle.put(accountId, updated);

  const metaPatch = {
    antigravityState: check.antigravityState,
    antigravityCheckedOn: localDateIso(),
    authorization: "authorized",
    subscription: check.subscriptionName || "",
  };
  if (check.ineligibleCode === "UNDER_AGE") {
    metaPatch.ageStatus = "needs_verification";
  }
  if (check.antigravityState === "available") {
    // 仅当拿到完整额度（Claude/GPT 组或 5h 桶）才确认已过验证并推进轮次；
    // 未过一验的新号若仅拿到基础 Gemini 周额度，不误记为已过一验
    if (check.hasFullQuota) {
      metaPatch.consoleVerified = "verified";
      if (!prevAcc?.consoleVerifiedAt) metaPatch.consoleVerifiedAt = check.checkedAt;
      if (prevState === "needs_verification") {
        metaPatch.verifyPassCount = Math.min(99, Math.max(1, prevPassCount + 1));
      } else if (prevPassCount === 0) {
        metaPatch.verifyPassCount = 1;
      }
    }
    try {
      const curTags = Array.isArray(prevAcc.tags) ? prevAcc.tags : [];
      const cleaned = curTags.filter((t) => t !== "无法降级" && t !== "人脸");
      if (cleaned.length !== curTags.length) metaPatch.tags = cleaned;
    } catch { /* ignore */ }
  }
  syncAccountCheckMetadata(accountId, metaPatch);

  floating?.pushState();
  return {
    ...check,
    written,
    failures,
    summary: vaultHandle.summary(accountId, updated),
  };
}

async function handleOpenValidationUrl(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const s = getStore();
  const account = s.get(accountId);
  const rec = getVault().get(accountId);
  const targetUrl = String(rec?.validationUrl || "").trim();
  if (!targetUrl) {
    throw new Error("该账号暂无缓存的 Google 验证链接，请先点「⚡ 测 RT」检测，或直接点「验证」进入 Cloud Console。");
  }

  let bridgeProxyUrl = "";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (!proxyUrl) {
      throw new Error("该账号已设为「独立代理」，但尚未保存代理地址。");
    }
    const bridge = await proxyManager.ensureBridge(proxyUrl);
    bridgeProxyUrl = bridge.localUrl;
  }

  browser.launchProfile(accountProfileDir(account), account, {
    ...getBrowserEnvOptions(account),
    networkMode: account.networkMode,
    bridgeProxyUrl,
    launchUrl: targetUrl,
  });
  s.recordLaunch(account.id);
  if (args?.openFloating && floating) {
    try { floating.openForAccount(account.id, { focus: false }); } catch { /* ignore */ }
  }
  return { opened: true, url: targetUrl };
}

async function rtQuota(args) {
  const res = await rtCheck(args);
  if (!res.quotaOk) {
    throw new Error(res.summaryError || "当前无法拉取额度（可能尚未通过反重力验证）。");
  }
  return {
    host: res.host,
    observedAt: res.checkedAt,
    groups: res.groups,
    written: res.written,
    failures: res.failures,
    project: res.projectId || "",
    summary: res.summary,
  };
}

/**
 * 0-Token 轻量一键探测额度（专供额度列小刷新按钮与 8 分钟自动刷新使用，不触发 generateContent 对话）。
 */
async function rtQuotaQuick(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const vaultHandle = getVault();
  const s = getStore();
  const doFetch = await transportForAccount(accountId);
  const { record } = await rtEnsureToken(accountId, doFetch);
  const fetched = await rt.fetchQuota(record, record.accessToken, doFetch);
  const observedAt = new Date().toISOString();

  const written = [];
  const failures = [];
  for (const group of fetched.groups || []) {
    try {
      s.saveUsage(accountId, {
        kind: "quota",
        source: "rt_sync",
        observedAt,
        group: group.group,
        fivePercent: group.fivePercent == null ? "" : String(group.fivePercent),
        fiveReset: group.fiveReset || "",
        weekPercent: group.weekPercent == null ? "" : String(group.weekPercent),
        weekReset: group.weekReset || "",
      });
      written.push(group.group);
    } catch (err) {
      failures.push({ group: group.group, error: String(err?.message || err) });
    }
  }

  const quotaInfo = rt.classifyQuotaCompleteness(fetched.groups || []);
  const updated = {
    ...record,
    projectId: fetched.project || record.projectId || "",
    quotaCheckedAt: observedAt,
    hasFullQuota: quotaInfo.hasFullQuota,
    quotaKind: quotaInfo.quotaKind,
  };
  vaultHandle.put(accountId, updated);
  if (quotaInfo.hasFullQuota) {
    try {
      const curAcc = s.get(accountId);
      if (curAcc.antigravityState === "available" && (Number(curAcc.verifyPassCount) || 0) === 0) {
        syncAccountCheckMetadata(accountId, {
          consoleVerified: "verified",
          consoleVerifiedAt: curAcc.consoleVerifiedAt || observedAt,
          verifyPassCount: 1,
        });
      }
    } catch { /* ignore */ }
  }
  return {
    host: fetched.host,
    observedAt,
    groups: fetched.groups,
    written,
    failures,
    project: updated.projectId,
    summary: vaultHandle.summary(accountId, updated),
  };
}

// ---------------------------------------------------------------- v0.10.0 自动定时刷新额度（默认 8 分钟）

function emitAutoQuotaStatus() {
  if (window && !window.isDestroyed()) {
    try {
      window.webContents.send("account-workspace:auto-quota-status", { ...autoQuotaState });
    } catch { /* ignore */ }
  }
}

function scheduleNextAutoQuota(delayOverrideMs = 0) {
  if (autoQuotaTimer) {
    clearTimeout(autoQuotaTimer);
    autoQuotaTimer = null;
  }
  const cfg = getSettingsStore().get();
  autoQuotaState.enabled = cfg.autoQuotaEnabled !== false;
  autoQuotaState.intervalMin = Math.max(2, Math.min(120, Number(cfg.autoQuotaIntervalMin) || 8));
  if (!autoQuotaState.enabled) {
    autoQuotaState.nextRunAt = "";
    emitAutoQuotaStatus();
    return;
  }
  const waitMs = delayOverrideMs > 0 ? delayOverrideMs : autoQuotaState.intervalMin * 60 * 1000;
  autoQuotaState.nextRunAt = new Date(Date.now() + waitMs).toISOString();
  autoQuotaTimer = setTimeout(() => {
    autoQuotaTimer = null;
    runAutoQuotaSweep({ manual: false }).catch(() => {});
  }, waitMs);
  emitAutoQuotaStatus();
}

async function runAutoQuotaSweep({ manual = false } = {}) {
  if (autoQuotaState.running) {
    return { ...autoQuotaState, busy: true };
  }
  // 正在跑批量测 RT 或后台自动授权时顺延，避免并发撞车
  if (!manual && (batchActive || autoOAuth?.getState()?.running)) {
    scheduleNextAutoQuota(60 * 1000);
    return { ...autoQuotaState, deferred: true };
  }

  const s = getStore();
  const vaultList = getVault().list();
  const rtById = new Map(vaultList.items.map((x) => [x.accountId, x]));
  const targets = s.list().filter((acc) => {
    const rtItem = rtById.get(acc.id);
    if (!rtItem) return false;
    if (acc.antigravityState === "restricted") return false;
    if (rtItem.ineligibleCode === "UNSUPPORTED_LOCATION") return false;
    return true;
  });

  if (targets.length === 0) {
    autoQuotaState.lastRunAt = new Date().toISOString();
    autoQuotaState.lastOkCount = 0;
    autoQuotaState.lastFailCount = 0;
    autoQuotaState.lastSkippedCount = 0;
    scheduleNextAutoQuota();
    return { ...autoQuotaState };
  }

  autoQuotaState.running = true;
  autoQuotaState.currentDone = 0;
  autoQuotaState.currentTotal = targets.length;
  emitAutoQuotaStatus();

  let okCount = 0;
  let failCount = 0;
  let cursor = 0;
  const concurrency = Math.min(6, targets.length);
  const paceByExitIp = createPerKeyPacer(350);
  const vaultHandle = getVault();
  vaultHandle.beginBatch();

  const worker = async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= targets.length) break;
      if (!manual && !autoQuotaState.enabled) break;
      const acc = targets[idx];
      await paceByExitIp(exitIpBucketKey(acc));
      try {
        await rtQuotaQuick({ accountId: acc.id });
        okCount += 1;
      } catch {
        failCount += 1;
      }
      autoQuotaState.currentDone += 1;
      emitAutoQuotaStatus();
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  } finally {
    vaultHandle.endBatch();
    autoQuotaState.running = false;
    autoQuotaState.lastRunAt = new Date().toISOString();
    autoQuotaState.lastOkCount = okCount;
    autoQuotaState.lastFailCount = failCount;
    autoQuotaState.lastSkippedCount = Math.max(0, vaultList.items.length - targets.length);
    if (window && !window.isDestroyed()) {
      try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
    }
    scheduleNextAutoQuota();
  }
  return { ...autoQuotaState };
}

// ---------------------------------------------------------------- v0.10.0 AGY JSON / 代理导出、封号清理与家庭组管理

async function handleAccountCopyProxy(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const account = getStore().get(accountId);
  const { proxyUrl } = resolveEffectiveProxy(account);
  if (!proxyUrl) {
    throw new Error("该账号当前未绑定独立代理（正跟随本机代理或直连）。");
  }
  const convert = args?.convertProxySellerToSocks5 != null
    ? Boolean(args.convertProxySellerToSocks5)
    : Boolean(getSettingsStore().get().preferSocks5Export);
  const formatted = batchImportMod.formatProxyForExport(proxyUrl, { convertProxySellerToSocks5: convert });
  return {
    value: formatted,
    convertedToSocks5: formatted.startsWith("socks5://") && !proxyUrl.startsWith("socks5://"),
    email: account.email,
  };
}

async function handleProxyPoolCopy(args) {
  const id = String(args?.id || "");
  if (!id) throw new Error("缺少代理条目 ID。");
  const item = getProxyPool().getSecret(id);
  if (!item?.proxyUrl) throw new Error("未找到该代理条目或代理地址为空。");
  const convert = args?.convertProxySellerToSocks5 != null
    ? Boolean(args.convertProxySellerToSocks5)
    : Boolean(getSettingsStore().get().preferSocks5Export);
  const formatted = batchImportMod.formatProxyForExport(item.proxyUrl, { convertProxySellerToSocks5: convert });
  return {
    value: formatted,
    name: item.name,
    convertedToSocks5: formatted.startsWith("socks5://") && !item.proxyUrl.startsWith("socks5://"),
  };
}

async function handleExportAgyBatchJson(args) {
  const s = getStore();
  const allAccounts = s.list();
  const byId = new Map(allAccounts.map((a) => [a.id, a]));
  const targets = Array.isArray(args?.accountIds) && args.accountIds.length > 0
    ? args.accountIds.map((id) => byId.get(id)).filter(Boolean)
    : allAccounts;
  const rtVault = getVault();
  const pool = getProxyPool();
  const usedHostMap = pool.getAgyUsedHostMap();
  const forbidReusedHost = args?.forbidReusedHost !== false;
  const allowSameAccountReexport = args?.allowSameAccountReexport !== false;
  const autoSwapUnusedProxy = Boolean(args?.autoSwapUnusedProxy);
  const onlyAvailable = Boolean(args?.onlyAvailable);
  const markProxyUsed = args?.markProxyUsed !== false;

  // 若启用「冲突/无代理时自动替补未导过 AGY 的节点」，预计算负载排序后的未用节点池
  let unusedPoolQueue = [];
  if (autoSwapUnusedProxy) {
    const poolItems = pool.list().items;
    const loadMap = new Map(poolItems.map((p) => [p.id, 0]));
    for (const acc of allAccounts) {
      if (acc.networkMode === "proxy" && acc.proxyId && loadMap.has(acc.proxyId)) {
        loadMap.set(acc.proxyId, loadMap.get(acc.proxyId) + 1);
      }
    }
    unusedPoolQueue = poolItems
      .filter((p) => !p.agyUsed && p.lastOk !== false && p.host && !usedHostMap[p.host])
      .sort((a, b) => (loadMap.get(a.id) || 0) - (loadMap.get(b.id) || 0));
  }

  const claimedHosts = new Set();
  let autoSwappedCount = 0;

  const entries = targets.map((account) => {
    let rtRec = null;
    try { rtRec = rtVault.get(account.id); } catch { rtRec = null; }
    let { proxyUrl } = resolveEffectiveProxy(account);
    let effectiveProxyId = account.proxyId || "";

    const eligibleForExport = Boolean(
      rtRec?.refreshToken &&
      (!onlyAvailable || (account.antigravityState !== "restricted" && account.antigravityState !== "ineligible")),
    );

    if (eligibleForExport && autoSwapUnusedProxy) {
      let host = proxyUrl ? proxyPoolMod.extractProxyHost(proxyUrl) : "";
      const usedRec = host ? usedHostMap[host] : null;
      const isSameOwner = Boolean(
        usedRec &&
        ((usedRec.accountId && usedRec.accountId === account.id) ||
          (usedRec.email && storeMod.canonicalEmailKey(usedRec.email) === storeMod.canonicalEmailKey(account.email))),
      );
      const needsSwap = !host
        || claimedHosts.has(host)
        || (forbidReusedHost && Boolean(usedRec) && !(isSameOwner && allowSameAccountReexport));

      if (needsSwap) {
        const idx = unusedPoolQueue.findIndex((cand) => cand.host && !claimedHosts.has(cand.host) && !usedHostMap[cand.host]);
        if (idx >= 0) {
          const chosen = unusedPoolQueue.splice(idx, 1)[0];
          const sec = pool.getSecret(chosen.id);
          if (sec?.proxyUrl) {
            proxyUrl = sec.proxyUrl;
            effectiveProxyId = chosen.id;
            host = chosen.host;
            const label = chosen.name && chosen.name !== chosen.maskedUrl
              ? `${chosen.name} (${chosen.maskedUrl})`
              : chosen.maskedUrl;
            syncAccountCheckMetadata(account.id, {
              networkMode: "proxy",
              proxyId: chosen.id,
              proxyLabel: label,
              exitRegion: chosen.exitRegion || account.exitRegion,
            });
            autoSwappedCount += 1;
          }
        }
      }
      if (host) claimedHosts.add(host);
    }

    return {
      account,
      email: account.email,
      refreshToken: rtRec?.refreshToken || "",
      proxyUrl: proxyUrl || "",
      proxyId: effectiveProxyId,
    };
  });

  const built = batchImportMod.buildAgyBatchJson(entries, {
    convertProxySellerToSocks5: Boolean(args?.convertProxySellerToSocks5),
    requireProxy: args?.requireProxy !== false,
    onlyAvailable,
    forbidReusedHost,
    allowSameAccountReexport,
    usedHostMap,
  });

  let markedHosts = 0;
  let markedNodes = 0;
  if (markProxyUsed && Array.isArray(built.exportedBindings) && built.exportedBindings.length > 0) {
    const marked = pool.markAgyUsed(built.exportedBindings);
    markedHosts = marked.markedHosts;
    markedNodes = marked.markedNodes;
  }

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "");
  return {
    ...built,
    markedHosts,
    markedNodes,
    autoSwappedCount,
    filename: `agy-batch-${stamp}.json`,
  };
}

async function handleExportProxyLines(args) {
  const s = getStore();
  const allAccounts = s.list();
  const byId = new Map(allAccounts.map((a) => [a.id, a]));
  const targets = Array.isArray(args?.accountIds) && args.accountIds.length > 0
    ? args.accountIds.map((id) => byId.get(id)).filter(Boolean)
    : allAccounts;
  const entries = targets.map((account) => {
    const { proxyUrl } = resolveEffectiveProxy(account);
    return { account, proxyUrl: proxyUrl || "", proxyId: account.proxyId || "" };
  });
  const built = batchImportMod.buildProxyLinesExport(entries, {
    convertProxySellerToSocks5: Boolean(args?.convertProxySellerToSocks5),
    uniqueOnly: args?.uniqueOnly !== false,
  });
  let markedHosts = 0;
  let markedNodes = 0;
  if (Boolean(args?.markProxyUsed) && Array.isArray(built.exportedHosts) && built.exportedHosts.length > 0) {
    const marked = getProxyPool().markAgyUsed(built.exportedHosts);
    markedHosts = marked.markedHosts;
    markedNodes = marked.markedNodes;
  }
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "");
  return {
    ...built,
    markedHosts,
    markedNodes,
    filename: `proxies-${stamp}.txt`,
  };
}

async function handleDeleteBannedAccounts(args) {
  const s = getStore();
  const reqIds = Array.isArray(args?.accountIds) && args.accountIds.length > 0
    ? new Set(args.accountIds.map(String))
    : null;
  // 严格限定仅允许清理 antigravityState === "restricted"（已封号/停用）账号，绝不误删正常或 429 限流账号
  const targets = s.list().filter((acc) => {
    if (acc.antigravityState !== "restricted") return false;
    if (reqIds && !reqIds.has(acc.id)) return false;
    return true;
  });
  if (targets.length === 0) {
    throw new Error("当前没有符合条件的已封号账号可清理。");
  }

  let backupCsv = null;
  if (args?.exportBackupCsv) {
    const secVault = getSecretsVault();
    const rtVault = getVault();
    const entries = targets.map((account) => {
      let sec = null;
      let rtRec = null;
      try { sec = secVault.get(account.id); } catch { sec = null; }
      try { rtRec = rtVault.get(account.id); } catch { rtRec = null; }
      return {
        account,
        email: account.email,
        password: sec?.password || "",
        totpSecret: sec?.totpSecret || "",
        recoveryEmail: account.recoveryEmail || "",
        refreshToken: rtRec?.refreshToken || "",
      };
    });
    const built = batchImportMod.buildAccountsExport(entries, {
      format: "csv",
      includePassword: true,
      includeTotp: true,
      includeRecovery: true,
      includeRt: true,
    });
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "");
    backupCsv = { text: built.text, filename: `banned-backup-${stamp}.csv` };
  }

  const removeProfile = Boolean(args?.removeProfile);
  const deleted = [];
  const skippedRunning = [];
  for (const acc of targets) {
    const allDirs = allProfileDirsFor(acc.id);
    if (removeProfile && allDirs.some((d) => browser.isProfileRunning(d))) {
      skippedRunning.push(acc.email);
      continue;
    }
    s.deleteAccount(acc.id);
    verifyController?.clearAccount(acc.id);
    try { getVault().remove(acc.id); } catch { /* ignore */ }
    try { getSecretsVault().remove(acc.id); } catch { /* ignore */ }
    if (removeProfile) {
      for (const d of allDirs) browser.removeProfileDir(d);
    }
    deleted.push(acc.email);
  }
  floating?.pushState();
  return {
    deletedCount: deleted.length,
    deletedEmails: deleted,
    skippedRunning,
    backupCsv,
  };
}

async function handleProbeFamilyGroup(args) {
  const accountId = String(args?.accountId || "");
  if (!accountId) throw new Error("缺少账号标识。");
  const s = getStore();
  const allAccounts = s.list();
  const account = s.get(accountId);
  const profileDir = accountProfileDir(account);

  let bridgeProxyUrl = "";
  if (account.networkMode === "proxy") {
    const { proxyUrl } = resolveEffectiveProxy(account);
    if (proxyUrl) {
      const bridge = await proxyManager.ensureBridge(proxyUrl);
      bridgeProxyUrl = bridge.localUrl;
    }
  }

  let probeChromePath = getSettingsStore().get().chromePath || "";
  let probeShardxPath = "";
  if (account.browserEngine === "shardx") {
    const runtime = getShardXRuntime();
    if (!runtime.available) throw new Error("未检测到 ShardX C++ 指纹内核 158，无法探测该账号家庭组。");
    probeShardxPath = runtime.binaryPath;
    fingerprintMod.writeProfileFingerprint(profileDir, account, {
      fingerprintsDir: runtime.fingerprintsDir,
    });
  }

  const cfg = getSettingsStore().get();
  const res = await profileProbe.probeFamilyGroup({
    browser,
    profileDir,
    account,
    bridgeProxyUrl,
    chromePath: probeChromePath,
    edgePath: cfg.edgePath || "",
    bravePath: cfg.bravePath || "",
    shardxBinaryPath: probeShardxPath,
  });

  if (!res.signedIn) {
    throw new Error("该账号浏览器 Profile 尚未登录 Google，请先打开或授权登录一次后再探测家庭组。");
  }

  try {
    const famPatch = { familyCheckedAt: new Date().toISOString() };
    if (Number.isInteger(res.remainingSlots) && res.remainingSlots >= 0) famPatch.familyRemainingSlots = res.remainingSlots;
    if (res.familySharingEnabled && res.familySharingEnabled !== "unknown") famPatch.familySharingEnabled = res.familySharingEnabled;
    if (Array.isArray(res.pendingInvites)) famPatch.familyPendingInvites = res.pendingInvites;
    syncAccountCheckMetadata(account.id, famPatch);
  } catch { /* non-fatal */ }

  // 与当前工作台账号列表按邮箱匹配（支持 Gmail 中间带点/不带点等价匹配，如 alice.smith@example.com <-> alicesmith@example.com）
  const byEmail = new Map(allAccounts.map((a) => [a.email.toLowerCase(), a]));
  const byCanonical = new Map(allAccounts.map((a) => [storeMod.canonicalEmailKey(a.email), a]));
  const matchedMembers = (res.members || []).map((m, idx) => {
    const email = String(m.email || "").trim().toLowerCase();
    const localAcc = email ? (byEmail.get(email) || byCanonical.get(storeMod.canonicalEmailKey(email)) || null) : null;
    return {
      gaiaId: m.gaiaId,
      name: m.name,
      email: localAcc ? localAcc.email : email,
      role: m.role === "manager" ? "manager" : "member",
      suggestedSlot: Number(m.suggestedSlot) || (idx + 1),
      matchedAccountId: localAcc ? localAcc.id : "",
      currentFamilyGroupId: localAcc ? (localAcc.familyGroupId || "") : "",
      currentFamilyGroupName: localAcc ? (localAcc.familyGroupName || "") : "",
    };
  });

  // 如果该 familyGroupId 在工作台已有命名，优先沿用；否则给一个清晰的建议组名
  const existingNamed = allAccounts.find((a) => a.familyGroupId && a.familyGroupId === res.familyGroupId && a.familyGroupName);
  const mgr = matchedMembers.find((m) => m.role === "manager");
  const shortPrefix = mgr?.email ? mgr.email.split("@")[0].slice(0, 14) : (account.email.split("@")[0].slice(0, 14));
  const planHint = res.sharedPlan ? res.sharedPlan.replace(/^Google\s+/i, "") : "家庭组";
  const suggestedGroupName = existingNamed
    ? existingNamed.familyGroupName
    : `${shortPrefix} · ${planHint}`;

  return {
    sourceAccountId: account.id,
    sourceEmail: account.email,
    signedIn: res.signedIn,
    hasFamilyGroup: res.hasFamilyGroup,
    familyGroupId: res.familyGroupId || "",
    suggestedGroupName,
    sharedPlan: res.sharedPlan || "",
    storageSummary: res.storageSummary || "",
    remainingSlots: res.remainingSlots,
    members: matchedMembers,
  };
}

async function handleApplyFamilyGroup(args) {
  const familyGroupId = String(args?.familyGroupId || "").trim() || `fg-${crypto.randomBytes(4).toString("hex")}`;
  const familyGroupName = String(args?.familyGroupName || "").trim() || familyGroupId;
  const assignments = Array.isArray(args?.assignments) ? args.assignments : [];
  if (assignments.length === 0) {
    return { updated: 0, familyGroupId, familyGroupName };
  }

  let updated = 0;
  for (const item of assignments) {
    const accountId = String(item?.accountId || "").trim();
    if (!accountId) continue;
    const role = item.role === "manager" ? "manager" : "member";
    const slotNum = Math.floor(Number(item.slot) || 0);
    const slot = slotNum >= 1 && slotNum <= 6 ? slotNum : 0;
    syncAccountCheckMetadata(accountId, {
      familyGroupId,
      familyGroupName,
      familyRole: role,
      familySlot: slot,
    });
    updated += 1;
  }
  floating?.pushState();
  return { updated, familyGroupId, familyGroupName };
}

async function handleFamilyUpdateMember(args) {
  const accountId = String(args?.accountId || "").trim();
  if (!accountId) throw new Error("缺少账号标识。");
  const remove = Boolean(args?.remove);
  if (remove) {
    syncAccountCheckMetadata(accountId, {
      familyGroupId: "",
      familyGroupName: "",
      familyRole: "",
      familySlot: 0,
    });
    floating?.pushState();
    return { ok: true, removed: true };
  }

  const s = getStore();
  const acc = s.get(accountId);
  const gid = args?.familyGroupId !== undefined ? String(args.familyGroupId || "").trim() : (acc.familyGroupId || "");
  const gname = args?.familyGroupName !== undefined ? String(args.familyGroupName || "").trim() : (acc.familyGroupName || "");
  const role = args?.familyRole !== undefined ? (args.familyRole === "manager" ? "manager" : (args.familyRole === "member" ? "member" : "")) : (acc.familyRole || "");
  const slotRaw = args?.familySlot !== undefined ? Math.floor(Number(args.familySlot) || 0) : (acc.familySlot || 0);
  const slot = slotRaw >= 1 && slotRaw <= 6 ? slotRaw : 0;

  // 若目标组位已有同组其他成员，自动互换组位，手动调位更顺手
  if (gid && slot > 0 && args?.swapSlot !== false) {
    const prevSlot = Number(acc.familySlot) || 0;
    const occupant = s.list().find((a) => a.id !== accountId && a.familyGroupId === gid && Number(a.familySlot) === slot);
    if (occupant) {
      syncAccountCheckMetadata(occupant.id, { familySlot: prevSlot });
    }
  }

  syncAccountCheckMetadata(accountId, {
    familyGroupId: gid,
    familyGroupName: gid ? (gname || gid) : "",
    familyRole: gid ? (role || "member") : "",
    familySlot: gid ? slot : 0,
  });
  floating?.pushState();
  return { ok: true };
}

async function handleFamilyRenameGroup(args) {
  const familyGroupId = String(args?.familyGroupId || "").trim();
  const familyGroupName = String(args?.familyGroupName || "").trim();
  if (!familyGroupId || !familyGroupName) throw new Error("家庭组 ID 和名称不能为空。");
  const s = getStore();
  const members = s.list().filter((a) => a.familyGroupId === familyGroupId);
  for (const acc of members) {
    syncAccountCheckMetadata(acc.id, { familyGroupName });
  }
  return { updated: members.length, familyGroupId, familyGroupName };
}

async function rtBatchRun(args, sender) {
  if (batchActive) throw new Error("当前已有批量任务正在运行，请等待完成或先取消。");
  const mode = args?.mode === "refresh" ? "refresh" : (args?.mode === "quota" ? "quota" : "check");
  const livePing = args?.livePing !== false;
  const concurrency = Math.max(1, Math.min(16, Number(args?.concurrency ?? 8)));
  const delayMs = Math.max(0, Math.min(10000, Number(args?.delayMs ?? 300)));
  const requestedIds = Array.isArray(args?.accountIds) ? args.accountIds : null;

  const { byId } = accountMaps();
  const vaultHandle = getVault();
  const vaultList = vaultHandle.list();
  const vaultIdSet = new Set(vaultList.items.map((i) => i.accountId));
  const targetIds = (requestedIds || vaultList.items.map((i) => i.accountId))
    .filter((id) => byId.has(id) && vaultIdSet.has(id));

  if (targetIds.length === 0) {
    throw new Error("没有找到已保存 RT 凭据的目标账号。");
  }

  batchActive = true;
  batchCancelRequested = false;
  const succeeded = [];
  const failed = [];
  const counts = { available: 0, needs_verification: 0, ineligible: 0, restricted: 0 };
  let cancelled = false;
  let completed = 0;
  let cursor = 0;
  const startedAt = Date.now();
  const paceByExitIp = createPerKeyPacer(delayMs);

  const emit = (payload) => {
    try {
      if (sender && !sender.isDestroyed()) {
        sender.send("account-workspace:batch-progress", payload);
      }
    } catch { /* ignore */ }
  };

  vaultHandle.beginBatch();
  try {
    const workerCount = Math.min(concurrency, targetIds.length);
    const worker = async () => {
      while (true) {
        if (batchCancelRequested) {
          cancelled = true;
          break;
        }
        const idx = cursor++;
        if (idx >= targetIds.length) break;
        const id = targetIds[idx];
        const acc = byId.get(id);
        const email = acc?.email || id;

        // 按出口代理 IP 分桶节流：独立代理之间 0 延迟全速并发，同出口 IP 遵守间隔防风控
        await paceByExitIp(exitIpBucketKey(acc));
        if (batchCancelRequested) {
          cancelled = true;
          break;
        }

        try {
          if (mode === "refresh") {
            await rtRefresh({ accountId: id });
            succeeded.push({ accountId: id, email });
          } else if (mode === "quota") {
            await rtQuota({ accountId: id });
            counts.available += 1;
            succeeded.push({ accountId: id, email });
          } else {
            const res = await rtCheck({ accountId: id, livePing });
            if (counts[res.checkStatus] != null) counts[res.checkStatus] += 1;
            succeeded.push({
              accountId: id,
              email,
              checkStatus: res.checkStatus,
              pingStatus: res.pingStatus || "",
              pingModel: res.pingModel || "",
              pingLatencyMs: res.pingLatencyMs || 0,
              tierLabel: res.tierLabel,
              summaryError: res.summaryError,
            });
          }
        } catch (error) {
          failed.push({ accountId: id, email, error: String(error.message || error) });
        }

        completed += 1;
        const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
        const speedPerSec = Math.round((completed / elapsedSec) * 10) / 10;
        const etaSec = speedPerSec > 0 ? Math.max(0, Math.round((targetIds.length - completed) / speedPerSec)) : 0;
        emit({
          phase: "running",
          mode,
          current: completed,
          total: targetIds.length,
          accountId: id,
          email,
          succeeded: succeeded.length,
          failed: failed.length,
          speedPerSec,
          etaSec,
          concurrency: workerCount,
        });
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    const elapsedMs = Date.now() - startedAt;
    const summary = {
      phase: cancelled ? "cancelled" : "done",
      mode,
      total: targetIds.length,
      succeeded,
      failed,
      counts,
      cancelled,
      elapsedMs,
      concurrency: workerCount,
    };
    emit(summary);
    return summary;
  } finally {
    vaultHandle.endBatch();
    floating?.pushState();
    batchActive = false;
    batchCancelRequested = false;
  }
}

async function rtOAuthStart(args, sender) {
  if (activeOAuth) {
    try { activeOAuth.cancel(); } catch { /* ignore */ }
    activeOAuth = null;
  }

  const accountId = String(args?.accountId || "");
  const clientLabel = String(args?.clientLabel || "antigravity");
  const launchMode = String(args?.launchMode || "chrome");
  const s = getStore();
  const account = accountId ? s.get(accountId) : null;

  const sessionObj = await oauthMod.startOAuthSession({
    clientLabel,
    clientId: args?.clientId || "",
    clientSecret: args?.clientSecret || "",
    loginHint: account?.email || "",
  });
  activeOAuth = sessionObj;
  activeOAuthAccountId = account?.id || "";

  // 拉起独立 Chrome Profile 直接进入 Google 网页授权页（绝不污染系统默认浏览器！）
  let stagingId = "";
  if (launchMode !== "link_only") {
    if (account) {
      let bridgeProxyUrl = "";
      if (account.networkMode === "proxy") {
        const { proxyUrl } = resolveEffectiveProxy(account);
        if (!proxyUrl) {
          sessionObj.cancel();
          activeOAuth = null;
          activeOAuthAccountId = "";
          throw new Error("该账号已设为「独立代理」，但尚未保存代理地址。请先在「代理池」或「详情」配置代理。");
        }
        const bridge = await proxyManager.ensureBridge(proxyUrl);
        bridgeProxyUrl = bridge.localUrl;
      }
      browser.launchProfile(accountProfileDir(account), account, {
        ...getBrowserEnvOptions(account),
        networkMode: account.networkMode,
        bridgeProxyUrl,
        launchUrl: sessionObj.authUrl,
      });
      s.recordLaunch(account.id);
      if (args?.openFloating !== false && floating) {
        try { floating.openForAccount(account.id, { focus: false }); } catch { /* ignore */ }
      } else {
        floating?.pushState();
      }
      if (args?.autoFill && autofill) {
        try { autofill.startAutoFill(account.id); } catch { /* ignore */ }
      }
    } else {
      // 新号模式：预分配独立 Profile UUID，用全新干净的隔离窗口打开；授权成功后直接转正为该新账号的专属 Profile
      stagingId = crypto.randomUUID();
      const stagingEngine = getSettingsStore().get().defaultNewAccountEngine || "chrome";
      const stagingAccount = { id: stagingId, email: "", name: "新账号授权", networkMode: "system", browserEngine: stagingEngine };
      try {
        browser.launchProfile(
          s.profileDirectory(stagingId, stagingEngine),
          stagingAccount,
          { ...getBrowserEnvOptions(stagingAccount), networkMode: "system", launchUrl: sessionObj.authUrl },
        );
      } catch (err) {
        sessionObj.cancel();
        activeOAuth = null;
        activeOAuthAccountId = "";
        throw err;
      }
    }
  }

  const emitOAuth = (payload) => {
    try {
      if (window && !window.isDestroyed()) {
        window.webContents.send("account-workspace:oauth-event", payload);
      } else if (sender && !sender.isDestroyed()) {
        sender.send("account-workspace:oauth-event", payload);
      }
    } catch { /* ignore */ }
    try {
      floating?.forwardOAuthEvent(payload);
    } catch { /* ignore */ }
  };

  // 后台异步等待本机回调并完成换取 RT + 写入 DPAPI 凭据库
  (async () => {
    let stagingPromoted = false;
    try {
      const doFetch = account
        ? await transportForAccount(account.id)
        : await createTransport("system", "");
      const token = await sessionObj.waitForToken(doFetch);

      let identity = null;
      try {
        identity = await rt.fetchIdentity(token.accessToken, doFetch);
      } catch { /* non-fatal */ }

      let targetAccount = account;
      let createdAccount = false;
      if (!targetAccount) {
        if (!identity?.email) {
          throw new Error("已拿到刷新令牌，但未能读取 Google 账号邮箱，请先在工作台建号后再针对单号授权。");
        }
        const ensured = s.ensureByEmail(identity.email, stagingId);
        targetAccount = ensured.account;
        createdAccount = ensured.created;
        if (createdAccount && stagingId && targetAccount.id === stagingId) {
          stagingPromoted = true;
          const stagingEngine = getSettingsStore().get().defaultNewAccountEngine || "chrome";
          if (stagingEngine !== "chrome") {
            const promotedDraft = { ...targetAccount, browserEngine: stagingEngine };
            delete promotedDraft.id;
            delete promotedDraft.lastOpenedAt;
            delete promotedDraft.rowOrder;
            try { targetAccount = s.save(promotedDraft, targetAccount.id); } catch { /* ignore */ }
          }
          s.recordLaunch(targetAccount.id);
        }
      }

      const vaultHandle = getVault();
      const previous = vaultHandle.get(targetAccount.id);
      const nowIso = new Date().toISOString();
      const record = {
        email: targetAccount.email,
        accountEmail: identity?.email || targetAccount.email,
        refreshToken: token.refreshToken,
        clientLabel: sessionObj.clientLabel,
        clientId: sessionObj.clientId,
        clientSecret: sessionObj.clientSecret,
        scope: token.scope || oauthMod.OAUTH_SCOPES,
        savedAt: nowIso,
        obtainedAt: nowIso,
        accessToken: token.accessToken || "",
        expiresAt: token.expiresAt || "",
        lastRefreshAt: nowIso,
        quotaCheckedAt: previous?.quotaCheckedAt || "",
        projectId: previous?.projectId || "",
        lastError: "",
        lastErrorAt: "",
      };
      vaultHandle.put(targetAccount.id, record);

      // 将账号的人工授权标记同步为「已授权」
      if (targetAccount.authorization !== "authorized") {
        const nextDraft = { ...targetAccount, authorization: "authorized" };
        delete nextDraft.id;
        delete nextDraft.lastOpenedAt;
        try { s.save(nextDraft, targetAccount.id); } catch { /* ignore */ }
      }

      if (autofill && autofill.getAutoFillState().accountId === targetAccount.id) {
        autofill.stopAutoFill("授权已完成，RT 已入库！");
      }

      emitOAuth({
        status: "success",
        accountId: targetAccount.id,
        email: targetAccount.email,
        identityEmail: identity?.email || "",
        mismatch: Boolean(identity?.email && storeMod.canonicalEmailKey(identity.email) !== storeMod.canonicalEmailKey(targetAccount.email)),
        createdAccount,
      });
    } catch (error) {
      const msg = String(error?.message || error);
      const isCancelled = msg.includes("已取消本次网页授权");
      emitOAuth({
        status: isCancelled ? "cancelled" : "error",
        accountId: account?.id || "",
        email: account?.email || "",
        error: msg,
      });
    } finally {
      if (activeOAuth === sessionObj) {
        activeOAuth = null;
        activeOAuthAccountId = "";
      }
      floating?.pushState();
      // 若预分配的隔离 Profile 未被转正（用户取消、失败或邮箱已存在），且窗口已关闭，则自动清理临时目录
      if (stagingId && !stagingPromoted) {
        try {
          for (const eng of ["chrome", "shardx"]) {
            const stagingDir = s.profileDirectory(stagingId, eng);
            if (!browser.isProfileRunning(stagingDir)) {
              browser.removeProfileDir(stagingDir);
            }
          }
        } catch { /* ignore */ }
      }
    }
  })();

  return {
    authUrl: sessionObj.authUrl,
    redirectUri: sessionObj.redirectUri,
    port: sessionObj.port,
    accountId: account?.id || "",
    accountEmail: account?.email || "",
  };
}

async function rtOAuthManualCallback(args) {
  if (!activeOAuth) throw new Error("当前没有正在等待中的网页授权会话，请先点击「网页授权登录」。");
  activeOAuth.submitManualCallback(String(args?.callbackUrl || ""));
  return { submitted: true };
}

async function rtOAuthCancel() {
  if (activeOAuth) {
    activeOAuth.cancel();
    activeOAuth = null;
    activeOAuthAccountId = "";
    floating?.pushState();
    return { cancelled: true };
  }
  return { cancelled: false };
}

async function rtBatchCancel() {
  if (batchActive) batchCancelRequested = true;
  return { cancelling: batchActive };
}

async function rtExport() {
  const payload = getVault().exportAll();
  const text = JSON.stringify(payload, null, 2);
  return {
    text,
    filename: "rt-export-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "") + ".json",
    count: payload.accounts.length,
  };
}

async function rtExportCpa(args) {
  const requestedIds = Array.isArray(args?.accountIds) && args.accountIds.length > 0
    ? new Set(args.accountIds)
    : null;
  const { byId } = accountMaps();
  const { records } = getVault().readAll();
  const secVault = getSecretsVault();

  const files = [];
  for (const [accountId, record] of Object.entries(records)) {
    if (!byId.has(accountId)) continue;
    if (requestedIds && !requestedIds.has(accountId)) continue;
    if (!record.refreshToken) continue;

    const acc = byId.get(accountId);
    const { proxyUrl } = resolveEffectiveProxy(acc);
    const entry = rt.buildCpaAuthEntry(record, { email: acc.email, proxyUrl });
    files.push({
      name: entry.filename,
      content: JSON.stringify(entry.payload, null, 2) + "\n",
    });
  }

  if (files.length === 0) {
    throw new Error("没有可导出的 RT 凭据。请先为账号导入或保存 refresh_token。");
  }

  if (files.length === 1 && !args?.forceZip) {
    return {
      isZip: false,
      filename: files[0].name,
      text: files[0].content,
      count: 1,
    };
  }

  const zipBuf = buildZip(files);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "");
  return {
    isZip: true,
    filename: `cpa-antigravity-auths-${stamp}.zip`,
    base64: zipBuf.toString("base64"),
    count: files.length,
    files: files.map((f) => f.name),
  };
}

// ---------------------------------------------------------------- 5sim 接码 API

async function handleFiveSimProfile(args) {
  const inlineKey = String(args?.apiKey || "").trim();
  const key = inlineKey || getFiveSimStore().getSecret().apiKey;
  return getFiveSimClient().getProfile(key);
}

async function handleFiveSimPrices(args) {
  const cfg = getFiveSimStore().getPublic();
  return getFiveSimClient().getPrices({
    country: args?.country || cfg.country,
    product: args?.product || cfg.product,
  });
}

async function handleFiveSimBuy(args) {
  const sec = getFiveSimStore().getSecret();
  const key = String(args?.apiKey || "").trim() || sec.apiKey;
  return getFiveSimClient().buyActivation(key, {
    country: args?.country || sec.country,
    operator: args?.operator || sec.operator,
    product: args?.product || sec.product,
    maxPrice: args?.maxPrice != null ? args.maxPrice : sec.maxPrice,
  });
}

async function handleFiveSimCheck(args) {
  const orderId = args?.orderId;
  if (!orderId) throw new Error("缺少 5sim 订单号。");
  const key = getFiveSimStore().getSecret().apiKey;
  return getFiveSimClient().checkOrder(key, orderId);
}

async function handleFiveSimCancel(args) {
  const orderId = args?.orderId;
  if (!orderId) throw new Error("缺少 5sim 订单号。");
  const key = getFiveSimStore().getSecret().apiKey;
  return getFiveSimClient().cancelOrder(key, orderId);
}

async function handleFiveSimBan(args) {
  const orderId = args?.orderId;
  if (!orderId) throw new Error("缺少 5sim 订单号。");
  const key = getFiveSimStore().getSecret().apiKey;
  return getFiveSimClient().banOrder(key, orderId);
}

async function handleFiveSimFinish(args) {
  const orderId = args?.orderId;
  if (!orderId) throw new Error("缺少 5sim 订单号。");
  const key = getFiveSimStore().getSecret().apiKey;
  return getFiveSimClient().finishOrder(key, orderId);
}

// ---------------------------------------------------------------- v0.13.0 家庭组拼车、Flow/Colab 积分与 Wave B 故障转移

function emitCarpoolEvent(payload) {
  if (window && !window.isDestroyed()) {
    try { window.webContents.send("account-workspace:carpool-event", payload); } catch { /* ignore */ }
  }
}

function emitCreditsEvent(payload) {
  if (window && !window.isDestroyed()) {
    try { window.webContents.send("account-workspace:credits-event", payload); } catch { /* ignore */ }
  }
}

function notifyMainRefresh() {
  if (window && !window.isDestroyed()) {
    try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
  }
}

async function runWithConcurrency(items, concurrency, workerFn) {
  const limit = Math.max(1, Math.min(6, Math.floor(Number(concurrency) || 2)));
  const results = new Array(items.length);
  let cursor = 0;
  async function runner() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) break;
      results[idx] = await workerFn(items[idx], idx);
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(limit, items.length); i += 1) {
    workers.push(runner());
  }
  await Promise.all(workers);
  return results;
}

async function ensureOffscreenSignedIn(accountId, { autoLogin = true, isCancelled = null, onLog = null } = {}) {
  if (!autoLogin || !autoOAuth?.loginSingleAccount) return { ok: false, skipped: true };
  if (typeof isCancelled === "function" && isCancelled()) return { ok: false, cancelled: true };
  const acc = getStore().get(accountId);
  if (typeof onLog === "function") onLog(`${acc.email} 未登录浏览器，正在后台自动登录…`);
  const loginRes = await autoOAuth.loginSingleAccount(accountId, { isCancelled });
  if (loginRes?.status === "success") {
    return { ok: true, loginRes };
  }
  return { ok: false, error: loginRes?.reason || "后台自动登录失败", loginRes };
}

function applyMotherProbePatch(accountId, res) {
  if (!res || !res.signedIn) return;
  const nowIso = new Date().toISOString();
  const patch = {
    checkedOn: localDateIso(),
    familyCheckedAt: nowIso,
  };
  if (res.paymentProfileStatus && res.paymentProfileStatus !== "unknown") {
    patch.paymentProfileStatus = res.paymentProfileStatus;
  }
  if (res.paymentCountry) {
    patch.paymentCountry = familyCarpool.normalizePaymentCountry(res.paymentCountry);
  } else if (res.paymentProfileStatus === "no_profile") {
    patch.paymentCountry = "";
  }
  if (Number.isInteger(res.remainingSlots) && res.remainingSlots >= 0) {
    patch.familyRemainingSlots = res.remainingSlots;
  }
  if (res.familySharingEnabled && res.familySharingEnabled !== "unknown") {
    patch.familySharingEnabled = res.familySharingEnabled;
  }
  if (Array.isArray(res.pendingInvites)) {
    patch.familyPendingInvites = res.pendingInvites;
  }
  if (res.hasFamilyGroup && res.familyGroupId) {
    patch.familyGroupId = res.familyGroupId;
  }
  if (res.isManager === true) {
    patch.familyRole = "manager";
  } else if (res.isManager === false && res.hasFamilyGroup) {
    const cur = getStore().get(accountId);
    if (!cur.familyRole) patch.familyRole = "member";
  }
  syncAccountCheckMetadata(accountId, patch);
}

async function probeSingleAccountPaymentAndFamily(accountId, { autoLogin = true, isCancelled = null, onLog = null } = {}) {
  const s = getStore();
  const acc = s.get(accountId);
  const profileDir = accountProfileDir(acc);

  // v0.14.0 极速通道：优先 Cookie→HTTP 纯协议并行探测支付资料 + Google One 支付国 + 家庭空位（~1.5–2.5s）
  if (existsSync(profileDir) && !browser.isProfileRunning(profileDir)) {
    try {
      const httpProxyUrl = await resolveHttpProxyUrlForAccount(acc);
      const fast = await httpProto.probeMotherStatusHttp({
        profileDir,
        proxyUrl: httpProxyUrl,
        email: acc.email,
      });
      if (fast && fast.signedIn && !fast.fallbackToBrowser) {
        applyMotherProbePatch(accountId, fast);
        return { accountId, email: acc.email, ...fast };
      }
    } catch { /* fallback to browser */ }
  }

  return probeBrowserSemaphore(async () => {
    const ctx = await prepareOffscreenProbeContext(accountId);
    if (!existsSync(ctx.profileDir) && autoLogin) {
      const preLogin = await ensureOffscreenSignedIn(accountId, { autoLogin, isCancelled, onLog });
      if (!preLogin.ok) {
        return { accountId, email: ctx.account.email, ok: false, signedIn: false, status: "need_login", reason: preLogin.error || "尚未登录且后台自动登录失败" };
      }
    }
    const runProbe = () => familyCarpool.probeMotherStatus({
      browser,
      profileDir: ctx.profileDir,
      account: ctx.account,
      bridgeProxyUrl: ctx.bridgeProxyUrl,
      chromePath: ctx.probeChromePath,
      edgePath: ctx.probeEdgePath,
      bravePath: ctx.probeBravePath,
      shardxBinaryPath: ctx.probeShardxPath,
      extraArgs: ctx.probeExtraArgs,
      credentials: ctx.credentials,
    });

    let res = await runProbe();
    if (!res.signedIn && autoLogin) {
      const login = await ensureOffscreenSignedIn(accountId, { autoLogin, isCancelled, onLog });
      if (login.ok) {
        res = await runProbe();
      }
    }
    if (res.signedIn) {
      applyMotherProbePatch(accountId, res);
    }
    return { accountId, email: ctx.account.email, ...res };
  });
}

async function handleCarpoolProbePayments(args) {
  if (carpoolJobState.running) throw new Error("家庭组工作台已有任务在运行，请等待完成或先点击停止。");
  const s = getStore();
  const all = s.list();
  let ids = Array.isArray(args?.accountIds) ? args.accountIds.map((x) => String(x || "").trim()).filter(Boolean) : [];
  if (ids.length === 0) {
    ids = all
      .filter((a) => !a.paymentProfileStatus || a.paymentProfileStatus === "unknown" || (a.paymentProfileStatus === "has_profile" && !a.paymentCountry))
      .map((a) => a.id);
  }
  ids = [...new Set(ids)];
  if (ids.length === 0) return { ok: true, total: 0, done: 0, okCount: 0, failCount: 0, results: [] };

  // 纯 HTTP 极速通道允许最高 10 并发，浏览器回落已由 probeBrowserSemaphore(2) 兜底限流
  const concurrency = Math.max(1, Math.min(10, Number(args?.concurrency) || 8));
  const autoLogin = args?.autoLogin !== false;
  carpoolJobState = { running: true, cancelled: false, action: "probe_payments" };
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  emitCarpoolEvent({ type: "start", action: "probe_payments", total: ids.length, done: 0, message: `开始批量探测 ${ids.length} 个账号支付资料与家庭状态…` });

  try {
    const results = await runWithConcurrency(ids, concurrency, async (accountId) => {
      if (carpoolJobState.cancelled) return { accountId, skipped: true, cancelled: true };
      const acc = s.list().find((a) => a.id === accountId);
      const email = acc?.email || accountId;
      emitCarpoolEvent({ type: "log", level: "info", email, message: `正在探测 ${email} 支付资料与家庭态…` });
      try {
        const r = await probeSingleAccountPaymentAndFamily(accountId, {
          autoLogin,
          isCancelled: () => carpoolJobState.cancelled,
          onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email, message: msg }),
        });
        done += 1;
        if (r.signedIn) {
          okCount += 1;
          const desc = r.paymentProfileStatus === "no_profile"
            ? "无支付资料（万能白卡）"
            : r.paymentProfileStatus === "has_profile"
              ? `有支付资料 (${r.paymentCountry || "未知国家"})`
              : "支付状态未知";
          const slotDesc = Number.isInteger(r.remainingSlots) && r.remainingSlots >= 0 ? ` · 剩 ${r.remainingSlots} 位` : "";
          emitCarpoolEvent({ type: "progress", action: "probe_payments", total: ids.length, done, okCount, failCount, email, level: "ok", message: `${email} → ${desc}${slotDesc}` });
        } else {
          failCount += 1;
          emitCarpoolEvent({ type: "progress", action: "probe_payments", total: ids.length, done, okCount, failCount, email, level: "warn", message: `${email} → 未登录或探测失败` });
        }
        notifyMainRefresh();
        return r;
      } catch (err) {
        done += 1;
        failCount += 1;
        const msg = String(err?.message || err);
        emitCarpoolEvent({ type: "progress", action: "probe_payments", total: ids.length, done, okCount, failCount, email, level: "err", message: `${email} → ${msg}` });
        return { accountId, email, ok: false, error: msg };
      }
    });
    const cancelled = carpoolJobState.cancelled;
    emitCarpoolEvent({ type: "done", action: "probe_payments", total: ids.length, done, okCount, failCount, cancelled, message: cancelled ? `已手动停止（完成 ${done}/${ids.length}）` : `探测完成：成功 ${okCount}，失败 ${failCount}` });
    floating?.pushState();
    return { ok: true, total: ids.length, done, okCount, failCount, cancelled, results };
  } finally {
    carpoolJobState = { running: false, cancelled: false, action: "" };
  }
}

async function handleCarpoolSetupMother(args) {
  if (carpoolJobState.running) throw new Error("家庭组工作台已有任务在运行，请等待完成或先点击停止。");
  const motherId = String(args?.motherId || args?.accountId || "").trim();
  if (!motherId) throw new Error("请先选择母号。");
  const autoLogin = args?.autoLogin !== false;
  const fastHttp = args?.fastHttp !== false;
  carpoolJobState = { running: true, cancelled: false, action: "setup_mother" };
  try {
    const s = getStore();
    const motherAcc = s.get(motherId);
    const profileDir = accountProfileDir(motherAcc);
    emitCarpoolEvent({ type: "start", action: "setup_mother", total: 1, done: 0, message: `${fastHttp ? "⚡ " : ""}正在为母号 ${motherAcc.email} 建家并开启家庭共享…` });

    // v0.14.1 极速通道：优先纯 HTTP 建家 + 开 Google One 共享（~2.5s，零开浏览器）
    let res = null;
    if (fastHttp && existsSync(profileDir) && !browser.isProfileRunning(profileDir)) {
      try {
        const httpProxyUrl = await resolveHttpProxyUrlForAccount(motherAcc);
        const fastRes = await httpProto.setupMotherAndInviteHttp({
          profileDir,
          proxyUrl: httpProxyUrl,
          email: motherAcc.email,
          ensureSharing: true,
          invitees: [],
          onLog: (step) => emitCarpoolEvent({ type: "log", level: "info", email: motherAcc.email, message: `[母号] ${step}` }),
        });
        if (fastRes && (fastRes.ok || !fastRes.fallbackToBrowser)) {
          res = fastRes;
        }
      } catch { /* fallback to browser */ }
    }

    if (!res) {
      const ctx = await prepareOffscreenProbeContext(motherId);
      if (!existsSync(ctx.profileDir) && autoLogin) {
        await ensureOffscreenSignedIn(motherId, {
          autoLogin,
          isCancelled: () => carpoolJobState.cancelled,
          onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email: ctx.account.email, message: msg }),
        });
      }
      const runSetup = () => familyCarpool.setupMotherAndInvite({
        browser,
        profileDir: ctx.profileDir,
        account: ctx.account,
        bridgeProxyUrl: ctx.bridgeProxyUrl,
        chromePath: ctx.probeChromePath,
        edgePath: ctx.probeEdgePath,
        bravePath: ctx.probeBravePath,
        shardxBinaryPath: ctx.probeShardxPath,
        invitees: [],
        ensureSharing: true,
        onLog: (step) => emitCarpoolEvent({ type: "log", level: "info", email: ctx.account.email, message: `[母号] ${step}` }),
      });
      res = await runSetup();
      if (res.status === "need_login" && autoLogin) {
        const login = await ensureOffscreenSignedIn(motherId, {
          autoLogin,
          isCancelled: () => carpoolJobState.cancelled,
          onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email: ctx.account.email, message: msg }),
        });
        if (login.ok) res = await runSetup();
      }
    }
    if (res.ok) {
      const patch = {
        checkedOn: localDateIso(),
        familyCheckedAt: new Date().toISOString(),
        familyRole: "manager",
      };
      if (!motherAcc.familyGroupId) patch.familyGroupId = res.familyGroupId || `fam-${motherAcc.id.slice(0, 8)}`;
      if (!motherAcc.familyGroupName) patch.familyGroupName = `${motherAcc.email.split("@")[0].slice(0, 14)} · Ultra`;
      if (Number.isInteger(res.remainingSlots) && res.remainingSlots >= 0) patch.familyRemainingSlots = res.remainingSlots;
      if (res.sharingEnabled && res.sharingEnabled !== "unknown") patch.familySharingEnabled = res.sharingEnabled;
      syncAccountCheckMetadata(motherId, patch);
      notifyMainRefresh();
      floating?.pushState();
    }
    emitCarpoolEvent({
      type: "done",
      action: "setup_mother",
      total: 1,
      done: 1,
      okCount: res.ok ? 1 : 0,
      failCount: res.ok ? 0 : 1,
      message: res.ok ? `母号 ${ctx.account.email} 建家与共享检查完成（剩 ${res.remainingSlots ?? "?"} 位）` : `母号处理失败：${res.reason || res.error || "请检查登录态"}`,
    });
    return { email: ctx.account.email, ...res };
  } finally {
    carpoolJobState = { running: false, cancelled: false, action: "" };
  }
}

async function closeSingleChildPaymentGuarded(accountId, { motherId = "", autoLogin = true, isCancelled = null, onLog = null } = {}) {
  const acc = getStore().get(accountId);
  const guard = familyCarpool.isPaymentCloseProtected(acc, { motherId });
  if (guard.protected) {
    return {
      accountId,
      email: acc.email,
      ok: false,
      status: "skipped_protected",
      reason: guard.reason || "受保护的付费/母号账号，已拒绝关闭支付资料",
    };
  }
  const ctx = await prepareOffscreenProbeContext(accountId);
  if (!existsSync(ctx.profileDir) && autoLogin) {
    const preLogin = await ensureOffscreenSignedIn(accountId, { autoLogin, isCancelled, onLog });
    if (!preLogin.ok) {
      return { accountId, email: acc.email, ok: false, status: "not_signed_in", message: preLogin.error || "尚未登录且后台自动登录失败" };
    }
  }
  const runClose = () => profileProbe.closePaymentProfile({
    browser,
    profileDir: ctx.profileDir,
    account: ctx.account,
    bridgeProxyUrl: ctx.bridgeProxyUrl,
    chromePath: ctx.probeChromePath,
    edgePath: ctx.probeEdgePath,
    bravePath: ctx.probeBravePath,
    shardxBinaryPath: ctx.probeShardxPath,
    extraArgs: ctx.probeExtraArgs,
    credentials: ctx.credentials,
  });
  let res = await runClose();
  if (res.status === "not_signed_in" && autoLogin) {
    const login = await ensureOffscreenSignedIn(accountId, { autoLogin, isCancelled, onLog });
    if (login.ok) res = await runClose();
  }
  if (res.ok && (res.status === "closed" || res.status === "already_no_profile")) {
    syncAccountCheckMetadata(accountId, {
      checkedOn: localDateIso(),
      paymentProfileStatus: "no_profile",
      paymentCountry: "",
    });
  }
  return { accountId, email: acc.email, ...res };
}

async function handleCarpoolCloseChildPayments(args) {
  if (carpoolJobState.running) throw new Error("家庭组工作台已有任务在运行，请等待完成或先点击停止。");
  const ids = [...new Set((Array.isArray(args?.accountIds) ? args.accountIds : []).map((x) => String(x || "").trim()).filter(Boolean))];
  if (ids.length === 0) throw new Error("请先勾选需要关闭支付资料的子号。");
  const motherId = String(args?.motherId || "").trim();
  const concurrency = Math.max(1, Math.min(3, Number(args?.concurrency) || 2));
  const autoLogin = args?.autoLogin !== false;

  carpoolJobState = { running: true, cancelled: false, action: "close_payments" };
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  let skippedCount = 0;
  emitCarpoolEvent({ type: "start", action: "close_payments", total: ids.length, done: 0, message: `准备关闭 ${ids.length} 个子号的支付资料…` });

  try {
    const results = await runWithConcurrency(ids, concurrency, async (accountId) => {
      if (carpoolJobState.cancelled) return { accountId, skipped: true, cancelled: true };
      const acc = getStore().list().find((a) => a.id === accountId);
      const email = acc?.email || accountId;
      emitCarpoolEvent({ type: "log", level: "info", email, message: `正在处理 ${email} 支付资料…` });
      try {
        const r = await closeSingleChildPaymentGuarded(accountId, {
          motherId,
          autoLogin,
          isCancelled: () => carpoolJobState.cancelled,
          onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email, message: msg }),
        });
        done += 1;
        if (r.status === "skipped_protected") {
          skippedCount += 1;
          emitCarpoolEvent({ type: "progress", action: "close_payments", total: ids.length, done, okCount, failCount, email, level: "warn", message: `${email} → 已保护跳过（${r.reason}）` });
        } else if (r.ok && (r.status === "closed" || r.status === "already_no_profile")) {
          okCount += 1;
          emitCarpoolEvent({ type: "progress", action: "close_payments", total: ids.length, done, okCount, failCount, email, level: "ok", message: `${email} → ${r.status === "closed" ? "支付资料已关闭（现为万能白卡）" : "原本即无支付资料"}` });
        } else {
          failCount += 1;
          emitCarpoolEvent({ type: "progress", action: "close_payments", total: ids.length, done, okCount, failCount, email, level: "err", message: `${email} → ${r.message || r.reason || r.detail || r.error || r.status || "关闭失败"}` });
        }
        notifyMainRefresh();
        return r;
      } catch (err) {
        done += 1;
        failCount += 1;
        emitCarpoolEvent({ type: "progress", action: "close_payments", total: ids.length, done, okCount, failCount, email, level: "err", message: `${email} → ${String(err?.message || err)}` });
        return { accountId, email, ok: false, error: String(err?.message || err) };
      }
    });
    const cancelled = carpoolJobState.cancelled;
    emitCarpoolEvent({ type: "done", action: "close_payments", total: ids.length, done, okCount, failCount, skippedCount, cancelled, message: `子号支付资料处理结束：成功 ${okCount}，保护跳过 ${skippedCount}，失败 ${failCount}` });
    floating?.pushState();
    return { ok: true, total: ids.length, done, okCount, failCount, skippedCount, cancelled, results };
  } finally {
    carpoolJobState = { running: false, cancelled: false, action: "" };
  }
}

async function handleCarpoolRunLoop(args) {
  if (carpoolJobState.running) throw new Error("家庭组工作台已有任务在运行，请等待完成或先点击停止。");
  const s = getStore();
  const motherId = String(args?.motherId || "").trim();
  if (!motherId) throw new Error("请先在左侧选择母号（Ultra 车头）。");
  const mother = s.get(motherId);
  const childIds = [...new Set((Array.isArray(args?.childIds) ? args.childIds : []).map((x) => String(x || "").trim()).filter((id) => id && id !== motherId))];
  const externalEmails = [...new Set(
    (Array.isArray(args?.externalEmails) ? args.externalEmails : [])
      .map((e) => String(e || "").trim().toLowerCase())
      .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
  )];
  if (childIds.length === 0 && externalEmails.length === 0) {
    throw new Error("请至少勾选 1 个子号或输入 1 个外部 Gmail 邮箱。");
  }

  const autoCloseChildPayments = args?.autoCloseChildPayments !== false;
  const autoSetupMother = args?.autoSetupMother !== false;
  const autoAcceptChildren = args?.autoAcceptChildren !== false;
  const autoRefreshTier = args?.autoRefreshTier !== false;
  const autoLogin = args?.autoLogin !== false;
  const fastHttp = args?.fastHttp !== false;
  const concurrency = Math.max(1, Math.min(5, Number(args?.concurrency) || (fastHttp ? 5 : 2)));
  const browserCloseConcurrency = Math.min(2, concurrency);
  const targetGroup = String(args?.targetGroup || "").trim();
  if (targetGroup) registerCustomGroupName(targetGroup);

  carpoolJobState = { running: true, cancelled: false, action: "run_loop" };
  const summary = {
    motherEmail: mother.email,
    closedPayments: [],
    paymentCloseFailed: [],
    invitedEmails: [],
    inviteFailed: [],
    acceptedEmails: [],
    acceptFailed: [],
    refreshedEmails: [],
    cancelled: false,
  };

  try {
    const motherCountry = familyCarpool.normalizePaymentCountry(mother.paymentCountry || "");
    const localChildren = childIds.map((id) => s.get(id));

    emitCarpoolEvent({
      type: "start",
      action: "run_loop",
      total: localChildren.length + externalEmails.length,
      done: 0,
      message: `开始拼车闭环：母号 ${mother.email} ← ${localChildren.length} 个库内子号${externalEmails.length ? ` + ${externalEmails.length} 个外部邮箱` : ""}`,
    });

    // Stage 1: 自动关闭需要清理的子号支付资料（默认 ☑ 开启，带母号/付费防误关闸门）
    const readyChildren = [];
    if (autoCloseChildPayments) {
      const needClose = [];
      for (const ch of localChildren) {
        const chCountry = familyCarpool.normalizePaymentCountry(ch.paymentCountry || "");
        const isUniversal = ch.paymentProfileStatus === "no_profile";
        const isSameCountry = ch.paymentProfileStatus === "has_profile" && motherCountry && chCountry && motherCountry === chCountry;
        if (isUniversal || isSameCountry) {
          readyChildren.push(ch);
        } else {
          needClose.push(ch);
        }
      }
      if (needClose.length > 0 && !carpoolJobState.cancelled) {
        emitCarpoolEvent({ type: "stage", stage: 1, message: `阶段 1/4：为 ${needClose.length} 个子号自动关闭已有/待查支付资料（浏览器并发 ${browserCloseConcurrency}）…` });
        await runWithConcurrency(needClose, browserCloseConcurrency, async (ch) => {
          if (carpoolJobState.cancelled) return;
          try {
            const r = await closeSingleChildPaymentGuarded(ch.id, {
              motherId,
              autoLogin,
              isCancelled: () => carpoolJobState.cancelled,
              onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email: ch.email, message: `[清支付] ${msg}` }),
            });
            if (r.ok && (r.status === "closed" || r.status === "already_no_profile")) {
              summary.closedPayments.push(ch.email);
              readyChildren.push(s.get(ch.id));
              emitCarpoolEvent({ type: "log", level: "ok", email: ch.email, message: `[阶段1] ${ch.email} → ${r.status === "closed" ? "支付资料已关，转万能白卡" : "无支付资料，可直接上车"}` });
            } else {
              const errText = r.message || r.reason || r.detail || r.error || r.status || "关闭失败";
              summary.paymentCloseFailed.push({ email: ch.email, reason: errText });
              emitCarpoolEvent({ type: "log", level: "err", email: ch.email, message: `[阶段1] ${ch.email} 清理失败：${errText}` });
            }
            notifyMainRefresh();
          } catch (err) {
            summary.paymentCloseFailed.push({ email: ch.email, reason: String(err?.message || err) });
            emitCarpoolEvent({ type: "log", level: "err", email: ch.email, message: `[阶段1] ${ch.email} 异常：${String(err?.message || err)}` });
          }
        });
      }
    } else {
      readyChildren.push(...localChildren);
    }

    if (carpoolJobState.cancelled) {
      summary.cancelled = true;
      emitCarpoolEvent({ type: "done", action: "run_loop", cancelled: true, summary, message: "拼车任务已手动停止。" });
      return { ok: false, cancelled: true, summary };
    }

    const emailsToInvite = [...new Set([...readyChildren.map((c) => c.email.toLowerCase()), ...externalEmails])].slice(0, 5);
    if (emailsToInvite.length === 0) {
      emitCarpoolEvent({ type: "done", action: "run_loop", summary, message: "没有通过阶段 1 的可邀请子号，流程已结束。" });
      return { ok: false, summary, error: "所有子号在支付资料清理阶段均未通过。" };
    }

    // Stage 2: 母号建家 + 开家庭共享 + 单次批量发出全部邀请（优先走纯 HTTP 极速通道，~3s 零窗口！）
    emitCarpoolEvent({ type: "stage", stage: 2, message: `阶段 2/4：${fastHttp ? "⚡ " : ""}母号 ${mother.email} 建家/共享并一次性邀请 ${emailsToInvite.length} 位成员…` });
    const motherProfileDir = accountProfileDir(mother);
    let motherRes = null;
    if (fastHttp && existsSync(motherProfileDir) && !browser.isProfileRunning(motherProfileDir)) {
      try {
        const motherHttpProxy = await resolveHttpProxyUrlForAccount(mother);
        const fastMother = await httpProto.setupMotherAndInviteHttp({
          profileDir: motherProfileDir,
          proxyUrl: motherHttpProxy,
          email: mother.email,
          ensureSharing: autoSetupMother,
          invitees: emailsToInvite,
          onLog: (step) => emitCarpoolEvent({ type: "log", level: "info", email: mother.email, message: `[阶段2 · 母号] ${step}` }),
        });
        if (fastMother && (fastMother.ok || !fastMother.fallbackToBrowser)) {
          motherRes = fastMother;
        } else if (fastMother?.reason) {
          emitCarpoolEvent({ type: "log", level: "info", email: mother.email, message: `[阶段2 · 母号] 纯 HTTP 通道转交独立浏览器（${fastMother.reason}）…` });
        }
      } catch { /* fallback to browser */ }
    }

    if (!motherRes) {
      const motherCtx = await prepareOffscreenProbeContext(motherId);
      if (!existsSync(motherCtx.profileDir) && autoLogin) {
        await ensureOffscreenSignedIn(motherId, {
          autoLogin,
          isCancelled: () => carpoolJobState.cancelled,
          onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email: mother.email, message: `[阶段2] ${msg}` }),
        });
      }
      const runMotherInvite = () => familyCarpool.setupMotherAndInvite({
        browser,
        profileDir: motherCtx.profileDir,
        account: motherCtx.account,
        bridgeProxyUrl: motherCtx.bridgeProxyUrl,
        chromePath: motherCtx.probeChromePath,
        edgePath: motherCtx.probeEdgePath,
        bravePath: motherCtx.probeBravePath,
        shardxBinaryPath: motherCtx.probeShardxPath,
        invitees: emailsToInvite,
        ensureSharing: autoSetupMother,
        onLog: (step) => emitCarpoolEvent({ type: "log", level: "info", email: mother.email, message: `[阶段2 · 母号] ${step}` }),
      });
      motherRes = await runMotherInvite();
      if (motherRes.status === "need_login" && autoLogin) {
        const login = await ensureOffscreenSignedIn(motherId, {
          autoLogin,
          isCancelled: () => carpoolJobState.cancelled,
          onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email: mother.email, message: `[阶段2] ${msg}` }),
        });
        if (login.ok) motherRes = await runMotherInvite();
      }
    }

    const famGroupId = mother.familyGroupId || motherRes.familyGroupId || `fam-${mother.id.slice(0, 8)}`;
    const famGroupName = mother.familyGroupName || `${mother.email.split("@")[0].slice(0, 14)} · Ultra`;
    if (motherRes.ok) {
      const mPatch = {
        checkedOn: localDateIso(),
        familyCheckedAt: new Date().toISOString(),
        familyGroupId: famGroupId,
        familyGroupName: famGroupName,
        familyRole: "manager",
      };
      if (Number.isInteger(motherRes.remainingSlots) && motherRes.remainingSlots >= 0) mPatch.familyRemainingSlots = motherRes.remainingSlots;
      if (motherRes.sharingEnabled && motherRes.sharingEnabled !== "unknown") mPatch.familySharingEnabled = motherRes.sharingEnabled;
      syncAccountCheckMetadata(motherId, mPatch);
      notifyMainRefresh();
    }

    if (!motherRes.ok) {
      emitCarpoolEvent({ type: "done", action: "run_loop", summary, message: `母号发邀请失败：${motherRes.reason || motherRes.error || "请检查母号登录态或家庭组资格"}` });
      return { ok: false, summary, motherResult: motherRes };
    }

    const invitedSet = new Set([
      ...(motherRes.invitedEmails || []),
      ...(motherRes.skippedAlready || []),
    ].map((e) => String(e || "").toLowerCase()));
    if (invitedSet.size === 0 && motherRes.ok) {
      for (const e of emailsToInvite) invitedSet.add(e);
    }
    summary.invitedEmails = [...invitedSet];
    emitCarpoolEvent({ type: "log", level: "ok", email: mother.email, message: `[阶段2] 母号已发出邀请：${summary.invitedEmails.length} 个（剩 ${motherRes.remainingSlots ?? "?"} 位）` });

    // Stage 3: 子号全并发直达接受邀请（优先纯 HTTP 5 并发秒入组，未登录/受阻经 2 路浏览器信号量兜底！）
    const acceptedLocalChildren = [];
    if (autoAcceptChildren && !carpoolJobState.cancelled) {
      const toAccept = readyChildren.filter((c) => invitedSet.has(c.email.toLowerCase()));
      if (toAccept.length > 0) {
        const acceptConc = fastHttp ? Math.min(5, toAccept.length) : Math.min(concurrency, toAccept.length);
        emitCarpoolEvent({ type: "stage", stage: 3, message: `阶段 3/4：${fastHttp ? "⚡ " : ""}${toAccept.length} 个库内子号直达接受邀请（并发 ${acceptConc}）…` });
        await runWithConcurrency(toAccept, acceptConc, async (ch) => {
          if (carpoolJobState.cancelled) return;
          try {
            const chProfileDir = accountProfileDir(ch);
            let accRes = null;

            const tryChildHttpAccept = async () => {
              if (!fastHttp || !existsSync(chProfileDir) || browser.isProfileRunning(chProfileDir)) return null;
              try {
                const chProxy = await resolveHttpProxyUrlForAccount(ch);
                return await httpProto.acceptFamilyInviteHttp({
                  profileDir: chProfileDir,
                  proxyUrl: chProxy,
                  email: ch.email,
                  motherEmail: mother.email,
                  onLog: (step) => emitCarpoolEvent({ type: "log", level: "info", email: ch.email, message: `[阶段3 · ${ch.email}] ${step}` }),
                });
              } catch {
                return null;
              }
            };

            const fastAcc = await tryChildHttpAccept();
            if (fastAcc && (fastAcc.ok || !fastAcc.fallbackToBrowser)) {
              accRes = fastAcc;
            }

            if (!accRes) {
              accRes = await probeBrowserSemaphore(async () => {
                const cCtx = await prepareOffscreenProbeContext(ch.id);
                if ((!existsSync(cCtx.profileDir) || fastAcc?.status === "need_login") && autoLogin) {
                  const login = await ensureOffscreenSignedIn(ch.id, {
                    autoLogin,
                    isCancelled: () => carpoolJobState.cancelled,
                    onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email: ch.email, message: `[阶段3] ${msg}` }),
                  });
                  // 补登完成后刚落盘新 Cookie，立刻尝试一次纯 HTTP 秒入组（省掉再启一次 Chrome）
                  if (login.ok && fastHttp) {
                    const retryHttp = await tryChildHttpAccept();
                    if (retryHttp && (retryHttp.ok || !retryHttp.fallbackToBrowser)) return retryHttp;
                  }
                }
                const runAccept = () => familyCarpool.acceptFamilyInviteForChild({
                  browser,
                  profileDir: cCtx.profileDir,
                  account: cCtx.account,
                  bridgeProxyUrl: cCtx.bridgeProxyUrl,
                  chromePath: cCtx.probeChromePath,
                  edgePath: cCtx.probeEdgePath,
                  bravePath: cCtx.probeBravePath,
                  shardxBinaryPath: cCtx.probeShardxPath,
                  onLog: (step) => emitCarpoolEvent({ type: "log", level: "info", email: ch.email, message: `[阶段3 · ${ch.email}] ${step}` }),
                });
                let bRes = await runAccept();
                if (bRes.status === "need_login" && autoLogin) {
                  const login = await ensureOffscreenSignedIn(ch.id, {
                    autoLogin,
                    isCancelled: () => carpoolJobState.cancelled,
                    onLog: (msg) => emitCarpoolEvent({ type: "log", level: "info", email: ch.email, message: `[阶段3] ${msg}` }),
                  });
                  if (login.ok) bRes = await runAccept();
                }
                return bRes;
              });
            }

            if (accRes.ok) {
              summary.acceptedEmails.push(ch.email);
              acceptedLocalChildren.push(ch);
              const cPatch = {
                checkedOn: localDateIso(),
                familyGroupId: famGroupId,
                familyGroupName: famGroupName,
                familyRole: "member",
                familyCheckedAt: new Date().toISOString(),
              };
              if (targetGroup) cPatch.accountGroup = targetGroup;
              syncAccountCheckMetadata(ch.id, cPatch);
              emitCarpoolEvent({ type: "log", level: "ok", email: ch.email, message: `[阶段3] ${accRes.mode === "http" ? "⚡ " : ""}${ch.email} 已成功入组！` });
              notifyMainRefresh();
            } else {
              summary.acceptFailed.push({ email: ch.email, reason: accRes.reason || accRes.error || accRes.status || "接受邀请失败" });
              emitCarpoolEvent({ type: "log", level: "err", email: ch.email, message: `[阶段3] ${ch.email} 入组失败：${accRes.reason || accRes.error || accRes.status}` });
            }
          } catch (err) {
            summary.acceptFailed.push({ email: ch.email, reason: String(err?.message || err) });
            emitCarpoolEvent({ type: "log", level: "err", email: ch.email, message: `[阶段3] ${ch.email} 异常：${String(err?.message || err)}` });
          }
        });
      }
    }

    // Stage 4: 子号 5 路并发重刷反重力套餐 Free → Google AI Ultra（~1.5s 全部完成）
    if (autoRefreshTier && acceptedLocalChildren.length > 0 && !carpoolJobState.cancelled) {
      emitCarpoolEvent({ type: "stage", stage: 4, message: `阶段 4/4：⚡ 正在并发为 ${acceptedLocalChildren.length} 个入组子号刷新反重力套餐（Free → Ultra）…` });
      const vaultHandle = getVault();
      vaultHandle.beginBatch();
      try {
        await runWithConcurrency(acceptedLocalChildren, Math.min(5, acceptedLocalChildren.length), async (ch) => {
          if (carpoolJobState.cancelled) return;
          const hasRt = Boolean(vaultHandle.get(ch.id)?.refreshToken);
          if (!hasRt) {
            emitCarpoolEvent({ type: "log", level: "warn", email: ch.email, message: `[阶段4] ${ch.email} 尚未保存 RT，跳过套餐刷新` });
            return;
          }
          try {
            const chk = await rtCheck({ accountId: ch.id, livePing: false });
            summary.refreshedEmails.push({ email: ch.email, tier: chk?.tierLabel || "" });
            emitCarpoolEvent({ type: "log", level: "ok", email: ch.email, message: `[阶段4] ${ch.email} 套餐已刷新 → ${chk?.tierLabel || chk?.checkStatus || "已检测"}` });
            notifyMainRefresh();
          } catch (err) {
            emitCarpoolEvent({ type: "log", level: "warn", email: ch.email, message: `[阶段4] ${ch.email} 刷新失败：${String(err?.message || err)}` });
          }
        });
      } finally {
        vaultHandle.endBatch();
      }
    }

    summary.cancelled = carpoolJobState.cancelled;
    emitCarpoolEvent({
      type: "done",
      action: "run_loop",
      cancelled: summary.cancelled,
      summary,
      message: `拼车闭环完成：清支付 ${summary.closedPayments.length} · 发邀请 ${summary.invitedEmails.length} · 已入组 ${summary.acceptedEmails.length} · 刷套餐 ${summary.refreshedEmails.length}`,
    });
    floating?.pushState();
    return { ok: true, summary };
  } finally {
    carpoolJobState = { running: false, cancelled: false, action: "" };
  }
}

async function handleCarpoolStop() {
  carpoolJobState.cancelled = true;
  return { ok: true, cancelled: true };
}

function applyCreditsProbePatch(accountId, res) {
  if (!res) return;
  const nowIso = new Date().toISOString();
  const patch = {};
  if (res.flow?.ok) {
    patch.flowCredits = res.flow.remaining ?? res.flow.credits ?? -1;
    patch.flowTotalCredits = res.flow.total ?? res.flow.totalCredits ?? -1;
    patch.flowResetAt = res.flow.resetAt || "";
    patch.flowTier = res.flow.tier || "";
    patch.flowCheckedAt = nowIso;
  }
  if (res.colab?.ok) {
    patch.colabCcu = res.colab.ccu;
    patch.colabTier = res.colab.tier || "";
    patch.colabEligibleGpus = Array.isArray(res.colab.eligibleGpus) ? res.colab.eligibleGpus : [];
    patch.colabCheckedAt = nowIso;
  }
  if (Object.keys(patch).length > 0) {
    patch.checkedOn = localDateIso();
    syncAccountCheckMetadata(accountId, patch);
  }
}

async function probeSingleCreditsSmart(accountId, { includeFlow = true, includeColab = true, autoLogin = true, isCancelled = null } = {}) {
  const s = getStore();
  const acc = s.get(accountId);
  const profileDir = accountProfileDir(acc);

  // v0.14.0 极速通道：优先 Cookie→HTTP 并行直读 Flow nzlxg + Colab ccu-info（~1.5–2.5s，零浏览器）
  if (existsSync(profileDir) && !browser.isProfileRunning(profileDir)) {
    try {
      const httpProxyUrl = await resolveHttpProxyUrlForAccount(acc);
      const fast = await httpProto.probeFlowAndColabHttp({
        profileDir,
        proxyUrl: httpProxyUrl,
        probeFlow: includeFlow,
        probeColab: includeColab,
      });
      if (fast && fast.signedIn && !fast.fallbackToBrowser) {
        return { accountId, email: acc.email, ...fast };
      }
    } catch { /* fallback to browser */ }
  }

  return probeBrowserSemaphore(async () => {
    const ctx = await prepareOffscreenProbeContext(accountId);
    if (!existsSync(ctx.profileDir) && autoLogin && !(typeof isCancelled === "function" && isCancelled())) {
      await ensureOffscreenSignedIn(accountId, { autoLogin, isCancelled });
    }
    const runProbe = () => creditsProbe.probeFlowAndColab({
      browser,
      profileDir: ctx.profileDir,
      account: ctx.account,
      bridgeProxyUrl: ctx.bridgeProxyUrl,
      chromePath: ctx.probeChromePath,
      edgePath: ctx.probeEdgePath,
      bravePath: ctx.probeBravePath,
      shardxBinaryPath: ctx.probeShardxPath,
      probeFlow: includeFlow,
      probeColab: includeColab,
    });
    let res = await runProbe();
    if (!res.signedIn && autoLogin && !(typeof isCancelled === "function" && isCancelled())) {
      const login = await ensureOffscreenSignedIn(accountId, { autoLogin, isCancelled });
      if (login.ok) res = await runProbe();
    }
    return { accountId, email: ctx.account.email, ...res };
  });
}

async function handleCreditsProbeAccount(args) {
  const accountId = String(args?.accountId || "").trim();
  if (!accountId) throw new Error("缺少账号标识。");
  const includeFlow = args?.includeFlow !== false;
  const includeColab = args?.includeColab !== false;
  const autoLogin = args?.autoLogin !== false;
  const res = await probeSingleCreditsSmart(accountId, { includeFlow, includeColab, autoLogin });
  applyCreditsProbePatch(accountId, res);
  notifyMainRefresh();
  floating?.pushState();
  return res;
}

async function handleCreditsProbeBatch(args) {
  if (creditsJobState.running) throw new Error("已有 Flow / Colab 积分批量探测任务正在运行。");
  const s = getStore();
  const ids = [...new Set((Array.isArray(args?.accountIds) ? args.accountIds : []).map((x) => String(x || "").trim()).filter(Boolean))];
  if (ids.length === 0) throw new Error("没有需要探测的账号。");
  const includeFlow = args?.includeFlow !== false;
  const includeColab = args?.includeColab !== false;
  const autoLogin = args?.autoLogin !== false;
  // 纯 HTTP 极速通道允许最高 12 并发，浏览器回落由 probeBrowserSemaphore(2) 兜底
  const concurrency = Math.max(1, Math.min(12, Number(args?.concurrency) || 10));

  creditsJobState = { running: true, cancelled: false };
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  emitCreditsEvent({ type: "start", total: ids.length, done: 0, message: `⚡ 启动极速协议批量测 ${ids.length} 个账号的 Flow / Colab 积分（并发 ${concurrency}）…` });

  try {
    const results = await runWithConcurrency(ids, concurrency, async (accountId) => {
      if (creditsJobState.cancelled) return { accountId, skipped: true, cancelled: true };
      const acc = s.list().find((a) => a.id === accountId);
      const email = acc?.email || accountId;
      try {
        const res = await probeSingleCreditsSmart(accountId, {
          includeFlow,
          includeColab,
          autoLogin,
          isCancelled: () => creditsJobState.cancelled,
        });
        applyCreditsProbePatch(accountId, res);
        done += 1;
        const ok = Boolean(res.flow?.ok || res.colab?.ok);
        if (ok) okCount += 1;
        else failCount += 1;
        const parts = [];
        if (res.flow?.ok) parts.push(`Flow ${res.flow.remaining}${res.flow.total > 0 ? "/" + res.flow.total : ""}`);
        if (res.colab?.ok) parts.push(`Colab ${res.colab.ccu} CCU (${res.colab.tier || "Free"})`);
        const fastTag = res.mode === "http" ? "⚡ " : "";
        emitCreditsEvent({
          type: "progress",
          total: ids.length,
          done,
          okCount,
          failCount,
          email,
          ok,
          message: ok ? `${fastTag}${email} → ${parts.join(" · ")}` : `${email} → ${res.signedIn ? "读取失败" : "未登录"}`,
        });
        notifyMainRefresh();
        return res;
      } catch (err) {
        done += 1;
        failCount += 1;
        emitCreditsEvent({
          type: "progress",
          total: ids.length,
          done,
          okCount,
          failCount,
          email,
          ok: false,
          message: `${email} → ${String(err?.message || err)}`,
        });
        return { accountId, email, ok: false, error: String(err?.message || err) };
      }
    });
    const cancelled = creditsJobState.cancelled;
    emitCreditsEvent({
      type: "done",
      total: ids.length,
      done,
      okCount,
      failCount,
      cancelled,
      message: cancelled ? `已手动停止（完成 ${done}/${ids.length}）` : `积分探测完成：成功 ${okCount}，失败 ${failCount}`,
    });
    floating?.pushState();
    return { ok: true, total: ids.length, done, okCount, failCount, cancelled, results };
  } finally {
    creditsJobState = { running: false, cancelled: false };
  }
}

async function handleCreditsProbeStop() {
  creditsJobState.cancelled = true;
  return { ok: true, cancelled: true };
}

async function handleProxyFailoverPreview(args) {
  const s = getStore();
  const accounts = s.list();
  const poolHandle = getProxyPool();
  const testLive = args?.testLive !== false;
  const deadProxyIds = [];

  if (testLive) {
    const boundProxyIds = [...new Set(
      accounts
        .filter((a) => a.networkMode === "proxy" && a.proxyId)
        .map((a) => a.proxyId),
    )];
    await runWithConcurrency(boundProxyIds, 6, async (proxyId) => {
      try {
        const res = await handleProxyPoolTest({ id: proxyId });
        if (!res?.item?.lastOk) deadProxyIds.push(proxyId);
      } catch {
        deadProxyIds.push(proxyId);
      }
    });
  } else {
    for (const item of poolHandle.list().items) {
      if (item.lastOk === false) deadProxyIds.push(item.id);
    }
  }

  const pool = poolHandle.list().items;
  const usedHosts = poolHandle.getAgyUsedHostMap();
  const plan = waveAMod.planProxyFailover({
    accounts,
    pool,
    usedHosts,
    deadProxyIds,
    options: {
      includeDead: args?.includeDead !== false,
      includeAgyConflict: Boolean(args?.includeAgyConflict),
      preferSameRegion: args?.preferSameRegion !== false,
      avoidAgyUsed: args?.avoidAgyUsed !== false,
      accountIds: Array.isArray(args?.accountIds) ? args.accountIds : [],
    },
  });
  return {
    ...plan,
    testedLive: testLive,
    deadProxyCount: deadProxyIds.length,
    poolItems: pool,
  };
}

async function handleProxyFailoverApply(args) {
  const replacements = Array.isArray(args?.replacements) ? args.replacements : [];
  if (replacements.length === 0) throw new Error("没有可执行的故障转移替换项。");
  const s = getStore();
  const poolHandle = getProxyPool();
  let appliedCount = 0;
  const errors = [];
  for (const item of replacements) {
    const accountId = String(item?.accountId || "").trim();
    const newProxyId = String(item?.newProxyId || "").trim();
    if (!accountId || !newProxyId) continue;
    try {
      const entry = poolHandle.getSecret(newProxyId);
      if (!entry) throw new Error("目标代理不存在");
      const label = entry.name && entry.name !== entry.maskedUrl
        ? `${entry.name} (${entry.maskedUrl})`
        : entry.maskedUrl;
      const patch = {
        networkMode: "proxy",
        proxyId: newProxyId,
        proxyLabel: label,
      };
      if (entry.exitRegion) patch.exitRegion = entry.exitRegion;
      syncAccountCheckMetadata(accountId, patch);
      appliedCount += 1;
    } catch (err) {
      errors.push({ accountId, error: String(err?.message || err) });
    }
  }
  notifyMainRefresh();
  floating?.pushState();
  return { ok: true, appliedCount, errors };
}

// ---------------------------------------------------------------- IPC 分发

const handlers = {
  workspace_data: handleWorkspaceData,
  save_account: handleSaveAccount,
  rename_account_email: handleRenameAccountEmail,
  quick_update_account: handleQuickUpdateAccount,
  delete_account: handleDeleteAccount,
  batch_delete_accounts: handleBatchDeleteAccounts,
  trash_list: handleTrashList,
  trash_restore: handleTrashRestore,
  trash_clear: handleTrashClear,
  notify_desktop: handleNotifyDesktop,
  custom_group_create: handleCustomGroupCreate,
  custom_group_rename: handleCustomGroupRename,
  custom_group_delete: handleCustomGroupDelete,
  custom_group_assign: handleCustomGroupAssign,
  import_csv: async (args) => {
    const s = getStore();
    const res = s.importCsv(String(args?.contents || ""), { returnRtCandidates: true });
    const rtCandidates = Array.isArray(res.rtCandidates) ? res.rtCandidates : [];
    let rtSaved = 0;
    const rtSavedAccountIds = [];
    const rtMismatched = [];
    const rtInvalid = [];
    if (rtCandidates.length > 0) {
      const verifyRt = Boolean(args?.verifyRt);
      for (const item of rtCandidates) {
        try {
          const r = await rtSave({
            accountId: item.accountId,
            email: item.email,
            refreshToken: item.refreshToken,
            clientLabel: "antigravity",
            verifyIdentity: verifyRt,
          });
          if (r?.mismatch) rtMismatched.push(r);
          else if (r?.saved) {
            rtSaved += 1;
            if (item.accountId) rtSavedAccountIds.push(item.accountId);
          }
        } catch (err) {
          rtInvalid.push({ email: item.email, error: String(err.message || err) });
        }
      }
    }
    floating?.pushState();
    return {
      created: res.created,
      updated: res.updated,
      unchanged: res.unchanged,
      rtSaved,
      rtSavedAccountIds,
      rtMismatched,
      rtInvalid,
    };
  },
  preview_batch_cards: handlePreviewBatchCards,
  import_batch_cards: handleImportBatchCards,
  match_account_list: handleMatchAccountList,
  extract_emails_from_file: handleExtractEmailsFromFile,
  export_accounts_csv: handleExportAccountsCsv,
  account_copy_bundle: handleAccountCopyBundle,
  account_copy_proxy: handleAccountCopyProxy,
  export_accounts_bundle: handleExportAccountsBundle,
  export_agy_batch_json: handleExportAgyBatchJson,
  export_proxy_lines: handleExportProxyLines,
  delete_banned_accounts: handleDeleteBannedAccounts,
  probe_family_group: handleProbeFamilyGroup,
  apply_family_group: handleApplyFamilyGroup,
  family_update_member: handleFamilyUpdateMember,
  family_rename_group: handleFamilyRenameGroup,
  open_account: handleOpenAccount,
  open_account_url: handleOpenAccountUrl,
  close_account: handleCloseAccount,
  verify_antigravity: handleVerifyAntigravity,
  probe_profile_info: handleProbeProfileInfo,
  probe_payment_details: handleProbePaymentDetails,
  close_payment_profile: handleClosePaymentProfile,
  probe_verify_method: handleProbeVerifyMethod,
  autofill_birthday: handleAutoFillBirthday,
  account_toggle_tag: handleAccountToggleTag,
  scan_verify_blockers: handleScanVerifyBlockers,
  settings_get: async () => getSettingsStore().get(),
  settings_save: async (args) => {
    const saved = getSettingsStore().save(args);
    invalidateEnvCache("all");
    scheduleNextAutoQuota();
    floating?.pushState();
    syncMainTitleBarOverlay(saved?.theme);
    return saved;
  },
  oauth_client_get: async () => rt.getDefaultClientSummary(),
  oauth_client_save: async (args) => {
    if (!oauthClientStore) throw new Error("OAuth 凭据库尚未就绪，请稍后重试。");
    const saved = oauthClientStore.save({
      clientId: String(args?.clientId || "").trim(),
      clientSecret: String(args?.clientSecret || "").trim(),
      keepExistingSecret: Boolean(args?.keepExistingSecret),
    });
    return rt.setDefaultClientCredentials(saved);
  },
  oauth_client_clear: async () => {
    if (!oauthClientStore) throw new Error("OAuth 凭据库尚未就绪，请稍后重试。");
    oauthClientStore.clear();
    return rt.setDefaultClientCredentials({ clientId: "", clientSecret: "" });
  },
  oauth_client_import_json: async (args) => {
    if (!oauthClientStore) throw new Error("OAuth 凭据库尚未就绪，请稍后重试。");
    let rawText = String(args?.text || "").trim();
    let pickedFile = "";
    if (!rawText) {
      const pick = await dialog.showOpenDialog(window || null, {
        title: "选择 Google OAuth 客户端 JSON 凭据文件",
        properties: ["openFile"],
        filters: [
          { name: "JSON / 配置文件", extensions: ["json", "txt", "env"] },
          { name: "所有文件", extensions: ["*"] },
        ],
      });
      if (pick.canceled || !pick.filePaths?.length) return { canceled: true };
      pickedFile = pick.filePaths[0];
      rawText = readFileSync(pickedFile, "utf8");
    }
    const parsed = rt.parseOAuthClientJson(rawText);
    let summary = rt.getDefaultClientSummary();
    if (args?.autoSave !== false) {
      const saved = oauthClientStore.save({
        clientId: parsed.clientId,
        clientSecret: parsed.clientSecret,
        keepExistingSecret: !parsed.clientSecret,
      });
      summary = rt.setDefaultClientCredentials(saved);
    }
    return { canceled: false, pickedFile, parsed, summary };
  },
  oauth_client_test: async (args) => {
    const cur = rt.resolveDefaultClientCredentials();
    const clientId = String(args?.clientId || "").trim() || cur.clientId;
    const clientSecret = String(args?.clientSecret || "").trim() || cur.clientSecret;
    const doFetch = async (url, options) => {
      try {
        return await net.fetch(url, options);
      } catch (err) {
        if (err?.name === "AbortError") throw err;
        return fetch(url, options);
      }
    };
    return rt.testOAuthClientCredentials({ clientId, clientSecret }, doFetch);
  },
  oauth_client_detect_local: async (args) => {
    if (!oauthClientStore) throw new Error("OAuth 凭据库尚未就绪，请稍后重试。");
    let customDir = String(args?.customDir || "").trim();
    if (args?.pickDir && !customDir) {
      const pick = await dialog.showOpenDialog(window || null, {
        title: "选择 Antigravity 安装目录或 language_server.exe",
        properties: ["openDirectory", "openFile"],
      });
      if (pick.canceled || !pick.filePaths?.length) return { canceled: true };
      customDir = pick.filePaths[0];
    }
    const doFetch = async (url, options) => {
      try {
        return await net.fetch(url, options);
      } catch (err) {
        if (err?.name === "AbortError") throw err;
        return fetch(url, options);
      }
    };
    const detected = await oauthDetect.detectLocalOAuthClient({ fetchImpl: doFetch, customDir });
    if (!detected.ok) {
      return {
        ok: false,
        code: detected.code || "not_found",
        elapsedMs: detected.elapsedMs || 0,
        message: detected.message || "未检测到可用的本机 OAuth 客户端。",
        availability: oauthDetect.probeLocalOAuthAvailability(),
      };
    }
    let summary = rt.getDefaultClientSummary();
    if (args?.autoSave !== false) {
      const saved = oauthClientStore.save({
        clientId: detected.clientId,
        clientSecret: detected.clientSecret,
      });
      summary = rt.setDefaultClientCredentials(saved);
    }
    return {
      ok: true,
      source: detected.source,
      sourceLabel: detected.sourceLabel,
      elapsedMs: detected.elapsedMs,
      message: detected.message,
      summary,
      availability: oauthDetect.probeLocalOAuthAvailability(),
    };
  },
  oauth_client_export_share_token: async () => {
    const cur = rt.resolveDefaultClientCredentials();
    if (!cur.clientId || !cur.clientSecret) {
      throw new Error("当前尚未配置完整的 OAuth Client ID 与 Secret，请先自动识别或填写保存后再复制口令。");
    }
    return {
      token: oauthDetect.encodeOAuthShareToken(cur),
    };
  },
  ext_list: async () => {
    const cfg = getSettingsStore().get();
    return verifyMod.listInstalledExtensions(getStore().directory, cfg.customQrExtensionDir || "");
  },
  ext_install_dir: async (args) => {
    let dirPath = String(args?.dirPath || "").trim();
    if (!dirPath) {
      const pick = await dialog.showOpenDialog(window || null, {
        title: "选择包含 manifest.json 的 Chrome 扩展文件夹",
        properties: ["openDirectory"],
      });
      if (pick.canceled || !pick.filePaths?.length) return { canceled: true };
      dirPath = pick.filePaths[0];
    }
    const installed = verifyMod.installExtensionFromDirectory(dirPath, getStore().directory);
    getSettingsStore().save({ customQrExtensionDir: installed.path });
    return {
      canceled: false,
      installed,
      extensions: verifyMod.listInstalledExtensions(getStore().directory, installed.path),
    };
  },
  ext_install_zip: async (args) => {
    let zipPath = String(args?.zipPath || "").trim();
    if (!zipPath) {
      const pick = await dialog.showOpenDialog(window || null, {
        title: "选择 Chrome 扩展压缩包 (.zip)",
        properties: ["openFile"],
        filters: [{ name: "ZIP 压缩包", extensions: ["zip"] }],
      });
      if (pick.canceled || !pick.filePaths?.length) return { canceled: true };
      zipPath = pick.filePaths[0];
    }
    const installed = verifyMod.installExtensionFromZip(zipPath, getStore().directory);
    getSettingsStore().save({ customQrExtensionDir: installed.path });
    return {
      canceled: false,
      installed,
      extensions: verifyMod.listInstalledExtensions(getStore().directory, installed.path),
    };
  },
  ext_select_active: async (args) => {
    const extPath = String(args?.path || "").trim();
    getSettingsStore().save({ customQrExtensionDir: extPath });
    return verifyMod.listInstalledExtensions(getStore().directory, extPath);
  },
  ext_remove: async (args) => {
    const extPath = String(args?.path || "").trim();
    const res = verifyMod.removeInstalledExtension(extPath, getStore().directory);
    const curCustom = getSettingsStore().get().customQrExtensionDir || "";
    if (curCustom && path.resolve(curCustom).toLowerCase() === path.resolve(extPath).toLowerCase()) {
      getSettingsStore().save({ customQrExtensionDir: "" });
    }
    return {
      ...res,
      extensions: verifyMod.listInstalledExtensions(getStore().directory, getSettingsStore().get().customQrExtensionDir || ""),
    };
  },
  default_chrome_status: async (args) => {
    const kind = String(args?.browserKind || "").trim().toLowerCase();
    if (kind && ["chrome", "edge", "brave"].includes(kind)) {
      return getDefaultChrome(kind).getStatus();
    }
    return getCachedDefaultChromeStatus(true);
  },
  default_chrome_activate: async (args) => {
    const accountId = String(args?.accountId || "").trim();
    if (!accountId) throw new Error("缺少账号标识。");
    const browserKind = String(args?.browserKind || "").trim().toLowerCase();
    const account = getStore().get(accountId);
    const sourceProfileDir = accountProfileDir(account);
    if (browser.isProfileRunning(sourceProfileDir)) {
      throw new Error(`账号 ${account.email} 的独立浏览器窗口正在运行，请先关闭该窗口再设为默认浏览器数据。`);
    }
    const res = getDefaultChrome(browserKind).activateAccount({
      account,
      sourceProfileDir,
      writeBackPrevious: Boolean(args?.writeBackPrevious),
      forceClose: Boolean(args?.forceClose),
    });
    invalidateEnvCache("defaultChrome");
    notifyMainRefresh();
    return res;
  },
  default_chrome_restore: async (args) => {
    const browserKind = String(args?.browserKind || "").trim().toLowerCase();
    const res = getDefaultChrome(browserKind).restoreOriginal({
      writeBackCurrent: Boolean(args?.writeBackCurrent),
      forceClose: Boolean(args?.forceClose),
    });
    invalidateEnvCache("defaultChrome");
    notifyMainRefresh();
    return res;
  },
  default_chrome_open_verify: async (args) => {
    const cfg = getSettingsStore().get();
    const browserKind = ["chrome", "edge", "brave"].includes(String(args?.browserKind || "").trim().toLowerCase())
      ? String(args.browserKind).trim().toLowerCase()
      : (cfg.defaultBrowserTarget || "chrome");
    const exePath = browser.findBrowserBinary(browserKind, {
      chromePath: cfg.chromePath || "",
      edgePath: cfg.edgePath || "",
      bravePath: cfg.bravePath || "",
    });
    if (!exePath) {
      throw new Error(`未找到本机 ${browserKind} 安装路径，请在全局设置里配置路径。`);
    }
    const targetUrl = String(args?.url || "https://myaccount.google.com/").trim() || "https://myaccount.google.com/";
    const { spawn } = require("node:child_process");
    const child = spawn(exePath, [targetUrl], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    child.unref();
    return { ok: true, chromeExe: exePath, browserKind, url: targetUrl, pid: child.pid || 0 };
  },
  browsers_detect: async () => {
    const cfg = getSettingsStore().get();
    return {
      installed: browser.detectInstalledBrowsers({
        chromePath: cfg.chromePath || "",
        edgePath: cfg.edgePath || "",
        bravePath: cfg.bravePath || "",
        shardxPath: getShardXRuntime(false).binaryPath || "",
      }),
      defaultTarget: cfg.defaultBrowserTarget || "chrome",
      statuses: {
        chrome: getDefaultChrome("chrome").getStatus(),
        edge: getDefaultChrome("edge").getStatus(),
        brave: getDefaultChrome("brave").getStatus(),
      },
    };
  },
  windows_tile: async (args) => windowTiler.tileRunningBrowserWindows({
    profilesRoot: getStore().profilesRoot(),
    action: String(args?.action || "tile"),
    gap: args?.gap ?? 6,
  }),
  proxy_failover_preview: handleProxyFailoverPreview,
  proxy_failover_apply: handleProxyFailoverApply,
  carpool_probe_payments: handleCarpoolProbePayments,
  carpool_setup_mother: handleCarpoolSetupMother,
  carpool_close_child_payments: handleCarpoolCloseChildPayments,
  carpool_run_loop: handleCarpoolRunLoop,
  carpool_stop: handleCarpoolStop,
  credits_probe_account: handleCreditsProbeAccount,
  credits_probe_batch: handleCreditsProbeBatch,
  credits_probe_stop: handleCreditsProbeStop,
  open_system_default_apps: async () => {
    if (process.platform === "win32") {
      await shell.openExternal("ms-settings:defaultapps");
      return { ok: true };
    }
    return { ok: false };
  },
  antigravity_detect: async () => getCachedAntigravityEnv(true),
  antigravity_pick_exe: async () => {
    const pick = await dialog.showOpenDialog(window || null, {
      title: "选择 Antigravity.exe 可执行文件",
      properties: ["openFile"],
      filters: [{ name: "可执行文件", extensions: ["exe"] }],
    });
    if (pick.canceled || !pick.filePaths?.length) return { canceled: true };
    const exePath = pick.filePaths[0];
    getSettingsStore().save({ antigravityExePath: exePath });
    return { canceled: false, exePath, env: getCachedAntigravityEnv(true) };
  },
  antigravity_switch: async (args) => {
    const accountId = String(args?.accountId || "").trim();
    if (!accountId) throw new Error("缺少账号标识。");
    const account = getStore().get(accountId);
    const switcher = getAntigravitySwitcher();
    const env = switcher.detectEnvironment();
    const reqStrategy = String(args?.strategy || "auto");
    const willInject = reqStrategy !== "default_chrome_launch"
      && (reqStrategy !== "auto" || env.supportsDirectSwitch);

    let accessToken = "";
    let refreshToken = "";
    let expiresAtSec = 0;
    let idToken = "";
    let projectId = "";

    if (willInject) {
      const rec = getVault().get(accountId);
      if (rec?.refreshToken) {
        refreshToken = rec.refreshToken;
        projectId = rec.projectId || "";
        try {
          const doFetch = await transportForAccount(accountId);
          const ensured = await rtEnsureToken(accountId, doFetch);
          accessToken = ensured.record.accessToken || "";
          expiresAtSec = ensured.record.expiresAt ? Math.floor(Date.parse(ensured.record.expiresAt) / 1000) : 0;
          idToken = ensured.record.idToken || "";
          if (!projectId && ensured.record.projectId) projectId = ensured.record.projectId;
        } catch (err) {
          if (rec.accessToken) {
            accessToken = rec.accessToken;
            expiresAtSec = rec.expiresAt ? Math.floor(Date.parse(rec.expiresAt) / 1000) : 0;
          } else {
            throw err;
          }
        }
      } else if (reqStrategy !== "auto") {
        throw new Error(`账号 ${account.email} 尚未保存 RT，无法直写切号。`);
      }
    }

    const res = switcher.switchAndLaunch({
      account,
      accessToken,
      refreshToken,
      expiresAtSec,
      idToken,
      projectId,
      sourceProfileDir: accountProfileDir(account),
      strategy: reqStrategy,
      forceClose: args?.forceClose !== false,
      launch: args?.launch !== false,
    });
    invalidateEnvCache("antigravityEnv");
    invalidateEnvCache("defaultChrome");
    if (window && !window.isDestroyed()) {
      try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
    }
    return res;
  },
  antigravity_import_current: async () => {
    const auth = getAntigravitySwitcher().readCurrentAuth();
    let email = String(auth.email || "").trim().toLowerCase();
    if (!email && auth.accessToken) {
      try {
        const id = await rt.fetchIdentity(auth.accessToken, net.fetch.bind(net));
        if (id?.email) email = id.email;
      } catch { /* ignore */ }
    }
    if (!email) {
      throw new Error("读取到 RT 但未能识别归属邮箱，请在「RT / CPA」弹窗中手动导入。");
    }
    const s = getStore();
    const { account, created } = s.ensureByEmail(email);
    const defaultClient = rt.clientByLabel("antigravity");
    const rec = {
      email: account.email,
      refreshToken: auth.refreshToken,
      accessToken: auth.accessToken || "",
      expiresAt: auth.expiresAtSec ? new Date(auth.expiresAtSec * 1000).toISOString() : "",
      clientId: defaultClient?.clientId || "",
      clientSecret: defaultClient?.clientSecret || "",
      clientLabel: "antigravity",
      scope: rt.DEFAULT_SCOPE,
      savedAt: new Date().toISOString(),
    };
    getVault().put(account.id, rec);
    syncAccountCheckMetadata(account.id, { authorization: "authorized" });
    return { ok: true, created, accountId: account.id, email: account.email };
  },
  cdeck_export_backup: async (args) => {
    const passphrase = String(args?.passphrase || "");
    if (passphrase.length < backupCdeckMod.MIN_PASSPHRASE_LEN) {
      throw new Error(`加密口令至少需要 ${backupCdeckMod.MIN_PASSPHRASE_LEN} 个字符。`);
    }
    const stamp = localDateIso().replace(/-/g, "");
    const pick = await dialog.showSaveDialog(window || null, {
      title: "导出跨机加密整库备份 (.cdeck)",
      defaultPath: `ChromeDeck-Backup-${stamp}.cdeck`,
      filters: [{ name: "ChromeDeck 加密备份 (*.cdeck)", extensions: ["cdeck"] }],
    });
    if (pick.canceled || !pick.filePath) return { canceled: true };
    const snapshot = backupCdeckMod.collectWorkspaceSnapshot({
      store: getStore(),
      secretsVault: getSecretsVault(),
      rtVault: getVault(),
      proxyPool: getProxyPool(),
      settingsStore: getSettingsStore(),
      oauthClientStore,
      appVersion: APP_VERSION,
    });
    const out = backupCdeckMod.writeEncryptedBackupFile(pick.filePath, snapshot, passphrase);
    return { canceled: false, ...out, counts: snapshot.counts };
  },
  cdeck_import_backup: async (args) => {
    const passphrase = String(args?.passphrase || "");
    const mode = args?.mode === "replace" ? "replace" : "merge";
    if (!passphrase) throw new Error("请输入备份文件的解密口令。");
    const pick = await dialog.showOpenDialog(window || null, {
      title: "选择要还原的 ChromeDeck 加密备份 (.cdeck)",
      properties: ["openFile"],
      filters: [{ name: "ChromeDeck 加密备份 (*.cdeck)", extensions: ["cdeck"] }],
    });
    if (pick.canceled || !pick.filePaths?.length) return { canceled: true };
    const payload = backupCdeckMod.readEncryptedBackupFile(pick.filePaths[0], passphrase);
    const stats = backupCdeckMod.restoreWorkspaceSnapshot(payload, {
      store: getStore(),
      secretsVault: getSecretsVault(),
      rtVault: getVault(),
      proxyPool: getProxyPool(),
      settingsStore: getSettingsStore(),
      oauthClientStore,
      mode,
    });
    if (oauthClientStore) {
      rt.setDefaultClientCredentials(oauthClientStore.get());
    }
    scheduleNextAutoQuota();
    floating?.pushState();
    return { canceled: false, filePath: pick.filePaths[0], exportedAt: payload.exportedAt || "", stats };
  },
  check_github_update: async (args) => {
    const doFetch = async (url, options) => {
      try {
        return await net.fetch(url, options);
      } catch (err) {
        if (err?.name === "AbortError") throw err;
        return fetch(url, options);
      }
    };
    return updaterMod.checkLatestRelease({
      currentVersion: APP_VERSION,
      force: Boolean(args?.force),
      fetchImpl: doFetch,
    });
  },
  open_external_url: async (args) => {
    const raw = String(args?.url || "").trim();
    if (!/^https:\/\//i.test(raw)) throw new Error("仅允许打开 https:// 外部链接。");
    await shell.openExternal(raw);
    return { opened: true };
  },
  batch_apply_accounts: handleBatchApplyAccounts,
  proxy_pool_list: async () => getProxyPool().list(),
  proxy_pool_import: async (args) => getProxyPool().importBatch(String(args?.text || "")),
  proxy_pool_upsert: handleProxyPoolUpsert,
  proxy_pool_delete: handleProxyPoolDelete,
  proxy_pool_test: handleProxyPoolTest,
  proxy_pool_test_all: handleProxyPoolTestAll,
  proxy_pool_assign: handleProxyPoolAssign,
  proxy_pool_copy: handleProxyPoolCopy,
  proxy_pool_reclaim_preview: handleProxyPoolReclaimPreview,
  proxy_pool_reclaim_apply: handleProxyPoolReclaimApply,
  proxy_pool_mark_agy_used: async (args) => {
    const entries = Array.isArray(args?.entries) ? args.entries : [];
    const res = getProxyPool().markAgyUsed(entries);
    return { ...res, items: getProxyPool().list().items };
  },
  proxy_pool_release_agy_used: async (args) => {
    const res = getProxyPool().releaseAgyUsed({
      proxyIds: Array.isArray(args?.proxyIds) ? args.proxyIds : [],
      hosts: Array.isArray(args?.hosts) ? args.hosts : [],
    });
    return { ...res, items: getProxyPool().list().items };
  },
  proxy_pool_import_agy_used: async (args) => {
    const res = getProxyPool().importAgyUsedHosts(String(args?.text || ""), String(args?.note || "历史导入"));
    return { ...res, items: getProxyPool().list().items };
  },
  fivesim_get_config: async () => getFiveSimStore().getPublic(),
  fivesim_save_config: async (args) => {
    const saved = getFiveSimStore().save(args);
    floating?.pushState();
    return saved;
  },
  fivesim_profile: handleFiveSimProfile,
  fivesim_prices: handleFiveSimPrices,
  fivesim_buy: handleFiveSimBuy,
  fivesim_check: handleFiveSimCheck,
  fivesim_cancel: handleFiveSimCancel,
  fivesim_ban: handleFiveSimBan,
  fivesim_finish: handleFiveSimFinish,
  fingerprint_runtime_info: async () => getShardXRuntime(),
  fingerprint_preview: async (args) => {
    const runtime = getShardXRuntime();
    return fingerprintMod.buildShardXProfileConfig(args || {}, {
      fingerprintsDir: runtime.fingerprintsDir,
    }).summary;
  },
  fingerprint_random: async () => {
    const runtime = getShardXRuntime();
    const list = runtime.windowsTemplates || [];
    const seed = fingerprintMod.randomSeed();
    const picked = list.length > 0 ? list[seed % list.length] : null;
    return { seed, templateId: picked ? picked.id : "" };
  },
  open_fingerprint_check: async (args) => handleOpenAccountUrl({
    id: args?.id,
    url: args?.url || "https://www.browserscan.net/",
    openFloating: false,
  }),
  running_profiles: async () => browser.runningProfilesAsync(getStore().profilesRoot()),
  open_data_dir: handleOpenDataDir,
  open_profile_dir: handleOpenProfileDir,
  clean_profile_cache: handleCleanProfileCache,
  save_usage: async (args) => { getStore().saveUsage(String(args?.id || ""), args?.draft || {}); return { ok: true }; },
  import_usage: async (args) => getStore().importUsageCsv(String(args?.contents || "")),
  usage_details: async (args) => getStore().usageDetails(String(args?.id || "")),
  secrets_status: handleSecretsStatus,
  secrets_get: handleSecretsGet,
  secrets_copy_field: handleSecretsCopyField,
  totp_code: handleTotpCode,
  totp_for_account: handleTotpForAccount,
  floating_open: handleFloatingOpen,
  floating_close: handleFloatingClose,
  detect_local_proxies: handleDetectLocalProxies,
  test_proxy: handleTestProxy,
  rt_status: rtStatus,
  rt_import: rtImport,
  rt_save: rtSave,
  rt_verify_token: rtVerifyToken,
  rt_delete: rtDelete,
  rt_get_secret: rtGetSecret,
  rt_check: rtCheck,
  open_validation_url: handleOpenValidationUrl,
  rt_refresh: rtRefresh,
  rt_quota: rtQuota,
  rt_quota_quick: rtQuotaQuick,
  auto_quota_status: async () => ({ ...autoQuotaState }),
  auto_quota_toggle: async (args) => {
    const enabled = args?.enabled != null ? Boolean(args.enabled) : !autoQuotaState.enabled;
    const intervalMin = args?.intervalMin != null ? Number(args.intervalMin) : autoQuotaState.intervalMin;
    getSettingsStore().save({ autoQuotaEnabled: enabled, autoQuotaIntervalMin: intervalMin });
    scheduleNextAutoQuota();
    return { ...autoQuotaState };
  },
  auto_quota_run_now: async () => runAutoQuotaSweep({ manual: true }),
  rt_oauth_start: rtOAuthStart,
  rt_oauth_manual_callback: rtOAuthManualCallback,
  rt_oauth_cancel: rtOAuthCancel,
  rt_batch_run: rtBatchRun,
  rt_batch_cancel: rtBatchCancel,
  rt_export: rtExport,
  rt_export_cpa: rtExportCpa,
  autofill_field: async (args) => autofill.fillSingleField(String(args?.accountId || ""), String(args?.fieldType || ""), { autoSubmit: Boolean(args?.autoSubmit) }),
  autofill_start: async (args) => autofill.startAutoFill(String(args?.accountId || "")),
  autofill_stop: async () => autofill.stopAutoFill(),
  auto_oauth_start: async (args) => autoOAuth.startBatch(args || {}),
  auto_oauth_cancel: async () => autoOAuth.cancel(),
  auto_oauth_state: async () => autoOAuth.getState(),
  queue_enqueue: async (args) => getVerifyQueue().enqueue(Array.isArray(args?.accountIds) ? args.accountIds : []),
  queue_start: async (args) => getVerifyQueue().start(args || {}),
  queue_pause: async () => getVerifyQueue().pause(),
  queue_status: async (args) => (args?.clearCompleted ? getVerifyQueue().clearCompleted() : getVerifyQueue().status()),
};

const floatingHandlers = {
  get_state: async () => floating.buildCurrentState(),
  totp_tick: async () => {
    const id = floating.getCurrentAccountId();
    if (!id) return null;
    const payload = getFloatingPayload(id);
    if (!payload) return null;
    return {
      accountId: payload.accountId,
      totp: payload.totp,
      running: payload.running,
      rtAuthorized: payload.rtAuthorized,
      rtHasToken: payload.rtHasToken,
      rtLastError: payload.rtLastError,
      antigravityState: payload.antigravityState,
      ageStatus: payload.ageStatus,
      tags: payload.tags,
      checkStatus: payload.checkStatus,
      pingStatus: payload.pingStatus,
      tierLabel: payload.tierLabel,
      ineligibleCode: payload.ineligibleCode,
      oauthPending: payload.oauthPending,
      autofillActive: payload.autofillActive,
    };
  },
  step: async (args) => {
    if (autofill && autofill.getAutoFillState().active) {
      autofill.stopAutoFill("已切换账号，自动填表已停止。");
    }
    floating.stepAccount(Number(args?.delta) >= 0 ? 1 : -1);
    return floating.buildCurrentState();
  },
  select_account: async (args) => {
    if (autofill && autofill.getAutoFillState().active) {
      autofill.stopAutoFill("已切换账号，自动填表已停止。");
    }
    floating.selectAccount(String(args?.accountId || ""));
    return floating.buildCurrentState();
  },
  list_accounts: async () => floating.listAccounts(),
  toggle_running_only: async (args) => {
    floating.toggleRunningOnly(typeof args?.enabled === "boolean" ? args.enabled : undefined);
    return floating.buildCurrentState();
  },
  open_quick_url: async (args) => {
    const id = floating.getCurrentAccountId();
    if (!id) throw new Error("当前没有选中的账号。");
    return handleOpenAccountUrl({ id, url: String(args?.url || ""), openFloating: false });
  },
  set_opacity: async (args) => floating.setOpacity(args?.opacity),
  toggle_pin: async () => floating.togglePin(),
  toggle_compact: async () => floating.toggleCompact(),
  close: async () => {
    if (autofill && autofill.getAutoFillState().active) {
      autofill.stopAutoFill();
    }
    return floating.close();
  },
  get_rt: async () => {
    const id = floating.getCurrentAccountId();
    if (!id) throw new Error("当前没有选中的账号。");
    return rtGetSecret({ accountId: id });
  },
  fill_field: async (args) => {
    const id = floating.getCurrentAccountId();
    if (!id) throw new Error("当前没有选中的账号。");
    return autofill.fillSingleField(id, String(args?.fieldType || ""), {
      autoSubmit: Boolean(args?.autoSubmit),
    });
  },
  autofill_toggle: async () => {
    const id = floating.getCurrentAccountId();
    if (!id) throw new Error("当前没有选中的账号。");
    const cur = autofill.getAutoFillState();
    if (cur.active && cur.accountId === id) {
      return autofill.stopAutoFill("已手动停止自动填登录。");
    }
    return autofill.startAutoFill(id);
  },
  open_chrome: async (args) => {
    const id = floating.getCurrentAccountId();
    if (!id) throw new Error("当前没有选中的账号。");
    await handleOpenAccount({ id, openFloating: false, autoFill: Boolean(args?.autoFill) });
    if (window && !window.isDestroyed()) {
      try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
    }
    return floating.buildCurrentState();
  },
  verify_antigravity: async (args) => {
    const id = floating.getCurrentAccountId();
    if (!id) throw new Error("当前没有选中的账号。");
    const res = await handleVerifyAntigravity({
      id,
      openFloating: false,
      autoFill: args?.autoFill !== false,
    });
    if (window && !window.isDestroyed()) {
      try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
    }
    floating.pushState();
    return res;
  },
  toggle_tag: async (args) => {
    const id = floating.getCurrentAccountId();
    if (!id) throw new Error("当前没有选中的账号。");
    const res = await handleAccountToggleTag({
      accountId: id,
      tag: String(args?.tag || "").trim(),
      force: args?.force,
    });
    return { ...res, state: floating.buildCurrentState() };
  },
  start_oauth: async (args, sender) => {
    const id = floating.getCurrentAccountId();
    if (!id) throw new Error("当前没有选中的账号。");
    const res = await rtOAuthStart({
      accountId: id,
      clientLabel: "antigravity",
      openFloating: false,
      autoFill: args?.autoFill !== false,
    }, sender);
    if (window && !window.isDestroyed()) {
      try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
    }
    floating.pushState();
    return res;
  },
  cancel_oauth: async () => {
    if (autofill && autofill.getAutoFillState().active) {
      autofill.stopAutoFill();
    }
    return rtOAuthCancel();
  },
  fivesim_get_config: async () => getFiveSimStore().getPublic(),
  fivesim_profile: handleFiveSimProfile,
  fivesim_buy: handleFiveSimBuy,
  fivesim_check: handleFiveSimCheck,
  fivesim_cancel: handleFiveSimCancel,
  fivesim_ban: handleFiveSimBan,
  fivesim_finish: handleFiveSimFinish,
  open_fivesim_config: async () => {
    if (window && !window.isDestroyed()) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
      try { window.webContents.send("account-workspace:open-fivesim"); } catch { /* ignore */ }
      return { opened: true };
    }
    return { opened: false };
  },
};

let window;
let recreateMainWindow = null;
const DARK_THEME_IDS = new Set(["obsidian", "aurora", "nordic"]);

function syncMainTitleBarOverlay(themeId) {
  if (!window || window.isDestroyed()) return;
  const isDark = DARK_THEME_IDS.has(String(themeId || "cobalt"));
  try {
    if (typeof window.setTitleBarOverlay === "function") {
      window.setTitleBarOverlay({
        color: "#00000000",
        symbolColor: isDark ? "#c8cee0" : "#3a4150",
        height: 42,
      });
    }
    if (typeof window.setBackgroundColor === "function") {
      window.setBackgroundColor(isDark ? "#0b0d12" : "#f2f3f6");
    }
  } catch { /* ignore on platforms without titleBarOverlay */ }
}

/**
 * 统一拉起主窗口（修复 Issue #1）：
 * - 若主窗口已隐藏/最小化：恢复并置顶聚焦；
 * - 若主窗口因未启用「关闭时最小化到托盘」或其他原因已被销毁：立即重新创建主窗口，绝不出现托盘僵尸态。
 */
function showOrCreateMainWindow() {
  if (!window || window.isDestroyed()) {
    if (typeof recreateMainWindow === "function") {
      recreateMainWindow();
    }
  }
  if (!window || window.isDestroyed()) return;
  try { window.setSkipTaskbar(false); } catch { /* ignore */ }
  if (window.isMinimized()) window.restore();
  if (!window.isVisible()) window.show();
  window.focus();
}

const oneInstance = app.requestSingleInstanceLock();
if (!oneInstance) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showOrCreateMainWindow();
  });
  app.on("window-all-closed", () => {
    const keepInTray = Boolean(
      tray && !isQuitting && settingsStore && settingsStore.get().minimizeToTray,
    );
    if (!keepInTray) app.quit();
  });
  app.on("before-quit", () => {
    isQuitting = true;
    if (tray) {
      try { tray.destroy(); } catch { /* ignore */ }
      tray = null;
    }
    if (activeOAuth) {
      try { activeOAuth.cancel(); } catch { /* ignore */ }
      activeOAuth = null;
      activeOAuthAccountId = "";
    }
    if (autoOAuth) {
      try { autoOAuth.cancel(); } catch { /* ignore */ }
    }
    if (verifyQueue) {
      try { verifyQueue.pause(); } catch { /* ignore */ }
    }
    if (autoQuotaTimer) {
      clearTimeout(autoQuotaTimer);
      autoQuotaTimer = null;
    }
    if (floating) {
      try { floating.close(); } catch { /* ignore */ }
    }
    if (autofill) {
      try { autofill.close(); } catch { /* ignore */ }
    }
    proxyManager.closeAll();
    try { httpProto.teardownDpapiWorker(); } catch { /* ignore */ }
    if (store) {
      try { store.close(); } catch { /* ignore */ }
    }
  });
  app.whenReady().then(() => {
    store = storeMod.createStore(directory);
    vault = rt.createVault({ directory, cipher });
    secretsVault = secretsMod.createSecretsVault({ directory, cipher });
    settingsStore = settingsMod.createSettingsStore(directory);
    proxyPool = proxyPoolMod.createProxyPool({ directory, cipher });
    trashStore = trashMod.createTrashStore({ directory, cipher });
    oauthClientStore = rt.createOAuthClientStore({ directory, cipher });
    rt.setDefaultClientCredentials(oauthClientStore.get());
    fivesimStore = fivesimMod.createFiveSimStore({ directory, cipher });
    fivesimClient = fivesimMod.createFiveSimClient({
      fetchImpl: async (url, options) => {
        try {
          return await net.fetch(url, options);
        } catch (error) {
          if (error?.name === "AbortError") throw error;
          return fetch(url, options);
        }
      },
    });
    verifyController = verifyMod.createVerifyController({ browser });
    verifyQueue = queueMod.createVerifyQueue({
      dataDirectory: directory,
      rtCheck: async (accountId) => rtCheck({ accountId, livePing: false }),
      probeLanding: (accountId, validationUrl) => probeQueueAccountLanding(accountId, validationUrl),
      isAccountRunning: (accountId) => isAccountBrowserRunning(accountId),
      openAccount: (accountId) => openQueueAccountForVerify(accountId),
      closeAccount: (accountId) => closeQueueAccountBrowser(accountId),
      getFiveSimClient: async () => buildQueueFiveSimClient(),
      getVerifyConfig: async () => buildQueueVerifyConfig(),
      getAccountEmail: (accountId) => {
        try { return getStore().get(accountId).email || ""; } catch { return ""; }
      },
    });
    autoOAuth = autoOAuthMod.createAutoOAuthController({
      browser,
      oauthMod,
      getAccountById: (id) => getStore().list().find((a) => a.id === id) || null,
      getProfileDirForAccount: (acc) => accountProfileDir(acc),
      getBrowserEnvOptions: (acc) => getBrowserEnvOptions(acc),
      getCredentialsForAccount: getAutofillCredentials,
      prepareProxyBridgeForAccount: async (account) => {
        if (account.networkMode !== "proxy") return "";
        const { proxyUrl } = resolveEffectiveProxy(account);
        if (!proxyUrl) {
          throw new Error("该账号已设为「独立代理」，但尚未保存代理地址。");
        }
        const bridge = await proxyManager.ensureBridge(proxyUrl);
        return bridge.localUrl;
      },
      transportForAccount,
      tryFastHttpOAuth: async (account, profileDir, opts) => {
        const clientLabel = opts?.clientLabel || "antigravity";
        const known = rt.clientByLabel(clientLabel);
        const clientId = String(opts?.clientId || known?.clientId || "").trim();
        const clientSecret = String(opts?.clientSecret || known?.clientSecret || "").trim();
        if (!clientId || !clientSecret) {
          return { ok: false, fallbackToBrowser: false, reason: "missing_oauth_client" };
        }
        const httpProxyUrl = await resolveHttpProxyUrlForAccount(account);
        const doFetch = await transportForAccount(account.id);
        const res = await httpProto.extractOAuthTokenHttp({
          profileDir,
          proxyUrl: httpProxyUrl,
          email: account.email,
          clientId,
          clientSecret,
          scope: opts?.scope || oauthMod.OAUTH_SCOPES,
          exchangeFetchImpl: doFetch,
        });
        if (!res.ok) return res;
        return {
          ok: true,
          token: res.token,
          ms: res.ms,
          doFetch,
          sessionObj: {
            clientLabel,
            clientId,
            clientSecret,
          },
        };
      },
      saveAuthorizedToken: async (account, sessionObj, token, doFetch) => {
        let identity = null;
        try { identity = await rt.fetchIdentity(token.accessToken, doFetch); } catch { /* non-fatal */ }
        const vaultHandle = getVault();
        const previous = vaultHandle.get(account.id);
        const nowIso = new Date().toISOString();
        const record = {
          email: account.email,
          accountEmail: identity?.email || account.email,
          refreshToken: token.refreshToken,
          clientLabel: sessionObj.clientLabel,
          clientId: sessionObj.clientId,
          clientSecret: sessionObj.clientSecret,
          scope: token.scope || oauthMod.OAUTH_SCOPES,
          savedAt: nowIso,
          obtainedAt: nowIso,
          accessToken: token.accessToken || "",
          expiresAt: token.expiresAt || "",
          lastRefreshAt: nowIso,
          quotaCheckedAt: previous?.quotaCheckedAt || "",
          projectId: previous?.projectId || "",
          lastError: "",
          lastErrorAt: "",
        };
        vaultHandle.put(account.id, record);
        const s = getStore();
        s.recordLaunch(account.id);
        if (account.authorization !== "authorized") {
          syncAccountCheckMetadata(account.id, { authorization: "authorized" });
        }
        if (window && !window.isDestroyed()) {
          try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
        }
        floating?.pushState();
        return {
          identityEmail: identity?.email || "",
          mismatch: Boolean(identity?.email && storeMod.canonicalEmailKey(identity.email) !== storeMod.canonicalEmailKey(account.email)),
        };
      },
      onLoginSuccess: async (account, info = {}) => {
        const s = getStore();
        try { s.recordLaunch(account.id); } catch { /* ignore */ }
        if (info?.birthdayInterstitial) {
          try {
            const latest = s.get(account.id);
            const curTags = Array.isArray(latest?.tags) ? latest.tags : [];
            if (!curTags.includes("缺生日")) {
              syncAccountCheckMetadata(account.id, { tags: [...curTags, "缺生日"] });
            }
          } catch { /* ignore */ }
        }
        if (window && !window.isDestroyed()) {
          try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
        }
        floating?.pushState();
      },
      postAuthorizeCheck: async (accountId, opts) => {
        const res = await rtCheck({ accountId, livePing: opts?.livePing !== false });
        if (window && !window.isDestroyed()) {
          try { window.webContents.send("account-workspace:refresh"); } catch { /* ignore */ }
        }
        const tag = res.checkStatus === "available"
          ? (res.pingStatus === "ok" ? `实测可用 (${res.tierLabel || "可用"})` : `可用 (${res.tierLabel || "可用"})`)
          : res.checkStatus === "needs_verification"
            ? "待验证"
            : res.checkStatus === "restricted"
              ? "受限/已封号"
              : (res.ineligibleCode || res.checkStatus || "已检测");
        return { summary: tag, result: res };
      },
      onProgress: (payload) => {
        if (window && !window.isDestroyed()) {
          try { window.webContents.send("account-workspace:auto-oauth-event", payload); } catch { /* ignore */ }
        }
      },
    });
    autofill = autofillMod.createAutofillService({
      getCredentialsForAccount: getAutofillCredentials,
      getProfileDirForAccount: (id) => {
        const s = getStore();
        const acc = s.list().find((a) => a.id === id);
        if (!acc) return s.profileDirectory(id);
        const primary = accountProfileDir(acc);
        if (browser.isProfileRunning(primary)) return primary;
        for (const dir of allProfileDirsFor(acc.id)) {
          if (dir !== primary && browser.isProfileRunning(dir)) return dir;
        }
        return primary;
      },
      onStatus: (payload) => {
        floating?.forwardAutofillEvent(payload);
      },
    });
    floating = floatingMod.createFloatingController({
      icon,
      getPayloadForAccount: getFloatingPayload,
      getAccountIds: () => getStore().list().map((a) => a.id),
      getAccountList: () => {
        const s = getStore();
        return s.list().map((a) => ({
          id: a.id,
          email: a.email,
          name: a.name || "",
          accountGroup: a.accountGroup || "",
          running: browser.isProfileRunning(accountProfileDir(a)),
        }));
      },
      initialPrefs: getSettingsStore().get().floatingPrefs || null,
      onPrefsChange: (prefs) => {
        try { getSettingsStore().save({ floatingPrefs: prefs }); } catch { /* ignore */ }
      },
    });

    ipcMain.handle("account-workspace:request", async (event, command, args) => {
      const senderUrl = event.senderFrame?.url || "";
      const allowed = process.platform === "win32"
        ? senderUrl.toLowerCase() === documentUrl.toLowerCase()
        : senderUrl === documentUrl;
      if (!allowed) {
        return { ok: false, error: "此请求不可用。" };
      }
      const handler = handlers[command];
      if (!handler) {
        return { ok: false, error: "此请求不可用。" };
      }
      try {
        return { ok: true, value: await handler(args || {}, event.sender) };
      } catch (error) {
        return { ok: false, error: error.message || String(error) };
      }
    });

    ipcMain.handle("account-workspace:floating-request", async (event, command, args) => {
      const senderUrl = event.senderFrame?.url || "";
      if (!floating || !floating.isAllowedSender(senderUrl)) {
        return { ok: false, error: "此请求不可用。" };
      }
      const handler = floatingHandlers[command];
      if (!handler) {
        return { ok: false, error: "此请求不可用。" };
      }
      try {
        return { ok: true, value: await handler(args || {}, event.sender) };
      } catch (error) {
        return { ok: false, error: error.message || String(error) };
      }
    });

    function createMainWindow() {
      if (window && !window.isDestroyed()) return window;
      const savedSettings = getSettingsStore().get();
      const savedBounds = savedSettings.windowBounds;
      let initWidth = 1380;
      let initHeight = 850;
      let initX;
      let initY;
      if (savedBounds) {
        initWidth = Math.max(920, savedBounds.width || 1380);
        initHeight = Math.max(620, savedBounds.height || 850);
        if (savedBounds.x != null && savedBounds.y != null) {
          const visible = screen.getAllDisplays().some((d) => {
            const wa = d.workArea;
            return savedBounds.x >= wa.x - 120 && savedBounds.x <= wa.x + wa.width - 120
              && savedBounds.y >= wa.y - 40 && savedBounds.y <= wa.y + wa.height - 60;
          });
          if (visible) {
            initX = savedBounds.x;
            initY = savedBounds.y;
          }
        }
      }

      const initDark = DARK_THEME_IDS.has(String(savedSettings?.theme || "cobalt"));
      const winOpts = {
        title: "Chrome 账号工作台",
        width: initWidth,
        height: initHeight,
        minWidth: 920,
        minHeight: 620,
        backgroundColor: initDark ? "#0b0e16" : "#f4f6fa",
        titleBarStyle: "hidden",
        titleBarOverlay: {
          color: "#00000000",
          symbolColor: initDark ? "#c8cee0" : "#3a4150",
          height: 42,
        },
        autoHideMenuBar: true,
        show: process.env.CHROME_ACCOUNT_WORKSPACE_TEST_HIDDEN !== "1",
        icon,
        webPreferences: {
          preload: path.join(__dirname, "preload.cjs"),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      };
      if (initX != null && initY != null) {
        winOpts.x = initX;
        winOpts.y = initY;
      }

      window = new BrowserWindow(winOpts);
      if (savedBounds?.maximized && process.env.CHROME_ACCOUNT_WORKSPACE_TEST_HIDDEN !== "1") {
        window.maximize();
      }
      let boundsSaveTimer = null;
      const persistWindowBounds = () => {
        if (!window || window.isDestroyed()) return;
        if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
        boundsSaveTimer = setTimeout(() => {
          if (!window || window.isDestroyed()) return;
          try {
            const maximized = window.isMaximized();
            const b = maximized ? window.getNormalBounds() : window.getBounds();
            getSettingsStore().save({
              windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height, maximized },
            });
          } catch { /* ignore */ }
        }, 350);
      };
      window.on("resize", persistWindowBounds);
      window.on("move", persistWindowBounds);
      window.on("maximize", persistWindowBounds);
      window.on("unmaximize", persistWindowBounds);

      window.on("close", (event) => {
        if (isQuitting || process.env.CHROME_ACCOUNT_WORKSPACE_TEST_HIDDEN === "1") return;
        if (getSettingsStore().get().minimizeToTray && tray) {
          event.preventDefault();
          window.hide();
          if (!trayTipShown) {
            trayTipShown = true;
            handleNotifyDesktop({
              title: "Chrome 账号工作台已在托盘后台运行",
              body: "点击右下角托盘图标可随时恢复主窗口，右键可退出程序。",
            });
          }
        }
      });

      window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      window.webContents.on("will-navigate", (event) => event.preventDefault());
      window.loadFile(documentPath);
      window.on("closed", () => {
        if (boundsSaveTimer) { clearTimeout(boundsSaveTimer); boundsSaveTimer = null; }
        window = null;
        if (floating) {
          try { floating.close(); } catch { /* ignore */ }
        }
      });
      return window;
    }

    recreateMainWindow = createMainWindow;
    createMainWindow();

    if (process.env.CHROME_ACCOUNT_WORKSPACE_TEST_HIDDEN !== "1") {
      try {
        const trayImg = nativeImage.createFromPath(icon);
        tray = new Tray(trayImg.isEmpty() ? icon : trayImg.resize({ width: 16, height: 16 }));
        tray.setToolTip("Chrome 账号工作台");
        const showMain = () => showOrCreateMainWindow();
        tray.on("click", showMain);
        tray.on("double-click", showMain);
        tray.setContextMenu(Menu.buildFromTemplate([
          { label: "显示主窗口", click: showMain },
          {
            label: "显示 / 隐藏小浮窗",
            click: () => {
              const fw = floating?.getWindow();
              if (fw) floating.close();
              else {
                const first = getStore().list()[0];
                if (first) floating.openForAccount(first.id, { focus: true });
              }
            },
          },
          { type: "separator" },
          { label: "立即刷新全部可用账号额度", click: () => { runAutoQuotaSweep({ manual: true }).catch(() => {}); } },
          { type: "separator" },
          { label: "退出工作台", click: () => { isQuitting = true; app.quit(); } },
        ]));
      } catch {
        tray = null;
      }
    }

    // 启动 8 分钟自动刷新额度定时器（主进程驱动，窗口最小化也不降频）
    scheduleNextAutoQuota();
  });
}

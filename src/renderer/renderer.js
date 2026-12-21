const byId = (id) => document.getElementById(id);
const invoke = (command, args) => window.accountWorkspace.invoke(command, args);
const localizedDate = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });

const LAUNCH_PRESETS = new Set([
  "",
  "https://accounts.google.com/ServiceLogin?hl=zh-CN&continue=https%3A%2F%2Fwww.google.com%2F%3Fhl%3Dzh-CN",
  "restore",
  "https://mail.google.com/",
  "https://www.youtube.com/",
  "https://antigravity.google/",
  "https://aistudio.google.com/",
]);
const SETTINGS_LAUNCH_PRESETS = new Set([
  ...LAUNCH_PRESETS,
  "https://console.cloud.google.com/",
]);
const AGE_VERIFY_URL = "https://myaccount.google.com/age-verification?hl=zh-CN";
const BIRTHDAY_URL = "https://myaccount.google.com/birthday";
const COUNTRY_FORM_URL = "https://policies.google.com/country-association-form?hl=zh-CN";
const PAYMENTS_SETTINGS_URL = "https://payments.google.com/gp/w/u/0/home/settings";
const BLOCKER_TAG_SET = new Set(["无法降级", "人脸", "缺生日"]);
const PROFILE_PALETTE = [
  "#165e52", "#2563eb", "#7c3aed", "#c2410c", "#0f766e",
  "#be123c", "#4d7c0f", "#1d4ed8", "#9333ea", "#b45309",
];

const authorization = {
  unknown: ["未核对", ""],
  unconnected: ["未授权", "neutral"],
  authorized: ["已授权", "positive"],
  needs_review: ["需重新授权", "warning"],
};
const twoFactor = {
  unknown: ["2FA 未核对", ""],
  enabled: ["2FA 已开启", "positive"],
  disabled: ["2FA 未开启", "warning"],
};
const connection = {
  system: "跟随本机代理",
  direct: "强制直连",
  proxy: "独立代理",
  unknown: "跟随本机代理",
};
const antigravity = {
  unknown: ["未核对", ""],
  available: ["可用", "positive"],
  needs_verification: ["待验证", "warning"],
  ineligible: ["资格不符", "warning"],
  restricted: ["服务受限", "warning"],
};

const state = {
  accounts: [],
  customGroups: [],
  secretsMap: new Map(),
  proxyPool: [],
  proxyPoolMap: new Map(),
  proxyUsedHosts: {},
  poolAgyFilter: "all",
  fivesim: null,
  shardxRuntime: null,
  fpTimezoneOptions: [],
  fpLangOptions: [],
  settings: {},
  selected: new Set(),
  running: new Set(),
  chromeAvailable: false,
  dataDirectory: "",
  view: (() => {
    try {
      const saved = localStorage.getItem("caw.view") || "all";
      const valid = new Set(["all", "verified", "rt_ready", "running", "unverified_sms", "unverified_face", "unverified_qr", "review", "banned", "family_workbench", "payment_has", "payment_none", "family_manager", "family_member", "tier_ultra", "tier_pro", "tier_free", "tag", "custom_group"]);
      return valid.has(saved) ? saved : "all";
    } catch { return "all"; }
  })(),
  tag: (() => { try { return localStorage.getItem("caw.tag") || ""; } catch { return ""; } })(),
  customGroup: (() => { try { return localStorage.getItem("caw.customGroup") || ""; } catch { return ""; } })(),
  classificationMode: (() => {
    try { return localStorage.getItem("caw.classificationMode") === "filter" ? "filter" : "sidebar"; } catch { return "sidebar"; }
  })(),
  theme: (() => {
    try { return localStorage.getItem("caw.theme") || "cobalt"; } catch { return "cobalt"; }
  })(),
  customAccent: (() => {
    try { return localStorage.getItem("caw.customAccent") || ""; } catch { return ""; }
  })(),
  uiLanguage: (() => {
    try { return localStorage.getItem("caw.uiLanguage") === "en-US" ? "en-US" : "zh-CN"; } catch { return "zh-CN"; }
  })(),
  minimalMode: false,
  appVersion: "0.13.0",
  dpapiAvailable: false,
  defaultChrome: null,
  installedBrowsers: null,
  antigravityEnv: null,
  extensions: null,
  latestRelease: null,
  showCreditsBadges: true,
  quotaStyle: (() => {
    try {
      const s = localStorage.getItem("caw.quotaStyle") || "grid_2x2";
      return ["grid_2x2", "bars_4", "rings", "blocks"].includes(s) ? s : "grid_2x2";
    } catch { return "grid_2x2"; }
  })(),
  creditsFilter: "",
  probingCredits: new Set(),
  density: (() => {
    try { return localStorage.getItem("caw.density") === "compact" ? "compact" : "comfortable"; } catch { return "comfortable"; }
  })(),
  hiddenCols: (() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("caw.hiddenCols") || "[]");
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch { return new Set(); }
  })(),
  lastSelectedId: "",
  trashCount: 0,
  region: "",
  statusFilter: "",
  paymentFilter: "",
  subscriptionFilter: "",
  familyRoleFilter: "",
  customGroupFilter: "",
  tagFilter: "",
  notesOnly: false,
  familyView: false,
  collapsedFamilyGroups: new Set(),
  expiry: "",
  sort: (() => {
    try {
      const s = localStorage.getItem("caw.sort") || "imported_desc";
      const valid = new Set(["imported_desc", "imported_asc", "email_asc", "stale_first", "recent_open", "expiry_soon", "quota_low", "quota_high", "flow_high", "colab_high"]);
      return valid.has(s) ? s : "imported_desc";
    } catch { return "imported_desc"; }
  })(),
  usage: null,
  query: "",
  listFilter: null,
  groupSearch: "",
  inspectedAccountId: "",
  sidebarCollapsed: (() => { try { return localStorage.getItem("caw.sidebarCollapsed") === "1"; } catch { return false; } })(),
  page: 1,
  pageSize: (() => {
    try {
      const raw = localStorage.getItem("caw.pageSize");
      if (raw === null || raw === "") return 100;
      const v = Number(raw);
      return [0, 50, 100, 200, 500].includes(v) ? v : 100;
    } catch { return 100; }
  })(),
  lastFiltered: [],
  lastPageSlice: [],
  editing: null,
  opening: new Set(),
  closing: new Set(),
  verifying: new Set(),
  checkingRt: new Set(),
  refreshingQuota: new Set(),
  probingProfile: new Set(),
  probingFamily: new Set(),
  batchProbing: false,
  busy: false,
  ready: false,
  runtimeAvailable: false,
  checkingRuntime: false,
  autoFloating: (() => {
    try { return localStorage.getItem("caw.autoFloating") !== "0"; } catch { return true; }
  })(),
  autoFill: (() => {
    try { return localStorage.getItem("caw.autoFill") !== "0"; } catch { return true; }
  })(),
};

let totpTimer = null;
let totpRefreshLock = false;
let detectedProxyPresets = [];
let lastImportedAccounts = [];
let lastImportSummary = null;

const form = byId("account-form");
const accountDialog = byId("account-dialog");
const deleteDialog = byId("delete-dialog");
const importDialog = byId("import-dialog");
const settingsDialog = byId("settings-dialog");
const proxyPoolDialog = byId("proxy-pool-dialog");
const reclaimProxyDialog = byId("reclaim-proxy-dialog");
const listFilterDialog = byId("list-filter-dialog");
const exportDialog = byId("export-dialog");
const fivesimDialog = byId("fivesim-dialog");
const autoOAuthDialog = byId("auto-oauth-dialog");
const familyProbeDialog = byId("family-probe-dialog");
const familyAssignDialog = byId("family-assign-dialog");
const cleanBannedDialog = byId("clean-banned-dialog");
const batchDeleteDialog = byId("batch-delete-dialog");
const customGroupDialog = byId("custom-group-dialog");
const batchProbeDialog = byId("batch-probe-dialog");
const probeVerifyDialog = byId("probe-verify-dialog");
const batchBirthdayDialog = byId("batch-birthday-dialog");
const closePaymentDialog = byId("close-payment-dialog");
const verifyQueueDialog = byId("verify-queue-dialog");
let customGroupModalState = { mode: "create", oldName: "", accountIds: [] };
let batchProbeAbort = false;
let probeVerifyRunning = false;
let probeVerifyAbort = false;
let lastProbeVerifySmsIds = [];
let batchBirthdayRunning = false;
let batchBirthdayAbort = false;

const THEME_CATALOG = [
  { id: "cobalt", name: "四色 Bento", modeLabel: "浅色", isDark: false, accent: "#2563eb", swatches: ["#dfe7f4", "#e8f1ff", "#2563eb", "#059669"] },
  { id: "jade", name: "翡翠暖卡", modeLabel: "浅色", isDark: false, accent: "#0f766e", swatches: ["#daeae4", "#fef4d9", "#0f766e", "#d97706"] },
  { id: "amber", name: "拿铁暖卡", modeLabel: "浅色", isDark: false, accent: "#b45309", swatches: ["#eae2d5", "#fef0d6", "#b45309", "#059669"] },
  { id: "iris", name: "鸢尾彩卡", modeLabel: "浅色", isDark: false, accent: "#6d28d9", swatches: ["#e5e1f4", "#efe8ff", "#7c3aed", "#0284c7"] },
  { id: "rose", name: "樱雾彩卡", modeLabel: "浅色", isDark: false, accent: "#be185d", swatches: ["#f0e2e8", "#fce5ee", "#db2777", "#059669"] },
  { id: "obsidian", name: "曜石四彩", modeLabel: "深色", isDark: true, accent: "#3b82f6", swatches: ["#0b0e16", "#11203d", "#3b82f6", "#10b981"] },
  { id: "aurora", name: "星幕紫晶", modeLabel: "深色", isDark: true, accent: "#8b5cf6", swatches: ["#0c0e1a", "#1f1742", "#8b5cf6", "#38bdf8"] },
  { id: "nordic", name: "松林翡翠", modeLabel: "深色", isDark: true, accent: "#14b8a6", swatches: ["#091714", "#0e302a", "#14b8a6", "#f59e0b"] },
];
const THEME_BY_ID = new Map(THEME_CATALOG.map((t) => [t.id, t]));

const GROUP_DOT_PALETTE = [
  "#2563eb", "#059669", "#7c3aed", "#d97706", "#0284c7",
  "#db2777", "#0d9488", "#ea580c", "#4f46e5", "#dc2626",
];
function groupDotColor(name) {
  const s = String(name || "");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return GROUP_DOT_PALETTE[Math.abs(h) % GROUP_DOT_PALETTE.length];
}

function hexToRgb(hex) {
  const m = String(hex || "").trim().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

function mixHex(rgb, factor) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  const r = factor < 0 ? rgb.r * (1 + factor) : rgb.r + (255 - rgb.r) * factor;
  const g = factor < 0 ? rgb.g * (1 + factor) : rgb.g + (255 - rgb.g) * factor;
  const b = factor < 0 ? rgb.b * (1 + factor) : rgb.b + (255 - rgb.b) * factor;
  return "#" + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function applyTheme(themeId, customAccent = "") {
  const meta = THEME_BY_ID.get(themeId) || THEME_CATALOG[0];
  const root = document.documentElement;
  root.setAttribute("data-theme", meta.id);

  const customVars = [
    "--accent", "--accent-strong", "--accent-soft", "--accent-border",
    "--accent-ink", "--accent-glow", "--accent-grad", "--accent-grad-hover",
    "--active-grad", "--active-border", "--nav-active-fg", "--nav-active-cnt",
    "--open-btn-bg", "--open-btn-fg", "--open-btn-bd",
    "--cta-fg", "--kpi-1",
  ];
  const rgb = hexToRgb(customAccent);
  if (rgb) {
    const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
    const darker = mixHex(rgb, meta.isDark ? -0.15 : -0.22);
    const shifted = mixHex(rgb, meta.isDark ? 0.18 : -0.12);
    const inkColor = meta.isDark ? mixHex(rgb, 0.45) : mixHex(rgb, -0.24);
    const onSolid = lum > 0.62 ? "#0d131a" : "#ffffff";
    root.style.setProperty("--accent", customAccent);
    root.style.setProperty("--accent-strong", darker);
    root.style.setProperty("--accent-soft", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${meta.isDark ? 0.18 : 0.12})`);
    root.style.setProperty("--accent-border", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${meta.isDark ? 0.44 : 0.34})`);
    root.style.setProperty("--accent-ink", inkColor);
    root.style.setProperty("--accent-glow", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${meta.isDark ? 0.28 : 0.18})`);
    root.style.setProperty("--accent-grad", `linear-gradient(135deg, ${customAccent} 0%, ${shifted} 100%)`);
    root.style.setProperty("--accent-grad-hover", `linear-gradient(135deg, ${darker} 0%, ${customAccent} 100%)`);
    root.style.setProperty("--active-grad", `linear-gradient(135deg, ${customAccent} 0%, ${darker} 100%)`);
    root.style.setProperty("--active-border", "transparent");
    root.style.setProperty("--nav-active-fg", onSolid);
    root.style.setProperty("--nav-active-cnt", onSolid === "#ffffff" ? "rgba(255, 255, 255, 0.90)" : "rgba(13, 19, 26, 0.78)");
    root.style.setProperty("--open-btn-bg", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${meta.isDark ? 0.16 : 0.10})`);
    root.style.setProperty("--open-btn-fg", inkColor);
    root.style.setProperty("--open-btn-bd", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.32)`);
    root.style.setProperty("--cta-fg", onSolid);
    root.style.setProperty("--kpi-1", customAccent);
  } else {
    for (const v of customVars) root.style.removeProperty(v);
  }

  const labelEl = byId("active-theme-label");
  if (labelEl) labelEl.textContent = meta.name + (rgb ? " · 自定" : "");
  for (const btn of document.querySelectorAll(".theme-swatch-btn")) {
    const active = btn.dataset.themeId === meta.id;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  }
  for (const card of document.querySelectorAll(".theme-card-opt")) {
    const active = card.dataset.themeId === meta.id;
    card.classList.toggle("is-active", active);
    card.setAttribute("aria-checked", active ? "true" : "false");
  }
  const colorInput = byId("set-custom-accent");
  const colorLbl = byId("set-custom-accent-label");
  if (colorInput) colorInput.value = rgb ? customAccent : meta.accent;
  if (colorLbl) colorLbl.textContent = rgb ? customAccent.toUpperCase() : `跟随「${meta.name}」默认色 (${meta.accent})`;
}

function setTheme(themeId, customAccent = state.customAccent, persist = true) {
  const meta = THEME_BY_ID.get(themeId) || THEME_CATALOG[0];
  const nextAccent = hexToRgb(customAccent) ? String(customAccent).toLowerCase() : "";
  state.theme = meta.id;
  state.customAccent = nextAccent;
  applyTheme(meta.id, nextAccent);
  if (persist) {
    try {
      localStorage.setItem("caw.theme", meta.id);
      localStorage.setItem("caw.customAccent", nextAccent);
    } catch { /* ignore */ }
    invoke("settings_save", { ...state.settings, theme: meta.id, customAccent: nextAccent }).then((saved) => {
      state.settings = saved;
    }).catch(() => {});
  }
}

function renderSettingsThemeGrid() {
  const grid = byId("settings-theme-grid");
  if (!grid || grid.childElementCount > 0) return;
  for (const t of THEME_CATALOG) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "theme-card-opt" + (state.theme === t.id ? " is-active" : "");
    card.dataset.themeId = t.id;
    card.setAttribute("role", "radio");
    card.setAttribute("aria-checked", state.theme === t.id ? "true" : "false");

    const top = node("div", "", "tco-top");
    top.append(node("span", t.name, "tco-name"), node("span", t.modeLabel, "tco-mode"));
    const sw = node("div", "", "tco-swatches");
    for (const hex of t.swatches) {
      const dot = node("span", "", "tco-dot");
      dot.style.backgroundColor = hex;
      sw.append(dot);
    }
    card.append(top, sw);
    card.addEventListener("click", () => setTheme(t.id, "", true));
    grid.append(card);
  }
}

applyTheme(state.theme, state.customAccent);

const autoQuotaUi = {
  enabled: true,
  intervalMin: 8,
  running: false,
  nextRunAt: "",
  lastRunAt: "",
  lastOkCount: 0,
  lastFailCount: 0,
  currentDone: 0,
  currentTotal: 0,
};
let lastFamilyProbe = null;
let familyAssignTargetIds = [];

const autoOAuthState = {
  running: false,
  mode: "oauth",
  customAccountIds: [],
  customLabel: "",
  total: 0,
  completed: 0,
  successCount: 0,
  manualCount: 0,
  failCount: 0,
  manualQueue: [],
};

const usagePanel = window.usagePanel.init({
  byId,
  node,
  pill,
  button,
  invoke,
  loadWorkspace,
  getQuotaStyle: () => state.quotaStyle,
  onQuickRefreshQuota: (acc) => quickRefreshAccountQuota(acc),
  isQuotaRefreshing: (id) => state.refreshingQuota.has(id),
  hasRtToken: (id) => rtPanel.hasToken(id),
});
const rtPanel = window.rtPanel.init({
  byId,
  node,
  pill,
  button,
  invoke,
  loadWorkspace,
  getQuotaStyle: () => state.quotaStyle,
  message,
  getFilteredIds: () => filteredAccounts().map((a) => a.id),
  getSelectedIds: () => [...state.selected],
  getAutoFloating: () => state.autoFloating,
  getAutoFill: () => state.autoFill,
  onOpenAutoLogin: (accountIds, label) => openAutoLoginDialog(accountIds, label),
  getAccountLoginReadiness: (accountIds) => {
    const idSet = new Set((accountIds || []).map(String));
    let withPassword = 0;
    let withoutPassword = 0;
    let noBrowser = 0;
    for (const id of idSet) {
      const acc = state.accounts.find((a) => a.id === id);
      if (!acc) continue;
      if (state.secretsMap.get(id)?.hasPassword) withPassword += 1;
      else withoutPassword += 1;
      if (!acc.hasBrowserProfile) noBrowser += 1;
    }
    return { withPassword, withoutPassword, noBrowser };
  },
});

function node(tag, text = "", className = "") {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function pill(text, type = "") {
  return node("span", text, type ? "pill " + type : "pill");
}

function button(text, style, handler) {
  const element = node("button", text, style);
  element.type = "button";
  element.addEventListener("click", handler);
  return element;
}

function showToast(text, opts = {}) {
  const stack = byId("toast-stack");
  if (!stack || !text) return;
  const isErr = Boolean(opts.isError || opts.tone === "err");
  const tone = opts.tone || (isErr ? "err" : (/^[✓✅]/.test(text) || /已复制|已保存|已完成|已恢复|成功/.test(text) ? "ok" : (/^[⚠⏳⊘]/.test(text) ? "warn" : "info")));
  const duration = Number(opts.durationMs) || (opts.actionLabel ? 6500 : (isErr ? 5200 : 3400));

  while (stack.children.length >= 4) {
    stack.firstElementChild?.remove();
  }

  const card = node("div", "", `toast-card is-${tone}`);
  const body = node("div", text, "toast-text");
  card.append(body);

  if (opts.actionLabel && typeof opts.onAction === "function") {
    const actBtn = button(opts.actionLabel, "toast-action-btn", async () => {
      actBtn.disabled = true;
      try {
        await opts.onAction();
      } finally {
        dismiss();
      }
    });
    card.append(actBtn);
  }

  const closeBtn = button("×", "toast-close-btn", () => dismiss());
  closeBtn.setAttribute("aria-label", "关闭提示");
  card.append(closeBtn);
  stack.append(card);

  let timer = null;
  let removed = false;
  function dismiss() {
    if (removed) return;
    removed = true;
    if (timer) clearTimeout(timer);
    card.classList.add("is-leaving");
    setTimeout(() => card.remove(), 180);
  }
  const armTimer = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(dismiss, duration);
  };
  card.addEventListener("mouseenter", () => { if (timer) clearTimeout(timer); });
  card.addEventListener("mouseleave", armTimer);
  armTimer();
}

function message(text, isErrorOrOpts = false) {
  const opts = typeof isErrorOrOpts === "object" && isErrorOrOpts !== null
    ? isErrorOrOpts
    : { isError: Boolean(isErrorOrOpts) };
  const fb = byId("feedback");
  if (fb) {
    fb.textContent = text;
    fb.classList.toggle("error", Boolean(opts.isError));
  }
  if (text && !opts.silentToast) {
    showToast(text, opts);
  }
}

// 非阻塞后台批量任务胶囊管理器（支持 5 个批量弹窗一键收起到后台运行）
const bgTaskManager = (() => {
  const tasks = new Map();
  let minimizedId = "";

  function renderCapsule() {
    const cap = byId("bg-task-capsule");
    if (!cap) return;
    const task = minimizedId ? tasks.get(minimizedId) : null;
    if (!task) {
      cap.hidden = true;
      return;
    }
    cap.hidden = false;
    byId("bg-capsule-title").textContent = task.title;
    byId("bg-capsule-sub").textContent = task.text || "后台运行中…";
    const pct = task.total > 0 ? Math.min(100, Math.round((task.current / task.total) * 100)) : 12;
    byId("bg-capsule-bar").style.width = `${pct}%`;
    const stopBtn = byId("bg-capsule-stop");
    if (stopBtn) stopBtn.hidden = typeof task.onStop !== "function";
  }

  function start(id, { title, dialog, bgBtnId, onStop } = {}) {
    tasks.set(id, { id, title: title || "后台任务", dialog, bgBtnId, onStop, current: 0, total: 0, text: "准备中…" });
    if (bgBtnId && byId(bgBtnId)) byId(bgBtnId).hidden = false;
  }

  function update(id, { current, total, text } = {}) {
    const task = tasks.get(id);
    if (!task) return;
    if (current != null) task.current = current;
    if (total != null) task.total = total;
    if (text != null) task.text = text;
    if (minimizedId === id) renderCapsule();
  }

  function minimize(id) {
    const task = tasks.get(id);
    if (!task) return;
    minimizedId = id;
    if (task.dialog?.open) task.dialog.close();
    renderCapsule();
    message(`「${task.title}」已转入后台运行，主界面可照常操作。`);
  }

  function expand(id) {
    const targetId = id || minimizedId;
    const task = targetId ? tasks.get(targetId) : null;
    if (!task) return;
    if (minimizedId === targetId) {
      minimizedId = "";
      renderCapsule();
    }
    if (task.dialog && !task.dialog.open) task.dialog.showModal();
  }

  function finish(id, { summary = "", isError = false } = {}) {
    const task = tasks.get(id);
    if (!task) return;
    const wasBackground = minimizedId === id || !task.dialog?.open;
    if (task.bgBtnId && byId(task.bgBtnId)) byId(task.bgBtnId).hidden = true;
    tasks.delete(id);
    if (minimizedId === id) {
      const next = tasks.keys().next().value || "";
      minimizedId = next;
      renderCapsule();
    }
    if ((wasBackground || document.hidden) && summary) {
      invoke("notify_desktop", { title: `${task.title}${isError ? "（存在异常）" : "已完成"}`, body: summary }).catch(() => {});
    }
  }

  function isRunning(id) {
    return id ? tasks.has(id) : tasks.size > 0;
  }

  function isDialogRunning(dialogEl) {
    for (const task of tasks.values()) {
      if (task.dialog === dialogEl) return task.id;
    }
    return "";
  }

  return {
    start,
    update,
    minimize,
    expand,
    finish,
    isRunning,
    isDialogRunning,
    stopMinimized() {
      const task = minimizedId ? tasks.get(minimizedId) : null;
      if (task && typeof task.onStop === "function") {
        task.onStop();
        task.text = "正在停止当前任务…";
        renderCapsule();
      }
    },
  };
})();
window.bgTaskManager = bgTaskManager;

// 主题化确认 / 输入弹层（替代浏览器原生 window.confirm / window.prompt）
let appPromptResolver = null;
function openAppPromptDialog({ title = "确认操作", text = "", isInput = false, inputLabel = "请输入内容", defaultValue = "", placeholder = "", confirmText = "确定", danger = false } = {}) {
  const dlg = byId("app-prompt-dialog");
  if (!dlg) return Promise.resolve(isInput ? null : false);
  if (appPromptResolver) {
    try { appPromptResolver(isInput ? null : false); } catch { /* ignore */ }
    appPromptResolver = null;
  }
  byId("app-prompt-title").textContent = title;
  byId("app-prompt-message").textContent = text;
  byId("app-prompt-message").hidden = !text;
  const wrap = byId("app-prompt-input-wrap");
  const input = byId("app-prompt-input");
  wrap.hidden = !isInput;
  if (isInput) {
    byId("app-prompt-input-label").textContent = inputLabel;
    input.value = String(defaultValue || "");
    input.placeholder = placeholder || "";
  }
  const okBtn = byId("app-prompt-ok");
  okBtn.textContent = confirmText;
  okBtn.className = danger ? "button danger" : "button primary";

  return new Promise((resolve) => {
    appPromptResolver = (val) => {
      appPromptResolver = null;
      resolve(val);
    };
    dlg.dataset.mode = isInput ? "input" : "confirm";
    if (!dlg.open) dlg.showModal();
    if (isInput) {
      input.focus();
      input.select();
    } else {
      okBtn.focus();
    }
  });
}

function appConfirm(text, opts = {}) {
  return openAppPromptDialog({
    title: opts.title || "确认操作",
    text,
    isInput: false,
    confirmText: opts.confirmText || "确定",
    danger: Boolean(opts.danger),
  });
}
window.appConfirm = appConfirm;

function appPrompt(text, defaultValue = "", opts = {}) {
  return openAppPromptDialog({
    title: opts.title || "编辑名称",
    text: opts.subtitle || "",
    isInput: true,
    inputLabel: text,
    defaultValue,
    placeholder: opts.placeholder || "",
    confirmText: opts.confirmText || "保存",
  });
}

async function copyText(text, label) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    message(`已复制${label}。`);
  } catch {
    message(`复制${label}失败，请手动选中复制。`, true);
  }
}

function pickColor(account) {
  if (account?.profileColor && /^#[0-9a-fA-F]{6}$/.test(account.profileColor)) {
    return account.profileColor;
  }
  const seed = String(account?.id || account?.email || "");
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  return PROFILE_PALETTE[Math.abs(hash) % PROFILE_PALETTE.length];
}

function daysSince(iso) {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return Math.floor((Date.now() - ms) / 86400000);
}

function minQuotaScore(account) {
  const quotas = state.usage?.accounts?.[account.id]?.quotas || [];
  const nums = [];
  for (const q of quotas) {
    if (typeof q.fivePercent === "number") nums.push(q.fivePercent);
    else if (typeof q.weekPercent === "number") nums.push(q.weekPercent);
  }
  return nums.length > 0 ? Math.min(...nums) : null;
}

function needsReview(account) {
  const rtOk = rtPanel.isAuthorized(account.id);
  return ((!rtOk && account.authorization === "unknown") || (!rtOk && account.authorization === "needs_review") ||
    account.twoFactor === "unknown" || account.antigravityState === "unknown" ||
    account.antigravityState === "needs_verification");
}

function queryText(value) {
  return value.trim().toLocaleLowerCase("zh-CN");
}

function isUnverifiedFace(account) {
  const tags = Array.isArray(account.tags) ? account.tags : [];
  return account.antigravityState === "needs_verification" && tags.includes("人脸");
}

function isUnverifiedQrOnly(account) {
  const tags = Array.isArray(account.tags) ? account.tags : [];
  return account.antigravityState === "needs_verification" && !tags.includes("人脸") && (tags.includes("无法降级") || tags.includes("仅扫码"));
}

function isUnverifiedSms(account) {
  return account.antigravityState === "needs_verification" && !isUnverifiedFace(account) && !isUnverifiedQrOnly(account);
}

function isTierUltra(account) {
  return /ultra/i.test(String(account.subscription || ""));
}

function isTierPro(account) {
  const sub = String(account.subscription || "");
  return /pro/i.test(sub) && !/ultra/i.test(sub);
}

function resolveVerifyRound(account) {
  if (!account || account.antigravityState !== "needs_verification") return 0;
  if (Number(account.verifyRound) >= 1) return Math.floor(Number(account.verifyRound));
  const passCount = Math.max(0, Math.floor(Number(account.verifyPassCount) || 0));
  if (passCount >= 1) return passCount + 1;
  if (account.consoleVerified === "verified") return 2;
  return 1;
}

function formatVerifyRoundLabel(round) {
  if (round <= 1) return "待一验";
  if (round === 2) return "待二验";
  if (round === 3) return "待三验";
  return `待${round}验`;
}

function isBasicGeminiOnly(account) {
  if (!account || account.antigravityState !== "available") return false;
  if (account.consoleVerified === "verified" || (Number(account.verifyPassCount) || 0) >= 1) return false;
  const rtSum = rtPanel.getSummary(account.id);
  if (rtSum?.quotaKind === "full" || rtSum?.hasFullQuota) return false;
  if (rtSum?.quotaKind === "basic_gemini") return true;
  const quotas = state.usage?.accounts?.[account.id]?.quotas || [];
  if (quotas.length === 0) return false;
  const hasFull = quotas.some((q) => /claude|gpt|opus|sonnet/i.test(String(q?.group || "")) || q?.fivePercent != null);
  return !hasFull;
}

function matchesView(account) {
  if (state.view === "verified") return account.antigravityState === "available";
  if (state.view === "rt_ready") return rtPanel.isAuthorized(account.id);
  if (state.view === "running") return state.running.has(account.id);
  if (state.view === "unverified_sms") return isUnverifiedSms(account);
  if (state.view === "unverified_face") return isUnverifiedFace(account);
  if (state.view === "unverified_qr") return isUnverifiedQrOnly(account);
  if (state.view === "review") return needsReview(account);
  if (state.view === "banned") return account.antigravityState === "restricted";
  if (state.view === "payment_has") return account.paymentProfileStatus === "has_profile";
  if (state.view === "payment_none") return account.paymentProfileStatus === "no_profile";
  if (state.view === "family_manager") return account.familyRole === "manager";
  if (state.view === "family_member") return account.familyRole === "member";
  if (state.view === "tier_ultra") return isTierUltra(account);
  if (state.view === "tier_pro") return isTierPro(account);
  if (state.view === "tier_free") return !isTierUltra(account) && !isTierPro(account);
  if (state.view === "custom_group") {
    return state.customGroup === "__ungrouped__"
      ? !String(account.accountGroup || "").trim()
      : String(account.accountGroup || "").trim() === state.customGroup;
  }
  if (state.view === "tag") return account.tags.includes(state.tag);
  return true;
}

function findPoolEntry(proxyId) {
  if (!proxyId) return null;
  return state.proxyPoolMap.get(proxyId) || null;
}

function matchesQuery(account) {
  const query = queryText(state.query);
  if (!query) return true;
  const sec = state.secretsMap.get(account.id);
  const poolEntry = findPoolEntry(account.proxyId);
  const vRound = resolveVerifyRound(account);
  const verifySearchTokens = vRound > 0
    ? [
      formatVerifyRoundLabel(vRound),
      vRound >= 2 ? "待二验 二验 三验 多轮验证" : "待一验 一验",
      account.consoleVerified === "verified" ? "Console已过 一验已过" : (account.consoleVerified === "unverified" ? "Console未过 未过一验" : "一验未测"),
      "旧记录",
    ].join(" ")
    : (isBasicGeminiOnly(account) ? "仅基础 Gemini 基础Gemini 未确认一验" : "");
  const fields = [
    account.email, account.name, ...account.tags, account.notes, account.subscription,
    account.region, account.termsEffectiveDate, account.exitRegion,
    account.familyGroupName || "", account.familyGroupId || "",
    account.accountGroup || "",
    account.familyRole === "manager" ? "家庭组管理员 母号" : (account.familyRole === "member" ? "家庭组成员 子号" : ""),
    account.ageStatus === "needs_verification" ? "年龄验证 需年龄验证" : (account.ageStatus === "verified" ? "已过龄" : ""),
    account.paymentProfileStatus === "has_profile" ? "已有付款资料 付款资料" : (account.paymentProfileStatus === "no_profile" ? "无付款资料" : ""),
    connection[account.networkMode], poolEntry?.name || "", sec?.proxyDisplay || account.proxyLabel || "",
    account.recoveryEmail, authorization[account.authorization][0], twoFactor[account.twoFactor][0],
    antigravity[account.antigravityState][0],
    verifySearchTokens,
  ];
  const haystack = queryText(fields.join(" "));
  return query.split(/\s+/).every((term) => haystack.includes(term));
}

function hasCreditValue(v) {
  return v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0;
}

function matchesFilters(account) {
  const tags = Array.isArray(account.tags) ? account.tags : [];
  if (state.statusFilter) {
    if (state.statusFilter === "needs_verification_clean") {
      if (!isUnverifiedSms(account)) return false;
    } else if (state.statusFilter === "verify_round_1") {
      if (resolveVerifyRound(account) !== 1) return false;
    } else if (state.statusFilter === "verify_round_2plus") {
      if (resolveVerifyRound(account) < 2) return false;
    } else if (state.statusFilter === "available_basic_gemini") {
      if (!isBasicGeminiOnly(account)) return false;
    } else if (state.statusFilter === "blocker_no_downgrade") {
      if (!(tags.includes("无法降级") || tags.includes("仅扫码"))) return false;
    } else if (state.statusFilter === "blocker_face") {
      if (!tags.includes("人脸")) return false;
    } else if (state.statusFilter === "blocker_birthday") {
      if (!tags.includes("缺生日") && account.ageStatus !== "needs_birthday") return false;
    } else if (account.antigravityState !== state.statusFilter) {
      return false;
    }
  }
  if (state.paymentFilter) {
    const pay = account.paymentProfileStatus || "unknown";
    if (pay !== state.paymentFilter) return false;
  }
  if (state.subscriptionFilter) {
    if (state.subscriptionFilter === "__none__") {
      if (account.subscription) return false;
    } else if (state.subscriptionFilter === "__ultra__") {
      if (!isTierUltra(account)) return false;
    } else if (state.subscriptionFilter === "__pro__") {
      if (!isTierPro(account)) return false;
    } else if (account.subscription !== state.subscriptionFilter) {
      return false;
    }
  }
  if (state.familyRoleFilter) {
    if (state.familyRoleFilter === "none") {
      if (account.familyRole) return false;
    } else if (account.familyRole !== state.familyRoleFilter) {
      return false;
    }
  }
  if (state.customGroupFilter) {
    const grp = String(account.accountGroup || "").trim();
    if (state.customGroupFilter === "__ungrouped__") {
      if (grp) return false;
    } else if (grp !== state.customGroupFilter) {
      return false;
    }
  }
  if (state.tagFilter) {
    if (state.tagFilter === "__none__") {
      if ((account.tags || []).length > 0) return false;
    } else if (!(account.tags || []).includes(state.tagFilter)) {
      return false;
    }
  }
  if (state.notesOnly && !String(account.notes || "").trim()) return false;
  if (state.creditsFilter) {
    const hasFlow = hasCreditValue(account.flowCredits) && Number(account.flowCredits) > 0;
    const hasColab = hasCreditValue(account.colabCcu) && Number(account.colabCcu) > 0;
    const checked = hasCreditValue(account.flowCredits) || hasCreditValue(account.colabCcu);
    if (state.creditsFilter === "flow_has" && !hasFlow) return false;
    if (state.creditsFilter === "colab_has" && !hasColab) return false;
    if (state.creditsFilter === "checked" && !checked) return false;
    if (state.creditsFilter === "unchecked" && checked) return false;
  }
  const region = account.region ? "region:" + account.region : "missing";
  if (state.region && state.region !== region) return false;
  const date = account.subscriptionExpires;
  const expiry = date ? (date < state.usage.localDate ? "expired" : "active") : "unknown";
  return !state.expiry || state.expiry === expiry;
}

function sortAccounts(list) {
  const arr = [...list];
  const cmpEmail = (a, b) => a.email.localeCompare(b.email);
  const createdTs = (acc) => (acc.createdAt ? (Date.parse(acc.createdAt) || 0) : 0);
  switch (state.sort) {
    case "imported_desc":
      return arr.sort((a, b) => {
        const ta = createdTs(a);
        const tb = createdTs(b);
        if (ta !== tb) return tb - ta;
        const ra = Number(a.rowOrder) || 0;
        const rb = Number(b.rowOrder) || 0;
        return ra !== rb ? rb - ra : cmpEmail(a, b);
      });
    case "imported_asc":
      return arr.sort((a, b) => {
        const ta = createdTs(a);
        const tb = createdTs(b);
        if (ta !== tb) return ta - tb;
        const ra = Number(a.rowOrder) || 0;
        const rb = Number(b.rowOrder) || 0;
        return ra !== rb ? ra - rb : cmpEmail(a, b);
      });
    case "stale_first":
      return arr.sort((a, b) => {
        const ta = a.lastOpenedAt ? Date.parse(a.lastOpenedAt) : 0;
        const tb = b.lastOpenedAt ? Date.parse(b.lastOpenedAt) : 0;
        return ta !== tb ? ta - tb : cmpEmail(a, b);
      });
    case "recent_open":
      return arr.sort((a, b) => {
        const ta = a.lastOpenedAt ? Date.parse(a.lastOpenedAt) : 0;
        const tb = b.lastOpenedAt ? Date.parse(b.lastOpenedAt) : 0;
        return tb !== ta ? tb - ta : cmpEmail(a, b);
      });
    case "expiry_soon":
      return arr.sort((a, b) => {
        const ea = a.subscriptionExpires || "9999-99-99";
        const eb = b.subscriptionExpires || "9999-99-99";
        return ea !== eb ? ea.localeCompare(eb) : cmpEmail(a, b);
      });
    case "quota_low":
      return arr.sort((a, b) => {
        const qa = minQuotaScore(a);
        const qb = minQuotaScore(b);
        const va = qa == null ? 999 : qa;
        const vb = qb == null ? 999 : qb;
        return va !== vb ? va - vb : cmpEmail(a, b);
      });
    case "quota_high":
      return arr.sort((a, b) => {
        const qa = minQuotaScore(a);
        const qb = minQuotaScore(b);
        const va = qa == null ? -1 : qa;
        const vb = qb == null ? -1 : qb;
        return vb !== va ? vb - va : cmpEmail(a, b);
      });
    case "flow_high":
      return arr.sort((a, b) => {
        const va = hasCreditValue(a.flowCredits) ? Number(a.flowCredits) : -1;
        const vb = hasCreditValue(b.flowCredits) ? Number(b.flowCredits) : -1;
        return vb !== va ? vb - va : cmpEmail(a, b);
      });
    case "colab_high":
      return arr.sort((a, b) => {
        const va = hasCreditValue(a.colabCcu) ? Number(a.colabCcu) : -1;
        const vb = hasCreditValue(b.colabCcu) ? Number(b.colabCcu) : -1;
        return vb !== va ? vb - va : cmpEmail(a, b);
      });
    default:
      return arr.sort(cmpEmail);
  }
}

function filteredAccounts() {
  const listIds = state.listFilter?.ids instanceof Set ? state.listFilter.ids : null;
  const list = state.accounts.filter((a) => {
    if (listIds && !listIds.has(a.id)) return false;
    return matchesView(a) && matchesFilters(a) && matchesQuery(a);
  });
  return sortAccounts(list);
}

function renderRegions() {
  const select = byId("region-filter");
  const counts = new Map();
  let missing = 0;
  for (const account of state.accounts) {
    if (!account.region) missing += 1;
    else counts.set(account.region, (counts.get(account.region) || 0) + 1);
  }
  const options = [node("option", "全部地区（" + state.accounts.length + "）")];
  options[0].value = "";
  for (const [region, count] of [...counts].sort(([a], [b]) => a.localeCompare(b, "zh-CN"))) {
    const item = node("option", region + "（" + count + "）");
    item.value = "region:" + region;
    options.push(item);
  }
  const unspecified = node("option", "未设置（" + missing + "）");
  unspecified.value = "missing";
  options.push(unspecified);
  if (!options.some((option) => option.value === state.region)) state.region = "";
  select.replaceChildren(...options);
  select.value = state.region;

  // 订阅筛选下拉
  const subSel = byId("subscription-filter");
  if (subSel) {
    const subCounts = new Map();
    let noSub = 0;
    for (const acc of state.accounts) {
      const s = String(acc.subscription || "").trim();
      if (!s) noSub += 1;
      else subCounts.set(s, (subCounts.get(s) || 0) + 1);
    }
    const subOpts = [node("option", "全部订阅")];
    subOpts[0].value = "";
    for (const [subName, cnt] of [...subCounts].sort(([a], [b]) => a.localeCompare(b, "zh-CN"))) {
      const opt = node("option", `${subName}（${cnt}）`);
      opt.value = subName;
      subOpts.push(opt);
    }
    const noneOpt = node("option", `普通 / 无订阅（${noSub}）`);
    noneOpt.value = "__none__";
    subOpts.push(noneOpt);
    if (!subOpts.some((o) => o.value === state.subscriptionFilter)) state.subscriptionFilter = "";
    subSel.replaceChildren(...subOpts);
    subSel.value = state.subscriptionFilter;
  }

  // 标签筛选下拉（可与地区/订阅/状态组合筛选）
  const tagSel = byId("tag-filter");
  if (tagSel) {
    const tagCounts = new Map();
    let noTag = 0;
    for (const acc of state.accounts) {
      const list = acc.tags || [];
      if (list.length === 0) noTag += 1;
      else for (const t of list) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
    const tagOpts = [node("option", "全部标签")];
    tagOpts[0].value = "";
    for (const [t, cnt] of [...tagCounts].sort(([a], [b]) => a.localeCompare(b, "zh-CN"))) {
      const opt = node("option", `${t}（${cnt}）`);
      opt.value = t;
      tagOpts.push(opt);
    }
    const noTagOpt = node("option", `无标签（${noTag}）`);
    noTagOpt.value = "__none__";
    tagOpts.push(noTagOpt);
    if (!tagOpts.some((o) => o.value === state.tagFilter)) state.tagFilter = "";
    tagSel.replaceChildren(...tagOpts);
    tagSel.value = state.tagFilter;
  }

  // 详情弹窗家庭组 datalist
  const fgList = byId("family-group-datalist");
  if (fgList) {
    const names = new Set();
    for (const acc of state.accounts) {
      if (acc.familyGroupName) names.add(acc.familyGroupName);
    }
    fgList.replaceChildren(...[...names].sort((a, b) => a.localeCompare(b, "zh-CN")).map((n) => {
      const opt = document.createElement("option");
      opt.value = n;
      return opt;
    }));
  }

  // 自定义账号分组筛选下拉 & datalist
  const cgDatalist = byId("custom-group-datalist");
  if (cgDatalist) {
    cgDatalist.replaceChildren(...state.customGroups.map((n) => {
      const opt = document.createElement("option");
      opt.value = n;
      return opt;
    }));
  }
  const cgSel = byId("custom-group-filter");
  if (cgSel) {
    const grpCounts = new Map();
    let ungrouped = 0;
    for (const acc of state.accounts) {
      const g = String(acc.accountGroup || "").trim();
      if (!g) ungrouped += 1;
      else grpCounts.set(g, (grpCounts.get(g) || 0) + 1);
    }
    const opts = [node("option", "全部账号分组")];
    opts[0].value = "";
    for (const name of state.customGroups) {
      const opt = node("option", `📁 ${name}（${grpCounts.get(name) || 0}）`);
      opt.value = name;
      opts.push(opt);
    }
    const ugOpt = node("option", `未分组（${ungrouped}）`);
    ugOpt.value = "__ungrouped__";
    opts.push(ugOpt);
    if (!opts.some((o) => o.value === state.customGroupFilter)) state.customGroupFilter = "";
    cgSel.replaceChildren(...opts);
    cgSel.value = state.customGroupFilter;
  }
}

function applyClassificationModeUi() {
  // v0.12.1 统一为「左侧精简导航 + 顶部组合筛选浮层」，无需割裂切换
}

function makeFolderSvg() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "ic nav-ic");
  svg.setAttribute("width", "13");
  svg.setAttribute("height", "13");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z");
  svg.append(p);
  return svg;
}

function renderActiveFilterChips() {
  const strip = byId("active-filters-strip");
  const badge = byId("active-filter-count");
  const triggerBtn = byId("filter-popover-btn");
  const chips = [];
  const selectLabel = (id) => {
    const el = byId(id);
    if (!el) return "";
    const opt = el.options[el.selectedIndex];
    return opt ? opt.textContent.trim() : el.value;
  };
  const syncHasVal = (id, active) => {
    const el = byId(id);
    if (el) el.classList.toggle("has-val", Boolean(active));
  };
  syncHasVal("status-filter", state.statusFilter);
  syncHasVal("region-filter", state.region);
  syncHasVal("subscription-filter", state.subscriptionFilter);
  syncHasVal("expiry-filter", state.expiry);
  syncHasVal("payment-filter", state.paymentFilter);
  syncHasVal("family-role-filter", state.familyRoleFilter);
  syncHasVal("custom-group-filter", state.customGroupFilter);
  syncHasVal("tag-filter", state.tagFilter);
  syncHasVal("credits-filter", state.creditsFilter);

  if (state.statusFilter) chips.push({ text: `状态：${selectLabel("status-filter")}`, clear: () => { state.statusFilter = ""; if (byId("status-filter")) byId("status-filter").value = ""; } });
  if (state.region) chips.push({ text: `地区：${state.region}`, clear: () => { state.region = ""; if (byId("region-filter")) byId("region-filter").value = ""; } });
  if (state.subscriptionFilter) chips.push({ text: `订阅：${selectLabel("subscription-filter")}`, clear: () => { state.subscriptionFilter = ""; if (byId("subscription-filter")) byId("subscription-filter").value = ""; } });
  if (state.expiry) chips.push({ text: `到期：${selectLabel("expiry-filter")}`, clear: () => { state.expiry = ""; if (byId("expiry-filter")) byId("expiry-filter").value = ""; } });
  if (state.paymentFilter) chips.push({ text: `付款：${selectLabel("payment-filter")}`, clear: () => { state.paymentFilter = ""; if (byId("payment-filter")) byId("payment-filter").value = ""; } });
  if (state.familyRoleFilter) chips.push({ text: `家庭：${selectLabel("family-role-filter")}`, clear: () => { state.familyRoleFilter = ""; if (byId("family-role-filter")) byId("family-role-filter").value = ""; } });
  if (state.customGroupFilter) chips.push({ text: `分组：${selectLabel("custom-group-filter")}`, clear: () => { state.customGroupFilter = ""; if (byId("custom-group-filter")) byId("custom-group-filter").value = ""; } });
  if (state.tagFilter) chips.push({ text: `标签：${selectLabel("tag-filter")}`, clear: () => { state.tagFilter = ""; if (byId("tag-filter")) byId("tag-filter").value = ""; } });
  if (state.notesOnly) chips.push({ text: "仅有备注", clear: () => { state.notesOnly = false; if (byId("notes-only-filter")) byId("notes-only-filter").checked = false; } });

  if (badge) {
    badge.hidden = chips.length === 0;
    badge.textContent = String(chips.length);
  }
  if (triggerBtn) triggerBtn.classList.toggle("is-active", chips.length > 0);
  if (!strip) return;
  strip.hidden = chips.length === 0;
  strip.replaceChildren();
  if (chips.length === 0) return;

  for (const ch of chips) {
    const el = node("span", "", "af-chip");
    const txt = node("span", ch.text);
    const xBtn = button("×", "af-chip-x", () => {
      ch.clear();
      state.page = 1;
      render();
    });
    xBtn.setAttribute("aria-label", "移除筛选 " + ch.text);
    el.append(txt, xBtn);
    strip.append(el);
  }
  const clearAllBtn = button("清除全部", "text-button", () => clearFilters());
  strip.append(clearAllBtn);
}

function setClassificationMode(mode, persist = true) {
  const next = mode === "filter" ? "filter" : "sidebar";
  if (next === state.classificationMode && persist) {
    applyClassificationModeUi();
    return;
  }
  state.classificationMode = next;
  if (next === "filter") {
    // 若当前停在仅左侧模式可见的视图，平滑迁移到顶部对应筛选下拉，避免列表突变
    const viewToFilter = {
      verified: () => { state.statusFilter = "available"; if (byId("status-filter")) byId("status-filter").value = "available"; },
      unverified_sms: () => { state.statusFilter = "needs_verification_clean"; if (byId("status-filter")) byId("status-filter").value = "needs_verification_clean"; },
      unverified_face: () => { state.statusFilter = "blocker_face"; if (byId("status-filter")) byId("status-filter").value = "blocker_face"; },
      unverified_qr: () => { state.statusFilter = "blocker_no_downgrade"; if (byId("status-filter")) byId("status-filter").value = "blocker_no_downgrade"; },
      payment_has: () => { state.paymentFilter = "has_profile"; if (byId("payment-filter")) byId("payment-filter").value = "has_profile"; },
      payment_none: () => { state.paymentFilter = "no_profile"; if (byId("payment-filter")) byId("payment-filter").value = "no_profile"; },
      family_manager: () => { state.familyRoleFilter = "manager"; if (byId("family-role-filter")) byId("family-role-filter").value = "manager"; },
      family_member: () => { state.familyRoleFilter = "member"; if (byId("family-role-filter")) byId("family-role-filter").value = "member"; },
      tier_ultra: () => {
        const sub = state.accounts.find(isTierUltra)?.subscription || "__ultra__";
        state.subscriptionFilter = sub;
        if (byId("subscription-filter")) byId("subscription-filter").value = sub;
      },
      tier_pro: () => {
        const sub = state.accounts.find(isTierPro)?.subscription || "__pro__";
        state.subscriptionFilter = sub;
        if (byId("subscription-filter")) byId("subscription-filter").value = sub;
      },
      tier_free: () => { state.subscriptionFilter = "__none__"; if (byId("subscription-filter")) byId("subscription-filter").value = "__none__"; },
    };
    const sidebarOnlyViews = new Set(["verified", "rt_ready", "unverified_sms", "unverified_face", "unverified_qr", "review", "payment_has", "payment_none", "family_manager", "family_member", "tier_ultra", "tier_pro", "tier_free"]);
    if (sidebarOnlyViews.has(state.view)) {
      if (viewToFilter[state.view]) viewToFilter[state.view]();
      state.view = "all";
    }
  } else {
    // 切回左侧分类模式时，清空顶部隐藏的重复下拉条件，防止暗中过滤
    state.statusFilter = "";
    state.paymentFilter = "";
    state.subscriptionFilter = "";
    state.familyRoleFilter = "";
    state.customGroupFilter = "";
    state.tagFilter = "";
    if (byId("status-filter")) byId("status-filter").value = "";
    if (byId("payment-filter")) byId("payment-filter").value = "";
    if (byId("subscription-filter")) byId("subscription-filter").value = "";
    if (byId("family-role-filter")) byId("family-role-filter").value = "";
    if (byId("custom-group-filter")) byId("custom-group-filter").value = "";
    if (byId("tag-filter")) byId("tag-filter").value = "";
  }
  applyClassificationModeUi();
  if (persist) {
    try { localStorage.setItem("caw.classificationMode", next); } catch { /* ignore */ }
    invoke("settings_save", { ...state.settings, classificationMode: next }).then((saved) => {
      state.settings = saved;
    }).catch(() => {});
  }
  render();
}

function setView(view, tagOrGroup = "") {
  state.view = view;
  state.page = 1;
  if (view === "tag") {
    state.tag = tagOrGroup;
    state.customGroup = "";
  } else if (view === "custom_group") {
    state.customGroup = tagOrGroup;
    state.tag = "";
  } else {
    state.tag = "";
    state.customGroup = "";
  }
  try {
    localStorage.setItem("caw.view", state.view);
    localStorage.setItem("caw.tag", state.tag);
    localStorage.setItem("caw.customGroup", state.customGroup);
  } catch { /* ignore */ }
  render();
}

function renderNavigation() {
  const totalCount = state.accounts.length;
  const runningCount = state.runtimeAvailable ? state.running.size : 0;
  let verifiedCount = 0;
  let rtCount = 0;
  let unverifiedSmsCount = 0;
  let unverifiedFaceCount = 0;
  let unverifiedQrCount = 0;
  let reviewCount = 0;
  let bannedCount = 0;
  let paymentHasCount = 0;
  let paymentNoneCount = 0;
  let familyMgrCount = 0;
  let familyMemCount = 0;
  let ultraCount = 0;
  let proCount = 0;
  let freeCount = 0;
  let proxyCount = 0;
  let totpCount = 0;
  let staleCount = 0;
  let agWaitCount = 0;
  const grpCounts = new Map();
  let ungroupedCount = 0;
  const tags = new Map();

  for (const a of state.accounts) {
    if (a.antigravityState === "available") verifiedCount += 1;
    else if (a.antigravityState === "needs_verification") agWaitCount += 1;
    else if (a.antigravityState === "restricted") bannedCount += 1;

    if (rtPanel.isAuthorized(a.id)) rtCount += 1;
    if (isUnverifiedSms(a)) unverifiedSmsCount += 1;
    if (isUnverifiedFace(a)) unverifiedFaceCount += 1;
    if (isUnverifiedQrOnly(a)) unverifiedQrCount += 1;
    if (needsReview(a)) reviewCount += 1;

    if (a.paymentProfileStatus === "has_profile") paymentHasCount += 1;
    else if (a.paymentProfileStatus === "no_profile") paymentNoneCount += 1;

    if (a.familyRole === "manager") familyMgrCount += 1;
    else if (a.familyRole === "member") familyMemCount += 1;

    if (isTierUltra(a)) ultraCount += 1;
    else if (isTierPro(a)) proCount += 1;
    else freeCount += 1;

    if (a.networkMode === "proxy") proxyCount += 1;
    if (state.secretsMap.get(a.id)?.hasTotp) totpCount += 1;
    if (!state.running.has(a.id)) {
      const age = daysSince(a.lastOpenedAt);
      if (age != null && age >= 7) staleCount += 1;
    }

    const g = String(a.accountGroup || "").trim();
    if (!g) ungroupedCount += 1;
    else grpCounts.set(g, (grpCounts.get(g) || 0) + 1);

    for (const tag of a.tags) tags.set(tag, (tags.get(tag) || 0) + 1);
  }

  const setCount = (id, val, rawNum = val) => {
    const el = byId(id);
    if (!el) return;
    el.textContent = val;
    const btn = el.closest(".nav-item");
    if (btn && btn.dataset.view !== "all") {
      btn.classList.toggle("is-empty", Number(rawNum) === 0);
    }
  };
  setCount("all-count", totalCount);
  setCount("verified-count", verifiedCount);
  setCount("rt-ready-count", rtCount);
  setCount("running-count", state.runtimeAvailable ? runningCount : "—", runningCount);
  setCount("unverified-sms-count", unverifiedSmsCount);
  setCount("unverified-face-count", unverifiedFaceCount);
  setCount("unverified-qr-count", unverifiedQrCount);
  setCount("review-count", reviewCount);
  setCount("banned-count", bannedCount);
  const availableUltraMothers = state.accounts.filter((a) => isTierUltra(a) && a.familyRole !== "member" && a.antigravityState !== "restricted").length;
  const allUltraMothers = state.accounts.filter((a) => isTierUltra(a) && a.familyRole !== "member").length;
  const carpoolBadgeEl = byId("carpool-revitalizable-count");
  if (carpoolBadgeEl) carpoolBadgeEl.textContent = String(availableUltraMothers > 0 ? availableUltraMothers : allUltraMothers);
  setCount("payment-has-count", paymentHasCount);
  setCount("payment-none-count", paymentNoneCount);
  setCount("family-manager-count", familyMgrCount);
  setCount("family-member-count", familyMemCount);
  setCount("tier-ultra-count", ultraCount);
  setCount("tier-pro-count", proCount);
  setCount("tier-free-count", freeCount);
  const cleanBannedBtn = byId("clean-banned-button");
  if (cleanBannedBtn) {
    cleanBannedBtn.hidden = bannedCount === 0;
    cleanBannedBtn.textContent = `封号 ${bannedCount}`;
  }
  for (const item of document.querySelectorAll(".nav-item")) {
    const selected = item.dataset.view === state.view;
    item.classList.toggle("is-active", selected);
    if (selected) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }

  // Apple Bento 4 格超薄指标卡片
  const unauthCount = Math.max(0, totalCount - rtCount);
  const agOkCount = verifiedCount;
  const okPct = totalCount > 0 ? Math.round((agOkCount / totalCount) * 100) : 0;

  if (byId("kpi-total")) byId("kpi-total").textContent = totalCount.toLocaleString("en-US");
  const totalChip = byId("kpi-total-chip");
  if (totalChip) {
    const tierParts = [];
    if (ultraCount > 0) tierParts.push(`Ultra ${ultraCount}`);
    if (proCount > 0) tierParts.push(`Pro ${proCount}`);
    totalChip.textContent = tierParts.join(" · ");
  }
  const proxySub = byId("kpi-proxy-sub");
  if (proxySub) {
    proxySub.textContent = state.proxyPool.length > 0 ? `${state.proxyPool.length} 个代理节点` : "独立隔离 Profile";
  }
  if (byId("kpi-rt")) byId("kpi-rt").textContent = rtCount.toLocaleString("en-US");
  const rtChip = byId("kpi-rt-chip");
  if (rtChip) rtChip.textContent = totalCount > 0 ? `${okPct}% 实测可用` : "";
  const verSub = byId("kpi-verified-sub");
  if (verSub) verSub.textContent = `已验证 ${verifiedCount}`;
  if (byId("kpi-running")) byId("kpi-running").textContent = state.runtimeAvailable ? String(runningCount) : "—";
  const liveDot = byId("live-running-dot");
  if (liveDot) liveDot.classList.toggle("is-idle", runningCount === 0);
  const runStatus = byId("kpi-running-status");
  if (runStatus) {
    runStatus.textContent = runningCount > 0 ? "运行中" : "待命";
    runStatus.classList.toggle("is-ok", runningCount > 0);
  }
  const engSub = byId("kpi-engine-sub");
  if (engSub) {
    engSub.textContent = state.shardxRuntime?.available ? "ShardX 指纹 158" : "独立隔离 Chrome";
  }
  if (byId("kpi-review")) byId("kpi-review").textContent = reviewCount.toLocaleString("en-US");

  for (const card of document.querySelectorAll(".bento-card[data-kpi-view]")) {
    card.classList.toggle("is-active", card.dataset.kpiView === state.view);
  }

  const aoBtn = byId("batch-auto-oauth-button");
  if (aoBtn) {
    aoBtn.classList.toggle("is-running", autoOAuthState.running);
    const titleSpan = aoBtn.querySelector(".di-title") || aoBtn;
    if (autoOAuthState.running) {
      titleSpan.textContent = `后台授权中 (${autoOAuthState.completed}/${autoOAuthState.total})`;
    } else if (autoOAuthState.manualQueue.length > 0) {
      titleSpan.textContent = `后台自动授权 · 待处理 ${autoOAuthState.manualQueue.length}`;
    } else if (unauthCount > 0) {
      titleSpan.textContent = `后台自动授权 (${unauthCount})`;
    } else {
      titleSpan.textContent = "后台自动授权";
    }
  }

  // 自定义账号分组列表（统一极简线性图标 + 多分组快速搜索过滤）
  const grpSearchWrap = byId("group-search-wrap");
  if (grpSearchWrap) grpSearchWrap.hidden = state.customGroups.length <= 6;
  const grpQ = String(state.groupSearch || "").trim().toLowerCase();

  const cgList = byId("custom-group-list");
  if (cgList) {
    cgList.replaceChildren();
    if (state.customGroups.length === 0) {
      cgList.append(node("p", "暂无分组，点上方 ＋ 新建", "tag-message"));
    } else {
      const visibleGroups = grpQ
        ? state.customGroups.filter((name) => name.toLowerCase().includes(grpQ))
        : state.customGroups;

      if (visibleGroups.length === 0) {
        cgList.append(node("p", "未匹配到分组", "tag-message"));
      } else {
        visibleGroups.forEach((grpName) => {
          const count = grpCounts.get(grpName) || 0;
          const selected = state.view === "custom_group" && state.customGroup === grpName;
          const row = node("div", "", "custom-group-row");
          const selBtn = button("", "tag-filter cg-select-btn" + (selected ? " is-active" : "") + (count === 0 ? " is-empty" : ""), () => setView("custom_group", grpName));
          if (selected) selBtn.setAttribute("aria-current", "true");
          const nl = node("span", "", "nav-label");
          const gDot = node("span", "", "group-color-dot");
          gDot.style.background = groupDotColor(grpName);
          const label = node("span", grpName);
          label.title = grpName;
          nl.append(gDot, label);
          selBtn.append(nl, node("span", String(count), "nav-count"));

          const ops = node("div", "", "cg-row-actions");
          const renBtn = button("✎", "cg-icon-btn", (e) => {
            e.stopPropagation();
            openCustomGroupDialog({ mode: "rename", oldName: grpName });
          });
          renBtn.title = `重命名分组「${grpName}」`;
          const delBtn = button("×", "cg-icon-btn danger", (e) => {
            e.stopPropagation();
            deleteCustomGroup(grpName, count);
          });
          delBtn.title = `删除分组「${grpName}」（不会删除组内账号）`;
          ops.append(renBtn, delBtn);
          row.append(selBtn, ops);
          cgList.append(row);
        });
      }

      if (!grpQ || "未分组".includes(grpQ)) {
        const ugSelected = state.view === "custom_group" && state.customGroup === "__ungrouped__";
        const ugBtn = button("", "tag-filter" + (ugSelected ? " is-active" : "") + (ungroupedCount === 0 ? " is-empty" : ""), () => setView("custom_group", "__ungrouped__"));
        if (ugSelected) ugBtn.setAttribute("aria-current", "true");
        const ugNl = node("span", "", "nav-label");
        const ugDot = node("span", "", "nav-dot dot-free");
        ugNl.append(ugDot, node("span", "未分组"));
        ugBtn.append(ugNl, node("span", String(ungroupedCount), "nav-count"));
        cgList.append(ugBtn);
      }
    }
  }

  const tagList = byId("tag-list");
  if (tagList) {
    tagList.replaceChildren();
    if (tags.size === 0) tagList.append(node("p", "暂无标签", "tag-message"));
    for (const [tag, count] of [...tags.entries()].sort((a, b) => a[0].localeCompare(b[0], "zh-CN"))) {
      const selected = state.view === "tag" && state.tag === tag;
      const item = button("", "tag-filter" + (selected ? " is-active" : ""), () => setView("tag", tag));
      if (selected) item.setAttribute("aria-current", "true");
      const name = node("span", tag);
      name.title = tag;
      item.append(name, node("span", String(count), "nav-count"));
      tagList.append(item);
    }
  }

  const resetBtn = byId("reset-filters-btn");
  if (resetBtn) {
    const hasActiveFilter = Boolean(
      state.query || state.listFilter || state.region || state.expiry || state.notesOnly ||
      state.statusFilter || state.paymentFilter || state.subscriptionFilter ||
      state.familyRoleFilter || state.customGroupFilter || state.tagFilter || state.creditsFilter,
    );
    resetBtn.hidden = !hasActiveFilter;
  }
  renderActiveFilterChips();
  renderListFilterBanner();
  applyClassificationModeUi();
}

function maskEmail(value) {
  const at = value.indexOf("@");
  if (at < 1) return value ? "已记录辅助邮箱" : "辅助邮箱未记录";
  return value.slice(0, 1) + "•••" + value.slice(at);
}

function remainingSeconds(period = 30) {
  const p = Number(period) >= 10 ? Number(period) : 30;
  return p - (Math.floor(Date.now() / 1000) % p);
}

function updateRowTotpCountdowns() {
  if (document.hidden) return;
  for (const el of document.querySelectorAll(".totp-copy-pill")) {
    if (el.classList.contains("is-copied")) continue;
    const rem = remainingSeconds(el.dataset.period);
    el.textContent = `2FA ${rem}s`;
    el.classList.toggle("is-warn", rem <= 5);
  }
}

function flashCopiedButton(el, copiedText, originalText) {
  el.classList.add("is-copied");
  el.textContent = copiedText;
  clearTimeout(el._copiedTimer);
  el._copiedTimer = setTimeout(() => {
    el.classList.remove("is-copied");
    el.textContent = originalText;
  }, 1500);
}

async function copyRowTotp(account, el) {
  el.disabled = true;
  try {
    const res = await invoke("totp_for_account", { accountId: account.id });
    await navigator.clipboard.writeText(res.code);
    el.classList.remove("is-warn");
    el.classList.add("is-copied");
    el.textContent = "✓ " + formatCode(res.code);
    message(`已复制 ${account.email} 的 2FA 动态码 ${res.code}（剩余 ${res.remaining}s）。`);
    clearTimeout(el._copiedTimer);
    el._copiedTimer = setTimeout(() => {
      el.classList.remove("is-copied");
      const rem = remainingSeconds(el.dataset.period);
      el.textContent = `2FA ${rem}s`;
      el.classList.toggle("is-warn", rem <= 5);
    }, 1600);
  } catch (error) {
    message(String(error.message || error), true);
  } finally {
    el.disabled = false;
  }
}

async function copyRowPassword(account, el) {
  el.disabled = true;
  const orig = el.textContent;
  try {
    const res = await invoke("secrets_copy_field", { accountId: account.id, field: "password" });
    await navigator.clipboard.writeText(res.value);
    flashCopiedButton(el, "✓ 密码", orig);
    message(`已复制 ${account.email} 的登录密码。`);
  } catch (error) {
    message(String(error.message || error), true);
  } finally {
    el.disabled = false;
  }
}

async function copyRowRt(account, el) {
  el.disabled = true;
  const orig = el.textContent;
  try {
    const res = await invoke("rt_get_secret", { accountId: account.id });
    await navigator.clipboard.writeText(res.refreshToken);
    flashCopiedButton(el, "✓ RT", orig);
    message(`已复制 ${account.email} 的完整 refresh_token。`);
  } catch (error) {
    message(String(error.message || error), true);
  } finally {
    el.disabled = false;
  }
}

async function copyRowRecovery(account, el) {
  if (!account.recoveryEmail) return;
  const orig = el.textContent;
  try {
    await navigator.clipboard.writeText(account.recoveryEmail);
    flashCopiedButton(el, "✓ 辅邮", orig);
    message(`已复制 ${account.email} 的辅助邮箱 ${account.recoveryEmail}。`);
  } catch {
    message("复制辅助邮箱失败。", true);
  }
}

async function copyRowBundle(account, includeRt, el) {
  if (el) el.disabled = true;
  const orig = el ? el.textContent : "";
  try {
    const res = await invoke("account_copy_bundle", { accountId: account.id, includeRt });
    await navigator.clipboard.writeText(res.text);
    if (el) flashCopiedButton(el, includeRt ? "✓ 全套+RT" : "✓ 全套", orig);
    const label = res.fields.join(" / ");
    message(`已复制 ${account.email} 的全套信息（${label}${includeRt ? "" : " · 不含 RT"}）。`);
  } catch (error) {
    message(String(error.message || error), true);
  } finally {
    if (el) el.disabled = false;
  }
}

async function openFloatingFor(accountId) {
  try {
    await invoke("floating_open", { accountId, focus: true });
  } catch (error) {
    message("无法打开小浮窗：" + String(error.message || error), true);
  }
}

async function openAccountUrl(account, url, label = "网页") {
  if (!account || !url) return;
  try {
    const res = await invoke("open_account_url", { id: account.id, url, openFloating: state.autoFloating });
    await loadWorkspace();
    setTimeout(() => refreshRunning(), 600);
    if (res?.autoReauthStarted) {
      message(`已用 ${account.email} 的独立浏览器打开${label}，并已自动启用重新验证填表（遇「验证是您本人」将自动点选并填入 2FA/密码）。`);
    } else {
      message(`已用 ${account.email} 的独立 Chrome 打开${label}。`);
    }
  } catch (error) {
    message(`打开${label}失败：` + String(error.message || error), true);
  }
}

async function probeProfileInfo(account, silent = false) {
  if (!account || state.probingProfile.has(account.id)) return null;
  state.probingProfile.add(account.id);
  render();
  if (!silent) message(`正在后台无头读取 ${account.email} 的 Google 关联地区、条款生效日、年龄与付款资料状态…`);
  try {
    const res = await invoke("probe_profile_info", { accountId: account.id });
    await loadWorkspace();
    if (!silent) {
      if (!res.signedIn) {
        message(`${account.email} 的独立 Chrome 尚未登录 Google，请先点「打开」或「授权」登录后再读关联地区。`, true);
      } else {
        const parts = [];
        if (res.country) parts.push(`关联地区：${res.country}`);
        if (res.effectiveDate) parts.push(`条款生效 ${res.effectiveDate}`);
        if (res.ageStatus === "needs_verification") {
          const m = res.ageMethods?.length ? `（支持 ${res.ageMethods.join(" / ")}）` : "";
          parts.push(`需年龄验证${m}`);
        } else if (res.ageStatus === "verified") {
          parts.push("已通过年龄验证");
        } else if (res.ageStatus === "needs_birthday") {
          parts.push("缺生日");
        }
        if (res.paymentProfileStatus === "has_profile") {
          parts.push("已有付款资料");
        } else if (res.paymentProfileStatus === "no_profile") {
          parts.push("无付款资料");
        } else if (res.paymentProbeReason === "reauth_ambiguous" || res.paymentProbeReason === "reauth_unverified") {
          parts.push("付款资料需重验");
        } else if (res.paymentProfileStatus === "unknown") {
          parts.push("付款资料未确认");
        }
        message(`✓ ${account.email} 读取完成：${parts.join(" · ") || "未发现可更新字段"}。`);
      }
    }
    return res;
  } catch (error) {
    if (!silent) message(`${account.email} 读取资料失败：` + String(error.message || error), true);
    return { error: String(error.message || error) };
  } finally {
    state.probingProfile.delete(account.id);
    render();
  }
}

function getBatchProbeTargets() {
  const scope = byId("bp-scope")?.value || "unprobed";
  const incProfile = byId("bp-include-profile")?.checked !== false;
  const incFamily = Boolean(byId("bp-include-family")?.checked);
  let pool = [];
  if (scope === "selected") {
    pool = state.accounts.filter((a) => state.selected.has(a.id));
  } else if (scope === "filtered") {
    pool = filteredAccounts();
  } else if (scope === "all") {
    pool = [...state.accounts];
  } else {
    pool = state.accounts.filter((a) => {
      const needProfile = incProfile && (!a.region || !a.paymentProfileStatus || a.paymentProfileStatus === "unknown");
      const needFamily = incFamily && !a.familyGroupId;
      return needProfile || needFamily;
    });
  }
  return pool;
}

function updateBatchProbePreview() {
  const incProfile = byId("bp-include-profile")?.checked !== false;
  const incFamily = Boolean(byId("bp-include-family")?.checked);
  const targets = getBatchProbeTargets();
  const countEl = byId("bp-target-count");
  if (countEl) countEl.textContent = `${targets.length} 个账号`;
  const startBtn = byId("bp-start");
  if (startBtn && !state.batchProbing) {
    startBtn.disabled = targets.length === 0 || (!incProfile && !incFamily);
  }
  const fb = byId("bp-feedback");
  if (fb && !state.batchProbing) {
    if (!incProfile && !incFamily) {
      fb.textContent = "请至少勾选一项探测项目（地区/付款 或 家庭组）。";
      fb.classList.add("rt-error");
    } else if (targets.length === 0) {
      fb.textContent = "当前范围内没有符合条件的账号，可切换目标范围。";
      fb.classList.remove("rt-error");
    } else {
      fb.textContent = "";
      fb.classList.remove("rt-error");
    }
  }
}

function openBatchProbeDialog(preferredScope = "") {
  if (!batchProbeDialog) return;
  const scopeEl = byId("bp-scope");
  if (!state.batchProbing) {
    if (preferredScope) {
      scopeEl.value = preferredScope;
    } else {
      scopeEl.value = state.selected.size > 0 ? "selected" : "unprobed";
    }
    byId("bp-progress-box").hidden = true;
    byId("bp-log").hidden = true;
    byId("bp-log").replaceChildren();
    byId("bp-stop").hidden = true;
    byId("bp-feedback").textContent = "";
    byId("bp-feedback").classList.remove("rt-error");
  }
  updateBatchProbePreview();
  if (!batchProbeDialog.open) batchProbeDialog.showModal();
}

function appendBatchProbeLog(text, tone = "") {
  const logEl = byId("bp-log");
  if (!logEl) return;
  logEl.hidden = false;
  const item = node("div", text, "batch-log-item" + (tone ? " " + tone : ""));
  logEl.append(item);
  logEl.scrollTop = logEl.scrollHeight;
}

async function runBatchProbe() {
  if (state.batchProbing) return;
  const incProfile = byId("bp-include-profile")?.checked !== false;
  const incFamily = Boolean(byId("bp-include-family")?.checked);
  if (!incProfile && !incFamily) {
    updateBatchProbePreview();
    return;
  }
  const targets = getBatchProbeTargets();
  if (targets.length === 0) {
    updateBatchProbePreview();
    return;
  }

  state.batchProbing = true;
  batchProbeAbort = false;
  bgTaskManager.start("batch_probe", {
    title: "批量测地区 / 付款 / 家庭",
    dialog: batchProbeDialog,
    bgBtnId: "bp-bg-btn",
    onStop: () => {
      batchProbeAbort = true;
      const sb = byId("bp-stop");
      if (sb) sb.disabled = true;
      byId("bp-feedback").textContent = "正在等待当前账号探测完成后停止…";
    },
  });
  bgTaskManager.update("batch_probe", { current: 0, total: targets.length, text: `准备开始 (0/${targets.length})…` });
  const topBtn = byId("batch-probe-button");
  const selBtn = byId("sel-batch-probe");
  const startBtn = byId("bp-start");
  const stopBtn = byId("bp-stop");
  const fb = byId("bp-feedback");
  const progBox = byId("bp-progress-box");
  const progLbl = byId("bp-progress-label");
  const progNum = byId("bp-progress-num");
  const progFill = byId("bp-progress-fill");

  if (topBtn) topBtn.classList.add("is-running");
  if (selBtn) selBtn.disabled = true;
  if (startBtn) startBtn.disabled = true;
  if (stopBtn) { stopBtn.hidden = false; stopBtn.disabled = false; }
  byId("bp-scope").disabled = true;
  byId("bp-include-profile").disabled = true;
  byId("bp-include-family").disabled = true;
  byId("bp-log").replaceChildren();
  progBox.hidden = false;
  progFill.style.width = "0%";
  fb.classList.remove("rt-error");

  let profileOk = 0;
  let httpFastCount = 0;
  let familyMatchedTotal = 0;
  let skipped = 0;
  let failed = 0;
  let completedCount = 0;
  const startedAt = Date.now();
  const alreadyMappedFamilyIds = new Set();
  // v0.14.0：纯资料探测走 Cookie→HTTP 极速并发（8 并发，主进程对浏览器回落自动限 2 并发）；含家庭组同步时 4 并发
  const probeConcurrency = incFamily ? Math.min(4, targets.length) : Math.min(8, targets.length);
  let cursor = 0;

  try {
    const worker = async () => {
      while (!batchProbeAbort) {
        const i = cursor++;
        if (i >= targets.length) break;
        const acc = targets[i];

        if (state.running.has(acc.id)) {
          skipped += 1;
          completedCount += 1;
          appendBatchProbeLog(`[${completedCount}/${targets.length}] ${acc.email} · 跳过（独立窗口运行中）`, "warn");
          continue;
        }

        const summaryParts = [];
        let hadError = false;
        let usedHttp = false;

        if (incProfile) {
          let res = null;
          try {
            res = await invoke("probe_profile_info", { accountId: acc.id });
          } catch (err) {
            res = { signedIn: false, error: String(err?.message || err) };
          }
          if (res && res.signedIn) {
            profileOk += 1;
            if (res.mode === "http") { usedHttp = true; httpFastCount += 1; }
            const regionText = res.country || res.region;
            if (regionText) summaryParts.push(`地区 ${regionText}`);
            if (res.paymentProfileStatus === "has_profile") summaryParts.push(`已有付款资料${res.paymentCountry ? "(" + res.paymentCountry + ")" : ""}`);
            else if (res.paymentProfileStatus === "no_profile") summaryParts.push("无付款资料");
            else if (res.paymentProbeReason === "reauth_ambiguous" || res.paymentProbeReason === "reauth_unverified") summaryParts.push("付款资料需重验");
            else summaryParts.push("付款资料未确认");
            if (res.ageStatus === "needs_birthday") summaryParts.push("缺生日");
            if (summaryParts.length === 0) summaryParts.push("资料已同步");
          } else if (res && !res.error && !res.signedIn) {
            skipped += 1;
            summaryParts.push("未登录 Google");
          } else {
            hadError = true;
            failed += 1;
            summaryParts.push("资料失败：" + String(res?.error || "未知错误"));
          }
        }

        if (incFamily && !batchProbeAbort) {
          if (alreadyMappedFamilyIds.has(acc.id)) {
            summaryParts.push("家庭组已由同组账号同步");
          } else {
            try {
              const famRes = await invoke("probe_family_group", { accountId: acc.id });
              if (famRes?.hasFamilyGroup && Array.isArray(famRes.members) && famRes.members.length > 0) {
                const matched = famRes.members.filter((m) => m.matchedAccountId);
                if (matched.length > 0) {
                  const assignments = matched.map((m) => ({
                    accountId: m.matchedAccountId,
                    role: m.role === "manager" ? "manager" : "member",
                    slot: m.suggestedSlot >= 1 && m.suggestedSlot <= 6 ? m.suggestedSlot : 0,
                  }));
                  await invoke("apply_family_group", {
                    familyGroupId: famRes.familyGroupId,
                    familyGroupName: famRes.suggestedGroupName || famRes.familyGroupId,
                    assignments,
                  });
                  for (const m of matched) alreadyMappedFamilyIds.add(m.matchedAccountId);
                  familyMatchedTotal += matched.length;
                  summaryParts.push(`家庭组「${famRes.suggestedGroupName || famRes.familyGroupId}」同步 ${matched.length} 人`);
                } else {
                  summaryParts.push(`有家庭组（${famRes.members.length}人，无工作台匹配）`);
                }
              } else {
                summaryParts.push("未入家庭组");
              }
            } catch (famErr) {
              hadError = true;
              summaryParts.push("家庭组失败：" + String(famErr.message || famErr));
            }
          }
        }

        completedCount += 1;
        const pct = Math.round((completedCount / targets.length) * 100);
        const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
        const speed = (completedCount / elapsedSec).toFixed(1);
        progFill.style.width = `${pct}%`;
        progNum.textContent = `${completedCount} / ${targets.length}`;
        progLbl.textContent = `已完成：${acc.email} · ${speed} 号/秒`;
        fb.textContent = `⚡ ${probeConcurrency} 并发 (${completedCount}/${targets.length} · ${speed} 号/秒 · 协议极速 ${httpFastCount})`;
        bgTaskManager.update("batch_probe", { current: completedCount, total: targets.length, text: `${completedCount}/${targets.length} (${speed}/s) · ${acc.email}` });

        appendBatchProbeLog(
          `[${completedCount}/${targets.length}] ${usedHttp ? "⚡ " : ""}${acc.email} · ${summaryParts.join(" / ")}`,
          hadError ? "error" : "ok",
        );
      }
    };

    await Promise.all(Array.from({ length: probeConcurrency }, () => worker()));
    if (batchProbeAbort) {
      appendBatchProbeLog("⏹ 已按你的要求中止剩余探测任务。", "warn");
    }

    progFill.style.width = "100%";
    await loadWorkspace();
    const totalSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    const doneParts = [];
    if (incProfile) doneParts.push(`资料成功 ${profileOk}${httpFastCount ? `（⚡协议极速 ${httpFastCount}）` : ""}`);
    if (incFamily) doneParts.push(`家庭组同步 ${familyMatchedTotal} 人`);
    if (skipped) doneParts.push(`跳过 ${skipped}`);
    if (failed) doneParts.push(`失败 ${failed}`);
    const summaryText = `${batchProbeAbort ? "批量探测已停止" : "批量探测完成"}（耗时 ${totalSec}s）：${doneParts.join(" · ")}。`;
    progLbl.textContent = summaryText;
    fb.textContent = summaryText;
    bgTaskManager.finish("batch_probe", { summary: summaryText, isError: failed > 0 && profileOk === 0 });
    message(summaryText);
  } finally {
    state.batchProbing = false;
    batchProbeAbort = false;
    bgTaskManager.finish("batch_probe", {});
    if (topBtn) topBtn.classList.remove("is-running");
    if (selBtn) selBtn.disabled = false;
    if (stopBtn) stopBtn.hidden = true;
    byId("bp-scope").disabled = false;
    byId("bp-include-profile").disabled = false;
    byId("bp-include-family").disabled = false;
    updateBatchProbePreview();
  }
}

function updateBatchSelectBar(filteredList, pageSlice) {
  const bar = byId("batch-select-bar");
  const count = state.selected.size;
  bar.hidden = count === 0;
  byId("batch-select-count").textContent = `已选 ${count}`;

  const allFiltered = filteredList || state.lastFiltered || filteredAccounts();
  const visible = pageSlice || state.lastPageSlice || allFiltered;

  const selectAll = byId("select-all-rows");
  if (selectAll) {
    let visibleSelected = 0;
    for (const a of visible) {
      if (state.selected.has(a.id)) visibleSelected += 1;
    }
    selectAll.checked = visible.length > 0 && visibleSelected === visible.length;
    selectAll.indeterminate = visibleSelected > 0 && visibleSelected < visible.length;
  }

  const selAllBtn = byId("sel-select-all-filtered");
  if (selAllBtn) {
    if (count > 0 && allFiltered.length > visible.length) {
      let filteredSelected = 0;
      for (const a of allFiltered) {
        if (state.selected.has(a.id)) filteredSelected += 1;
      }
      const needShow = filteredSelected < allFiltered.length;
      selAllBtn.hidden = !needShow;
      if (needShow) selAllBtn.textContent = `全选全部筛选结果 (${allFiltered.length})`;
    } else {
      selAllBtn.hidden = true;
    }
  }
}

function computeUnifiedStatus(account, rtSum, basicOnly) {
  if (account.antigravityState === "restricted" || rtSum?.checkStatus === "restricted") {
    return {
      label: "已封号",
      cls: "is-err",
      title: rtSum?.lastError || "该账号的反重力服务已停用或封禁",
    };
  }
  if (account.antigravityState === "ineligible" || rtSum?.checkStatus === "ineligible") {
    return {
      label: rtSum?.ineligibleCode === "UNSUPPORTED_LOCATION" ? "地区不支持" : "资格不符",
      cls: "is-err",
      title: rtSum?.lastError || "loadCodeAssist 返回资格或地区不符",
    };
  }
  if (account.antigravityState === "needs_verification" || rtSum?.checkStatus === "needs_verification") {
    const round = resolveVerifyRound(account) || 1;
    const roundLabel = formatVerifyRoundLabel(round);
    const extraLoc = rtSum?.ineligibleCode === "UNSUPPORTED_LOCATION" ? " · 地区不符" : "";
    const detail = round >= 2
      ? `Cloud Console 一验已通过（历史通过 ${Math.max(1, Number(account.verifyPassCount) || 1)} 轮），当前触发${roundLabel}${rtSum?.lastError ? " · " + rtSum.lastError : ""}`
      : (account.consoleVerified === "unverified"
        ? `Cloud Console 实测拦一验（尚未通过一验）${rtSum?.lastError ? " · " + rtSum.lastError : ""}`
        : `Google 返回需验证（${roundLabel}）${rtSum?.lastError ? " · " + rtSum.lastError : ""}`);
    return {
      label: roundLabel + extraLoc,
      cls: round >= 2 ? "is-round2" : "is-warn",
      title: detail,
    };
  }
  if (account.antigravityState === "available") {
    if (basicOnly) {
      return {
        label: "仅基础 Gemini",
        cls: "is-basic",
        title: "仅拿到基础 Gemini 周额度（无 Claude/GPT 与 5h 桶），尚未确认通过 Cloud Console 一验",
      };
    }
    if (rtSum?.pingStatus === "ok") {
      return {
        label: "实测可用",
        cls: "is-ok",
        title: `已通过 1-token 对话活检（${rtSum.pingModel || "flash"}${rtSum.pingLatencyMs ? ` · ${rtSum.pingLatencyMs}ms` : ""}），账号正常未封`,
      };
    }
    if (rtSum?.pingStatus === "rate_limited") {
      return {
        label: "可用 · 限流",
        cls: "is-ok",
        title: "实测返回 429 额度限流，账号本身未封禁",
      };
    }
    return {
      label: "反重力可用",
      cls: "is-ok",
      title: "已通过反重力验证，可在右侧面板或菜单中执行 1-token 对话活检",
    };
  }
  if (rtPanel.hasToken(account.id)) {
    return {
      label: "RT 已存",
      cls: "is-muted",
      title: "已保存刷新令牌，尚未检测反重力状态（点击打开 RT 面板）",
    };
  }
  return {
    label: "RT 未存",
    cls: "is-muted",
    title: "尚未保存刷新令牌（点击导入或发起网页授权）",
  };
}

function makeDotsSvg() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  for (const cx of [5, 12, 19]) {
    const c = document.createElementNS(ns, "circle");
    c.setAttribute("cx", String(cx));
    c.setAttribute("cy", "12");
    c.setAttribute("r", "1.7");
    svg.append(c);
  }
  return svg;
}

function appendAccount(row, account) {
  const sec = state.secretsMap.get(account.id);
  const checked = state.selected.has(account.id);
  const running = state.running.has(account.id);
  row.classList.toggle("is-selected", checked);
  row.classList.toggle("is-running", running);
  row.classList.toggle("is-banned", account.antigravityState === "restricted");
  row.classList.toggle("is-inspected", state.inspectedAccountId === account.id);

  // 1. 复选框列（支持 Shift+点击 区间连选）
  const checkTd = node("td", "", "check-cell");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = checked;
  cb.setAttribute("aria-label", "勾选 " + account.email);
  cb.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const wantChecked = cb.checked;
    if (ev.shiftKey && state.lastSelectedId && state.lastSelectedId !== account.id) {
      const visible = state.lastFiltered?.length ? state.lastFiltered : filteredAccounts();
      const idxA = visible.findIndex((a) => a.id === state.lastSelectedId);
      const idxB = visible.findIndex((a) => a.id === account.id);
      if (idxA !== -1 && idxB !== -1) {
        const start = Math.min(idxA, idxB);
        const end = Math.max(idxA, idxB);
        for (let i = start; i <= end; i++) {
          const item = visible[i];
          if (wantChecked) state.selected.add(item.id);
          else state.selected.delete(item.id);
        }
        state.lastSelectedId = account.id;
        syncVisibleRowCheckboxes();
        updateBatchSelectBar(visible, state.lastPageSlice);
        return;
      }
    }
    if (wantChecked) state.selected.add(account.id);
    else state.selected.delete(account.id);
    state.lastSelectedId = account.id;
    row.classList.toggle("is-selected", wantChecked);
    updateBatchSelectBar(state.lastFiltered, state.lastPageSlice);
  });
  checkTd.append(cb);

  // 行点击打开右侧详情抽屉（避开按钮、输入框与链接）
  row.addEventListener("click", (ev) => {
    if (ev.target.closest("button, input, select, a, label, .inline-note-editor")) return;
    openInspector(account.id);
  });
  row.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    openRowContextMenu(ev.clientX, ev.clientY, account);
  });

  // 2. 账号与凭证列（极致降噪严格 2 行：无彩虹圆点、备注同行轻折叠）
  const identity = node("td");
  const titleLine = node("div", "", "account-title-row");
  const primaryTitle = node("span", account.name || account.email, "cell-primary account-email-title");
  primaryTitle.title = account.email;
  titleLine.append(primaryTitle);
  if (running) {
    titleLine.append(node("span", "运行中", "running-tag"));
  }
  if (account.notes) {
    const noteChip = node("span", "· " + account.notes, "inline-note-chip is-editable");
    noteChip.title = account.notes + "\n（双击原地快速编辑备注）";
    noteChip.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      startInlineNoteEdit(noteChip, account);
    });
    titleLine.append(noteChip);
  }
  const copyBtn = button("复制", "copy-chip", (e) => {
    e.stopPropagation();
    copyText(account.email, "邮箱 " + account.email);
  });
  copyBtn.title = "复制邮箱地址";
  titleLine.append(copyBtn);
  identity.append(titleLine);

  if (account.name) {
    const subEmail = node("span", account.email, "cell-secondary email account-email-sub");
    subEmail.title = account.email;
    identity.append(subEmail);
  }

  // 超轻量无框凭证条（高频密码/RT/2FA/全套常驻，辅邮/+RT/+备注 悬停渐现）
  const credStrip = node("div", "", "cred-strip");
  const hasRt = rtPanel.hasToken(account.id);
  if (sec?.hasPassword) {
    const pwdBtn = button("密码", "cred-btn", (e) => {
      e.stopPropagation();
      copyRowPassword(account, pwdBtn);
    });
    pwdBtn.title = "一键复制登录密码";
    credStrip.append(pwdBtn);
  }
  if (hasRt) {
    const rtCopyBtn = button("RT", "cred-btn cred-rt", (e) => {
      e.stopPropagation();
      copyRowRt(account, rtCopyBtn);
    });
    rtCopyBtn.title = "一键复制 refresh_token";
    credStrip.append(rtCopyBtn);
  }
  if (sec?.hasTotp) {
    const period = sec.totpPeriod || 30;
    const rem = remainingSeconds(period);
    const totpBtn = button(
      `2FA ${rem}s`,
      "totp-copy-pill" + (rem <= 5 ? " is-warn" : ""),
      (e) => {
        e.stopPropagation();
        copyRowTotp(account, totpBtn);
      },
    );
    totpBtn.dataset.accountId = account.id;
    totpBtn.dataset.period = String(period);
    totpBtn.title = "一键复制 6 位 2FA 动态码";
    credStrip.append(totpBtn);
  }
  const bundleBtn = button("全套", "cred-btn cred-bundle", (e) => {
    e.stopPropagation();
    copyRowBundle(account, false, bundleBtn);
  });
  bundleBtn.title = "复制：邮箱----密码----2FA----辅邮";
  credStrip.append(bundleBtn);
  if (hasRt) {
    const bundleRtBtn = button("+RT", "cred-btn cred-secondary cred-bundle-rt", (e) => {
      e.stopPropagation();
      copyRowBundle(account, true, bundleRtBtn);
    });
    bundleRtBtn.title = "复制：邮箱----密码----2FA----辅邮----RT";
    credStrip.append(bundleRtBtn);
  }
  if (account.recoveryEmail) {
    const recBtn = button("辅邮", "cred-btn cred-secondary cred-rec", (e) => {
      e.stopPropagation();
      copyRowRecovery(account, recBtn);
    });
    recBtn.title = "复制辅助邮箱：" + account.recoveryEmail;
    credStrip.append(recBtn);
  }
  if (!account.notes) {
    const addNoteBtn = button("+ 备注", "cred-btn cred-secondary inline-note-add", (e) => {
      e.stopPropagation();
      startInlineNoteEdit(addNoteBtn, account);
    });
    addNoteBtn.title = "原地添加备注（Enter 保存 / Esc 取消）";
    credStrip.append(addNoteBtn);
  }
  identity.append(credStrip);

  // 3. 状态与属性列（严格 1 主状态点 + 无框纯文字元信息）
  const service = node("td");
  const entStack = node("div", "", "entitlement-stack");
  const rtSum = rtPanel.getSummary(account.id);
  const basicOnly = isBasicGeminiOnly(account);
  const unified = computeUnifiedStatus(account, rtSum, basicOnly);

  const row1 = node("div", "", "status-primary-row");
  const statusBtn = document.createElement("button");
  statusBtn.type = "button";
  statusBtn.className = "status-indicator " + unified.cls;
  statusBtn.title = unified.title + "（点击查看 RT 与检测记录）";
  statusBtn.append(node("span", "", "status-dot"), node("span", unified.label));
  statusBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    rtPanel.open(account);
  });
  row1.append(statusBtn);

  // 仅付费订阅展示轻量等级标；普通账号留白，杜绝灰胶囊堆砌
  const tierText = rtSum?.tierLabel
    || (/ultra/i.test(account.subscription || "") ? "AI Ultra"
      : (/\bpro\b/i.test(account.subscription || "") ? "AI Pro" : ""));
  if (tierText === "AI Ultra") {
    row1.append(node("span", "Ultra", "tier-badge is-ultra"));
  } else if (tierText === "AI Pro") {
    row1.append(node("span", "Pro", "tier-badge is-pro"));
  }

  const activeAgEmail = String(state.antigravityEnv?.activeEmail || "").toLowerCase();
  const isAgActive = Boolean(activeAgEmail && activeAgEmail === String(account.email || "").toLowerCase());
  if (isAgActive) {
    const agActiveBadge = node("span", "当前 AG", "tier-badge is-active-sys");
    agActiveBadge.dataset.agOnly = "1";
    agActiveBadge.title = `当前本机 Antigravity 正使用该账号（${state.antigravityEnv?.mode || ""}）`;
    row1.append(agActiveBadge);
  }
  if (state.defaultChrome?.active && state.defaultChrome.activeAccountId === account.id) {
    const dcBadge = button("默认 Chrome", "tier-badge is-dc", (e) => {
      e.stopPropagation();
      restoreDefaultChrome(false);
    });
    dcBadge.title = "当前系统默认 Chrome 已接管为此账号（点击一键恢复）";
    row1.append(dcBadge);
  }
  entStack.append(row1);

  // 第 2 行：无边框中性元信息 + 仅真正卡点显示小标
  const row2 = node("div", "", "status-meta-row");
  const metaParts = [];
  if (account.region) {
    metaParts.push(node("span", account.region));
  }
  if (account.accountGroup) {
    const grpLink = button("", "meta-link is-grp-tag", (e) => {
      e.stopPropagation();
      setView("custom_group", account.accountGroup);
    });
    const gDot = node("span", "", "group-color-dot");
    gDot.style.background = groupDotColor(account.accountGroup);
    const gTxt = node("span", account.accountGroup);
    gTxt.style.overflow = "hidden";
    gTxt.style.textOverflow = "ellipsis";
    grpLink.append(gDot, gTxt);
    grpLink.title = `分组：${account.accountGroup}（点击筛选该组）`;
    metaParts.push(grpLink);
  }
  if (account.familyGroupId || account.familyGroupName) {
    const rolePrefix = account.familyRole === "manager" ? "母号" : "子号";
    const gLabel = account.familyGroupName || account.familyGroupId;
    const slotText = account.familySlot ? `·${account.familySlot}位` : "";
    const fgSpan = node("span", `${rolePrefix} ${gLabel}${slotText}`);
    fgSpan.title = `Google 家庭组：${gLabel}`;
    metaParts.push(fgSpan);
  }
  if (account.paymentProfileStatus === "has_profile") {
    const payLabel = account.paymentCountry ? `付款:${account.paymentCountry}` : "已建付款";
    const payLink = button(payLabel, "meta-link", (e) => {
      e.stopPropagation();
      openAccountUrl(account, PAYMENTS_SETTINGS_URL, "Google 付款资料页");
    });
    payLink.title = account.paymentCountry
      ? `Google 支付资料国家：${account.paymentCountry}（家庭组匹配依据，点击打开付款资料页）`
      : "点击打开 Google 付款资料页";
    metaParts.push(payLink);
  } else if (account.paymentProfileStatus === "no_profile") {
    metaParts.push(node("span", "无付款"));
  }
  if (account.termsEffectiveDate) {
    const shortDate = account.termsEffectiveDate.replace(/^20(\d{2}-\d{2}-\d{2})$/, "$1");
    const dEl = node("span", shortDate);
    dEl.title = "服务条款生效日：" + account.termsEffectiveDate;
    metaParts.push(dEl);
  } else if (account.antigravityCheckedOn) {
    const shortDate = account.antigravityCheckedOn.replace(/^20(\d{2}-\d{2}-\d{2})$/, "$1");
    const dEl = node("span", shortDate);
    dEl.title = "最近核对：" + account.antigravityCheckedOn;
    metaParts.push(dEl);
  }
  const nonBlockerTags = (account.tags || []).filter((t) => !BLOCKER_TAG_SET.has(t));
  for (const tag of nonBlockerTags.slice(0, 2)) {
    const tLink = button("#" + tag, "meta-link", (e) => {
      e.stopPropagation();
      setView("tag", tag);
    });
    tLink.title = "标签：" + tag;
    metaParts.push(tLink);
  }
  metaParts.forEach((el, idx) => {
    if (idx > 0) row2.append(node("span", "·", "meta-sep"));
    row2.append(el);
  });

  // 真实验证卡点才使用轻色调小标签
  const accTags = Array.isArray(account.tags) ? account.tags : [];
  if (accTags.includes("无法降级")) {
    const bTag = button("仅扫码", "blocker-tag is-warn", (e) => {
      e.stopPropagation();
      state.statusFilter = "blocker_no_downgrade";
      if (byId("status-filter")) byId("status-filter").value = "blocker_no_downgrade";
      state.page = 1;
      render();
    });
    bTag.title = "无法降级（仅扫码），点击筛选全部同类账号";
    row2.append(bTag);
  }
  if (accTags.includes("人脸")) {
    const fTag = button("需人脸", "blocker-tag is-err", (e) => {
      e.stopPropagation();
      state.statusFilter = "blocker_face";
      if (byId("status-filter")) byId("status-filter").value = "blocker_face";
      state.page = 1;
      render();
    });
    fTag.title = "触发人脸/自拍验证，点击筛选全部同类账号";
    row2.append(fTag);
  }
  if (accTags.includes("缺生日") || account.ageStatus === "needs_birthday") {
    const bdTag = button("缺生日", "blocker-tag is-violet", (e) => {
      e.stopPropagation();
      state.statusFilter = "blocker_birthday";
      if (byId("status-filter")) byId("status-filter").value = "blocker_birthday";
      state.page = 1;
      render();
    });
    bdTag.title = "需补填出生日期，点击筛选";
    row2.append(bdTag);
  }

  // 家庭组视图内保留快捷调位下拉
  if (state.familyView && (account.familyGroupId || account.familyGroupName)) {
    const slotSel = document.createElement("select");
    slotSel.className = "family-slot-select";
    slotSel.setAttribute("aria-label", "调整家庭组组位");
    for (let s = 1; s <= 6; s++) {
      const o = node("option", `${s}号位`);
      o.value = String(s);
      slotSel.append(o);
    }
    slotSel.value = String(account.familySlot >= 1 && account.familySlot <= 6 ? account.familySlot : 1);
    slotSel.addEventListener("change", async (e) => {
      e.stopPropagation();
      try {
        await invoke("family_update_member", { accountId: account.id, familySlot: Number(slotSel.value), swapSlot: true });
        await loadWorkspace();
        message(`已将 ${account.email} 调整到 ${slotSel.value} 号位。`);
      } catch (err) {
        message("调整组位失败：" + String(err.message || err), true);
      }
    });
    const leaveBtn = button("移出", "micro-link", async (e) => {
      e.stopPropagation();
      try {
        await invoke("family_update_member", { accountId: account.id, remove: true });
        await loadWorkspace();
        message(`已将 ${account.email} 移出家庭组。`);
      } catch (err) {
        message("移出失败：" + String(err.message || err), true);
      }
    });
    row2.append(slotSel, leaveBtn);
  }

  if (row2.childNodes.length > 0) entStack.append(row2);
  if (state.showCreditsBadges) {
    const hasF = hasCreditValue(account.flowCredits);
    const hasC = hasCreditValue(account.colabCcu);
    if (hasF || hasC) {
      const fc = Number(account.flowCredits);
      const cc = Number(account.colabCcu);
      const cRow = node("div", "", "credits-micro-row");
      if (hasF) {
        const fText = account.flowTotalCredits > 0 ? `Flow ${fc}/${account.flowTotalCredits}` : `Flow ${fc}`;
        const fp = node("span", fText, "credit-pill is-flow");
        fp.title = `Google Flow 剩余视频积分：${fText}${account.flowTier ? ` · ${account.flowTier}` : ""}`;
        cRow.append(fp);
      }
      if (hasC) {
        const gpus = Array.isArray(account.colabEligibleGpus) && account.colabEligibleGpus.length
          ? ` (${account.colabEligibleGpus.slice(0, 2).join("/")})`
          : "";
        const cp = node("span", `Colab ${cc} CCU`, "credit-pill is-colab");
        cp.title = `Google Colab 算力余额：${cc} CCU · ${account.colabTier || "Free"}${gpus}`;
        cRow.append(cp);
      }
      entStack.append(cRow);
    }
  }
  service.append(entStack);

  // 4. 代理出口列（去框 2 行极简呈现）
  const network = node("td", "", "proxy-td");
  network.dataset.colKey = "proxy";
  const poolEntry = findPoolEntry(account.proxyId);
  let modeLabel = connection[account.networkMode] || "跟随系统";
  let cardTone = "is-idle";
  if (account.networkMode === "proxy") {
    if (poolEntry) {
      modeLabel = poolEntry.name || "代理池节点";
      cardTone = poolEntry.lastOk === false ? "is-warn" : "is-ok";
    } else if (sec?.hasProxy) {
      modeLabel = "独立代理";
      cardTone = "is-ok";
    } else {
      modeLabel = "代理未填";
      cardTone = "is-warn";
    }
  } else if (account.networkMode === "direct") {
    modeLabel = "强制直连";
  } else {
    modeLabel = "跟随系统";
  }
  const proxyDisplay = poolEntry?.maskedUrl || sec?.proxyDisplay || account.proxyLabel || "";
  const exitParts = [];
  const exitLoc = account.exitRegion || poolEntry?.exitRegion;
  if (exitLoc) exitParts.push("出口 " + exitLoc);
  if (poolEntry?.latencyMs != null && poolEntry.lastOk) exitParts.push(`${poolEntry.latencyMs}ms`);
  const proxyTipParts = [modeLabel];
  if (account.networkMode === "proxy" && proxyDisplay) proxyTipParts.push(proxyDisplay);
  if (exitParts.length > 0) proxyTipParts.push(exitParts.join(" · "));

  let proxyTitleText = modeLabel;
  let proxySubText = "";
  const parenMatch = modeLabel.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    proxyTitleText = parenMatch[1].trim();
    proxySubText = parenMatch[2].trim();
  } else if (account.networkMode === "proxy" && proxyDisplay) {
    const hostMatch = proxyDisplay.match(/@([^/:]+)(?::\d+)?/) || proxyDisplay.match(/\/\/([^/:]+)/);
    proxySubText = hostMatch ? hostMatch[1] : proxyDisplay;
  }

  const pBox = node("div", "", "proxy-clean " + cardTone);
  pBox.title = proxyTipParts.join(" · ");
  const pTop = node("div", "", "proxy-top");
  const pName = node("span", "", "proxy-name");
  if (cardTone === "is-ok" || cardTone === "is-warn") pName.append(node("span", "", "proxy-dot"));
  pName.append(node("span", proxyTitleText));
  pTop.append(pName);

  if (account.networkMode === "proxy") {
    const pHost = String(poolEntry?.host || (proxySubText && /^[a-z0-9.-]+$/i.test(proxySubText) ? proxySubText : "")).toLowerCase();
    const usedRec = (pHost && state.proxyUsedHosts?.[pHost]) || (poolEntry?.agyUsed ? {
      accountId: poolEntry.agyUsedByAccountId,
      email: poolEntry.agyUsedByEmail,
      usedAt: poolEntry.agyUsedAt,
    } : null);
    if (usedRec) {
      const sameOwner = Boolean(
        (usedRec.accountId && usedRec.accountId === account.id) ||
        (usedRec.email && usedRec.email.toLowerCase() === account.email.toLowerCase()),
      );
      const tag = node("span", sameOwner ? "AGY" : "仅养号", "proxy-agy-tag " + (sameOwner ? "is-self" : "is-other"));
      tag.title = sameOwner
        ? `该 IP (${pHost || "已绑定"}) 已由本号导出过 AGY（支持同号重导，禁止其他账号导 AGY）`
        : `该 IP (${pHost || "已绑定"}) 已给 ${usedRec.email || "其他账号"} 导过 AGY；本号仍可用于日常养号，导 AGY 时会自动跳过`;
      pTop.append(tag);
    }
  }

  if (account.networkMode === "proxy" && (poolEntry || sec?.hasProxy)) {
    const pCopyBtn = document.createElement("button");
    pCopyBtn.type = "button";
    pCopyBtn.className = "proxy-copy-icon";
    pCopyBtn.setAttribute("aria-label", "复制代理地址");
    pCopyBtn.title = "一键复制完整代理连接串";
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", "9"); rect.setAttribute("y", "9"); rect.setAttribute("width", "13"); rect.setAttribute("height", "13"); rect.setAttribute("rx", "2");
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1");
    svg.append(rect, path);
    pCopyBtn.append(svg);
    pCopyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      copyRowProxy(account, pCopyBtn);
    });
    pTop.append(pCopyBtn);
  }

  pBox.append(pTop);
  if (proxySubText) pBox.append(node("span", proxySubText, "proxy-ip"));
  network.append(pBox);

  // 5. 反重力额度列（去框无边框进度条）
  const quotaCol = usagePanel.renderCombinedCell(account, state.usage);
  quotaCol.dataset.colKey = "quota";

  // 6. 操作列（单排极简：打开/关闭 + 切号 + ··· 菜单）
  const actions = node("td");
  const stack = node("div", "", "action-stack");

  const opening = state.opening.has(account.id);
  const closing = state.closing.has(account.id);
  const verifying = state.verifying.has(account.id);
  const engineReady = isEngineReady(account.browserEngine);

  if (running) {
    const closeBtn = button(closing ? "关闭中" : "关闭", "act-btn act-close", (e) => {
      e.stopPropagation();
      closeAccount(account);
    });
    closeBtn.disabled = closing || verifying;
    closeBtn.title = "关闭该账号独立浏览器窗口（保留登录态）";
    stack.append(closeBtn);
  } else {
    const openBtn = button(opening ? "启动中" : "打开", "act-btn act-open", (e) => {
      e.stopPropagation();
      openAccount(account);
    });
    openBtn.disabled = opening || closing || verifying || !engineReady;
    openBtn.title = `打开 ${account.email} 的 ${engineLabel(account.browserEngine)}`;
    stack.append(openBtn);
  }

  const agBtn = button("切号", "act-btn act-ag" + (isAgActive ? " is-active" : ""), (e) => {
    e.stopPropagation();
    openAntigravitySwitchDialog(account);
  });
  agBtn.dataset.agOnly = "1";
  agBtn.disabled = opening || closing || verifying;
  agBtn.title = isAgActive
    ? `当前 Antigravity 已激活 ${account.email}（点击切换或热切）`
    : `切号 Antigravity 至 ${account.email}`;
  stack.append(agBtn);

  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.className = "act-btn act-more";
  moreBtn.setAttribute("aria-label", "更多操作 " + account.email);
  moreBtn.title = "更多操作（验证、小浮窗、测 RT、读资料、详情、删除）";
  moreBtn.append(makeDotsSvg());
  moreBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const r = moreBtn.getBoundingClientRect();
    openRowContextMenu(r.right - 220, r.bottom + 6, account);
  });
  stack.append(moreBtn);

  actions.append(stack);
  row.append(checkTd, identity, service, network, quotaCol, actions);
}

function renderPaginationBar(totalItems, totalPages, pageStart, pageEnd, modeLabel = "账号") {
  const bar = byId("pagination-bar");
  if (!bar) return;
  const shouldShow = totalItems > 0 && (totalItems > 50 || state.pageSize === 0 || totalPages > 1);
  bar.hidden = !shouldShow;
  if (!shouldShow) return;

  const info = byId("pg-info");
  if (info) {
    info.textContent = state.pageSize === 0
      ? `显示全部 ${totalItems} 个${modeLabel}`
      : `显示 ${pageStart + 1}–${pageEnd} / 共 ${totalItems} 个${modeLabel}`;
  }
  const sizeSel = byId("pg-size");
  if (sizeSel) sizeSel.value = String(state.pageSize);
  const jump = byId("pg-jump");
  if (jump) {
    jump.value = String(state.page);
    jump.max = String(totalPages);
    jump.disabled = totalPages <= 1;
  }
  const totalEl = byId("pg-total");
  if (totalEl) totalEl.textContent = String(totalPages);
  const atFirst = state.page <= 1;
  const atLast = state.page >= totalPages;
  if (byId("pg-first")) byId("pg-first").disabled = atFirst;
  if (byId("pg-prev")) byId("pg-prev").disabled = atFirst;
  if (byId("pg-next")) byId("pg-next").disabled = atLast;
  if (byId("pg-last")) byId("pg-last").disabled = atLast;
}

function render() {
  if (!state.ready) return;
  renderNavigation();
  renderRegions();
  byId("proxy-pool-count").textContent = String(state.proxyPool.length);
  if (state.fivesim) {
    const badge = byId("fivesim-badge");
    if (badge) {
      badge.textContent = state.fivesim.hasApiKey
        ? (fivesimState.balance != null ? `$${fivesimState.balance.toFixed(2)}` : "已配")
        : (state.fivesim.operator === "virtual66" ? "V66" : "未配");
    }
  }
  const heading = {
    all: "全部账号",
    verified: "已验证账号",
    rt_ready: "RT 已授权",
    running: "已打开",
    unverified_sms: "未验证接码",
    unverified_face: "未验证人脸",
    unverified_qr: "仅扫码验证",
    review: "待核对",
    banned: "已封号账号",
    family_workbench: "家庭组拼车工作台",
    payment_has: "已有付款资料",
    payment_none: "无付款资料",
    family_manager: "家庭组母号",
    family_member: "家庭组子号",
    tier_ultra: "Google AI Ultra",
    tier_pro: "Google AI Pro",
    tier_free: "普通账号",
    custom_group: state.customGroup === "__ungrouped__" ? "未分组账号" : state.customGroup,
    tag: state.tag,
  };
  byId("view-title").textContent = heading[state.view] || "全部账号";
  const isFamilyWorkbench = state.view === "family_workbench";
  const accPane = byId("accounts-workspace-pane");
  const fwPane = byId("family-workbench-view");
  if (accPane) accPane.hidden = isFamilyWorkbench;
  if (fwPane) fwPane.hidden = !isFamilyWorkbench;
  const dockEl = byId("batch-select-bar");
  if (isFamilyWorkbench) {
    if (dockEl) dockEl.hidden = true;
    byId("view-count").textContent = "按支付资料匹配 · 与反重力地区独立";
    if (typeof renderFamilyWorkbench === "function") renderFamilyWorkbench();
    return;
  }
  const famToggle = byId("family-view-toggle");
  if (famToggle) famToggle.classList.toggle("is-active", state.familyView);
  const filtered = filteredAccounts();
  state.lastFiltered = filtered;
  byId("view-count").textContent = filtered.length + " 个"
    + (state.familyView ? " · 家庭组视图" : "");
  byId("chrome-notice").hidden = state.chromeAvailable;

  const list = byId("account-list");
  const rows = document.createDocumentFragment();
  let pageSlice = [];

  if (state.familyView && filtered.length > 0) {
    const groupsMap = new Map();
    const ungrouped = [];
    for (const acc of filtered) {
      if (acc.familyGroupId) {
        if (!groupsMap.has(acc.familyGroupId)) {
          groupsMap.set(acc.familyGroupId, {
            id: acc.familyGroupId,
            name: acc.familyGroupName || acc.familyGroupId,
            members: [],
          });
        }
        const grp = groupsMap.get(acc.familyGroupId);
        if (acc.familyGroupName && grp.name === grp.id) grp.name = acc.familyGroupName;
        grp.members.push(acc);
      } else {
        ungrouped.push(acc);
      }
    }

    const totalInGroupMap = new Map();
    for (const a of state.accounts) {
      if (a.familyGroupId) totalInGroupMap.set(a.familyGroupId, (totalInGroupMap.get(a.familyGroupId) || 0) + 1);
    }

    const sortedGroups = [...groupsMap.values()].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    for (const grp of sortedGroups) {
      grp.members.sort((a, b) => {
        const sa = Number(a.familySlot) || (a.familyRole === "manager" ? 1 : 9);
        const sb = Number(b.familySlot) || (b.familyRole === "manager" ? 1 : 9);
        if (sa !== sb) return sa - sb;
        if (a.familyRole === "manager" && b.familyRole !== "manager") return -1;
        if (b.familyRole === "manager" && a.familyRole !== "manager") return 1;
        return a.email.localeCompare(b.email);
      });
      const collapsed = state.collapsedFamilyGroups.has(grp.id);
      const totalInGroup = totalInGroupMap.get(grp.id) || 0;
      const remSlots = Math.max(0, 6 - totalInGroup);

      const headerTr = node("tr", "", "family-group-row");
      const td = node("td");
      td.colSpan = 6;
      const head = node("div", "", "family-group-head");
      const titleBox = node("div", "", "family-group-title");
      const toggleBtn = button(collapsed ? "▸" : "▾", "mini-btn", () => {
        if (collapsed) state.collapsedFamilyGroups.delete(grp.id);
        else state.collapsedFamilyGroups.add(grp.id);
        render();
      });
      titleBox.append(
        toggleBtn,
        node("span", `👨‍👩‍👧 ${grp.name}`),
        pill(`${totalInGroup} / 6 席位`, totalInGroup >= 6 ? "warning" : "positive"),
        pill(remSlots > 0 ? `剩 ${remSlots} 空位` : "已满员", remSlots > 0 ? "neutral" : "warning"),
      );

      const actionsBox = node("div", "", "family-group-actions");
      const probeSource = grp.members.find((m) => m.familyRole === "manager") || grp.members[0];
      if (probeSource) {
        const probingGrp = state.probingFamily.has(probeSource.id);
        const pBtn = button(probingGrp ? "探测中…" : "探测组员", "mini-btn", () => probeFamilyGroupForAccount(probeSource));
        pBtn.disabled = probingGrp;
        actionsBox.append(pBtn);
      }
      const renameBtn = button("改组名", "mini-btn", async () => {
        const nextName = await appPrompt("输入新的家庭组名称：", grp.name, { title: "重命名家庭组" });
        if (!nextName || !nextName.trim() || nextName.trim() === grp.name) return;
        try {
          await invoke("family_rename_group", { familyGroupId: grp.id, familyGroupName: nextName.trim() });
          await loadWorkspace();
          message(`已将家庭组重命名为「${nextName.trim()}」。`);
        } catch (err) {
          message("重命名失败：" + String(err.message || err), true);
        }
      });
      actionsBox.append(renameBtn);
      if (state.selected.size > 0) {
        const pullBtn = button(`+ 拉入已勾选(${state.selected.size})`, "mini-btn", () => openFamilyAssignDialog([...state.selected], grp.id));
        actionsBox.append(pullBtn);
      }
      head.append(titleBox, actionsBox);
      td.append(head);
      headerTr.append(td);
      rows.append(headerTr);

      if (!collapsed) {
        for (const account of grp.members) {
          pageSlice.push(account);
          const row = node("tr");
          row.dataset.accountId = account.id;
          appendAccount(row, account);
          rows.append(row);
        }
      }
    }

    if (ungrouped.length > 0) {
      const collapsed = state.collapsedFamilyGroups.has("__ungrouped__");
      const headerTr = node("tr", "", "family-group-row is-ungrouped");
      const td = node("td");
      td.colSpan = 6;
      const head = node("div", "", "family-group-head");
      const titleBox = node("div", "", "family-group-title");
      const toggleBtn = button(collapsed ? "▸" : "▾", "mini-btn", () => {
        if (collapsed) state.collapsedFamilyGroups.delete("__ungrouped__");
        else state.collapsedFamilyGroups.add("__ungrouped__");
        render();
      });
      titleBox.append(toggleBtn, node("span", `未分组账号（${ungrouped.length}）`));
      const actionsBox = node("div", "", "family-group-actions");
      if (state.selected.size > 0) {
        actionsBox.append(button(`手动建组 / 分配(${state.selected.size})`, "mini-btn", () => openFamilyAssignDialog([...state.selected])));
      }
      head.append(titleBox, actionsBox);
      td.append(head);
      headerTr.append(td);
      rows.append(headerTr);
      if (!collapsed) {
        const ps = state.pageSize > 0 ? state.pageSize : Math.max(1, ungrouped.length);
        const totalPages = Math.max(1, Math.ceil(ungrouped.length / ps));
        if (state.page > totalPages) state.page = totalPages;
        if (state.page < 1) state.page = 1;
        const start = (state.page - 1) * ps;
        const end = Math.min(ungrouped.length, start + ps);
        const ugSlice = state.pageSize > 0 ? ungrouped.slice(start, end) : ungrouped;
        for (const account of ugSlice) {
          pageSlice.push(account);
          const row = node("tr");
          row.dataset.accountId = account.id;
          appendAccount(row, account);
          rows.append(row);
        }
        renderPaginationBar(ungrouped.length, totalPages, start, end, "未分组账号");
      } else {
        renderPaginationBar(0, 1, 0, 0, "未分组账号");
      }
    } else {
      renderPaginationBar(0, 1, 0, 0, "账号");
    }
  } else {
    const total = filtered.length;
    const ps = state.pageSize > 0 ? state.pageSize : Math.max(1, total);
    const totalPages = Math.max(1, Math.ceil(total / ps));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    const start = (state.page - 1) * ps;
    const end = Math.min(total, start + ps);
    pageSlice = state.pageSize > 0 ? filtered.slice(start, end) : filtered;
    for (const account of pageSlice) {
      const row = node("tr");
      row.dataset.accountId = account.id;
      appendAccount(row, account);
      rows.append(row);
    }
    renderPaginationBar(total, totalPages, start, end, "账号");
  }
  state.lastPageSlice = pageSlice;
  list.replaceChildren(rows);
  updateBatchSelectBar(filtered, pageSlice);
  if (state.inspectedAccountId) renderInspector();

  const empty = filtered.length === 0;
  byId("empty").hidden = !empty;
  byId("table-scroll").hidden = empty;
  if (empty) {
    const newWorkspace = state.accounts.length === 0;
    byId("empty-title").textContent = newWorkspace ? "暂无账号" : "没有符合条件的账号";
    byId("empty-detail").textContent = newWorkspace
      ? "支持批量粘贴 cards-*.txt（邮箱----密码----2FA）或导入 CSV，也可手动添加。"
      : "试试其他关键词或筛选条件。";
    byId("empty-action").textContent = newWorkspace ? "批量导入账号" : "清除筛选";
  }
}

let _loadWorkspaceInFlight = null;
let _loadWorkspaceQueued = null;
function loadWorkspace() {
  if (!_loadWorkspaceInFlight) {
    _loadWorkspaceInFlight = loadWorkspaceCore().finally(() => {
      _loadWorkspaceInFlight = null;
    });
    return _loadWorkspaceInFlight;
  }
  if (!_loadWorkspaceQueued) {
    _loadWorkspaceQueued = _loadWorkspaceInFlight
      .catch(() => {})
      .then(() => {
        _loadWorkspaceQueued = null;
        return loadWorkspace();
      });
  }
  return _loadWorkspaceQueued;
}

async function loadWorkspaceCore() {
  const data = await invoke("workspace_data", { day: window.usagePanel.dayRange() });
  state.accounts = data.accounts;
  state.customGroups = Array.isArray(data.customGroups) ? data.customGroups : [];
  state.usage = data.usage;
  state.chromeAvailable = data.chromeAvailable;
  state.dataDirectory = data.dataDirectory;
  state.settings = data.settings || {};
  if (state.settings.classificationMode === "sidebar" || state.settings.classificationMode === "filter") {
    state.classificationMode = state.settings.classificationMode;
  }
  if (state.settings.theme && THEME_BY_ID.has(state.settings.theme)) {
    state.theme = state.settings.theme;
    state.customAccent = state.settings.customAccent || "";
    applyTheme(state.theme, state.customAccent);
    try {
      localStorage.setItem("caw.theme", state.theme);
      localStorage.setItem("caw.customAccent", state.customAccent);
    } catch { /* ignore */ }
  }
  state.proxyPool = data.proxyPool || [];
  state.proxyPoolMap.clear();
  for (const p of state.proxyPool) state.proxyPoolMap.set(p.id, p);
  state.proxyUsedHosts = data.proxyUsedHosts || {};
  state.fivesim = data.fivesim || null;
  state.oauthClient = data.oauthClient || null;
  state.oauthLocalAvailability = data.oauthLocalAvailability || null;
  state.appVersion = data.appVersion || "0.14.0";
  const verPill = byId("app-ver-pill");
  if (verPill) verPill.textContent = "v" + state.appVersion;
  state.dpapiAvailable = Boolean(data.dpapiAvailable);
  state.defaultChrome = data.defaultChrome || null;
  state.installedBrowsers = data.installedBrowsers || null;
  state.showCreditsBadges = state.settings.showCreditsBadges !== false;
  if (byId("toggle-credits-badges")) byId("toggle-credits-badges").checked = state.showCreditsBadges;
  if (["grid_2x2", "bars_4", "rings", "blocks"].includes(state.settings.quotaStyle)) {
    state.quotaStyle = state.settings.quotaStyle;
    try { localStorage.setItem("caw.quotaStyle", state.quotaStyle); } catch { /* ignore */ }
  }
  syncQuotaStyleUi();
  if (byId("dcb-target-browser")) {
    byId("dcb-target-browser").value = state.settings.defaultBrowserTarget || state.defaultChrome?.browserKind || "chrome";
  }
  state.antigravityEnv = data.antigravityEnv || null;
  state.extensions = data.extensions || null;
  state.minimalMode = Boolean(state.settings.minimalMode);
  document.body.classList.toggle("mode-minimal", state.minimalMode);
  if (state.settings.uiLanguage === "en-US" || state.settings.uiLanguage === "zh-CN") {
    state.uiLanguage = state.settings.uiLanguage;
    if (window.cdeckI18n && window.cdeckI18n.getLanguage() !== state.uiLanguage) {
      window.cdeckI18n.setLanguage(state.uiLanguage);
    }
  }
  const langToggleBtn = byId("quick-lang-toggle");
  if (langToggleBtn) langToggleBtn.textContent = state.uiLanguage === "en-US" ? "中文" : "EN";
  renderDefaultChromeBanner();
  state.shardxRuntime = data.shardxRuntime || null;
  state.fpTimezoneOptions = data.fpTimezoneOptions || [];
  state.fpLangOptions = data.fpLangOptions || [];

  const validIds = new Set(state.accounts.map((a) => a.id));
  for (const id of [...state.selected]) {
    if (!validIds.has(id)) state.selected.delete(id);
  }
  if (typeof state.settings.autoFloating === "boolean") {
    state.autoFloating = state.settings.autoFloating;
    byId("auto-floating-toggle").checked = state.autoFloating;
  }
  if (typeof state.settings.autoFill === "boolean") {
    state.autoFill = state.settings.autoFill;
    byId("auto-fill-toggle").checked = state.autoFill;
  }

  const [, secData] = await Promise.all([
    rtPanel.refresh().catch(() => {}),
    invoke("secrets_status").catch(() => ({ items: [] })),
  ]);
  state.secretsMap.clear();
  for (const item of secData.items || []) state.secretsMap.set(item.accountId, item);
  state.ready = true;
  if (state.view === "tag" && !state.accounts.some((item) => item.tags.includes(state.tag))) {
    state.view = "all";
    state.tag = "";
  }
  if (state.view === "custom_group" && state.customGroup !== "__ungrouped__" && !state.customGroups.includes(state.customGroup)) {
    state.view = "all";
    state.customGroup = "";
  }
  render();
  if (proxyPoolDialog.open) renderProxyPoolList();
}

async function refreshRunning() {
  if (state.checkingRuntime) return;
  state.checkingRuntime = true;
  try {
    const active = new Set(await invoke("running_profiles"));
    const changed = !state.runtimeAvailable || active.size !== state.running.size ||
      [...active].some((id) => !state.running.has(id));
    state.running = active;
    state.runtimeAvailable = true;
    if (changed) render();
  } catch {
    if (state.runtimeAvailable) {
      state.runtimeAvailable = false;
      render();
    }
  } finally {
    state.checkingRuntime = false;
  }
}

async function openAccount(account) {
  state.opening.add(account.id);
  render();
  try {
    await invoke("open_account", { id: account.id, openFloating: state.autoFloating });
    await loadWorkspace();
    setTimeout(() => refreshRunning(), 600);
    message("已打开 " + account.email + " 的独立 Chrome" + (state.autoFloating ? "（已弹出小浮窗）" : "") + "。");
  } catch (error) {
    message(String(error.message || error), true);
  } finally {
    state.opening.delete(account.id);
    render();
  }
}

async function closeAccount(account) {
  state.closing.add(account.id);
  render();
  try {
    await invoke("close_account", { id: account.id });
    await refreshRunning();
    message("已关闭 " + account.email + " 的 Chrome 窗口。");
  } catch (error) {
    message(String(error.message || error), true);
  } finally {
    state.closing.delete(account.id);
    render();
  }
}

async function testAccountRt(account) {
  if (state.checkingRt.has(account.id)) return;
  state.checkingRt.add(account.id);
  render();
  message(`正在测 RT、同步额度并发 1 条极简消息实测 ${account.email} 是否封号…`);
  try {
    const res = await invoke("rt_check", { accountId: account.id, livePing: true });
    await loadWorkspace();
    if (res.checkStatus === "available") {
      const qNote = res.written?.length ? `，同步 ${res.written.length} 组额度` : "";
      const pNote = res.pingStatus === "ok"
        ? `，实测对话通过（${res.pingModel || "flash"} ${res.pingLatencyMs || 0}ms）`
        : (res.pingStatus === "rate_limited" ? "，实测 429 限流（未封号）" : "");
      message(`✓ ${account.email}：可用（${res.tierLabel || "普通账号"}）${pNote}${qNote}。`);
    } else {
      message(`${account.email}（${res.tierLabel || "普通账号"}）：${res.summaryError || "未通过反重力验证"}。`, true);
    }
  } catch (error) {
    await loadWorkspace().catch(() => {});
    message(`${account.email} 测 RT 失败：` + String(error.message || error), true);
  } finally {
    state.checkingRt.delete(account.id);
    render();
  }
}

async function verifyAntigravity(account) {
  state.verifying.add(account.id);
  render();
  message(`正在为 ${account.email} 打开 Cloud Console 并自动开启 google-qr-sms-helper 插件…`);
  try {
    const res = await invoke("verify_antigravity", {
      id: account.id,
      openFloating: state.autoFloating,
      autoFill: state.autoFill,
    });
    await loadWorkspace();
    setTimeout(() => refreshRunning(), 600);
    const modeNote = res.reusedWindow
      ? "（已在当前窗口新标签页打开）"
      : (res.restartedWindow ? "（已热重启窗口加载插件，登录态已保留）" : "");
    message(`已打开 ${account.email} 的反重力验证页（https://console.cloud.google.com/），并自动开启 google-qr-sms-helper 插件${modeNote}。`);
  } catch (error) {
    message("验证反重力启动失败：" + String(error.message || error), true);
  } finally {
    state.verifying.delete(account.id);
    render();
  }
}

// ---------------------------------------------------------------- 详情 / 编辑弹窗（含 2FA 实时倒计时与独立代理）

function stopTotpTimer() {
  if (totpTimer) {
    clearInterval(totpTimer);
    totpTimer = null;
  }
}

function formatCode(code) {
  if (!code) return "--- ---";
  if (code.length === 6) return code.slice(0, 3) + " " + code.slice(3);
  if (code.length === 8) return code.slice(0, 4) + " " + code.slice(4);
  return code;
}

async function updateLiveTotp() {
  if (totpRefreshLock) return;
  const raw = byId("secret-totp").value.trim();
  const card = byId("totp-live-card");
  if (!raw) {
    card.hidden = true;
    return;
  }
  totpRefreshLock = true;
  try {
    const res = await invoke("totp_code", { secret: raw });
    if (!res.code) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    byId("totp-live-code").textContent = formatCode(res.code);
    byId("totp-live-code").dataset.rawCode = res.code;
    byId("totp-live-rem").textContent = `${res.remaining}s`;
    const pct = Math.max(0, Math.min(100, Math.round((res.remaining / res.period) * 100)));
    const fill = byId("totp-bar-fill");
    fill.style.width = pct + "%";
    fill.classList.toggle("warn", res.remaining <= 5);
  } catch {
    card.hidden = true;
  } finally {
    totpRefreshLock = false;
  }
}

function startTotpTimer() {
  stopTotpTimer();
  updateLiveTotp();
  totpTimer = setInterval(() => {
    if (!accountDialog.open) {
      stopTotpTimer();
      return;
    }
    updateLiveTotp();
  }, 1000);
}

function syncLaunchUrlUi() {
  const preset = byId("launch-url-preset").value;
  const customWrap = byId("launch-url-custom-wrap");
  if (preset === "__custom__") {
    customWrap.hidden = false;
  } else {
    customWrap.hidden = true;
    form.elements.launchUrl.value = preset;
  }
}

function populateProxyPoolSelect(selectEl, selectedId = "", emptyLabel = "不使用代理池（下方手动填写独立代理）") {
  selectEl.replaceChildren();
  const noneOpt = node("option", emptyLabel);
  noneOpt.value = "";
  selectEl.append(noneOpt);
  for (const item of state.proxyPool) {
    const meta = [item.maskedUrl, item.exitRegion, item.latencyMs != null && item.lastOk ? `${item.latencyMs}ms` : ""]
      .filter(Boolean).join(" · ");
    const opt = node("option", meta ? `${item.name}（${meta}）` : item.name);
    opt.value = item.id;
    selectEl.append(opt);
  }
  selectEl.value = state.proxyPool.some((p) => p.id === selectedId) ? selectedId : "";
}

function syncProxyUi() {
  const mode = byId("network-mode-select").value;
  const isProxy = mode === "proxy";
  byId("proxy-config-box").hidden = !isProxy;
  const poolChosen = Boolean(byId("account-proxy-pool-select").value);
  byId("manual-proxy-wrap").hidden = poolChosen;
  const tools = byId("proxy-config-box").querySelector(".proxy-tools");
  if (tools) tools.hidden = poolChosen;
}

function populateFingerprintSelects(values = {}) {
  const tplSel = byId("fp-template-select");
  tplSel.replaceChildren();
  const autoOpt = node("option", "自动按账号固定分配（从 120 套真实 Windows 显卡模板挑选）");
  autoOpt.value = "";
  tplSel.append(autoOpt);
  for (const t of state.shardxRuntime?.windowsTemplates || []) {
    const opt = node("option", `${t.vendor} · ${t.gpuLabel}（默认 ${t.cpu}核 / ${t.memory}GB）`);
    opt.value = t.id;
    tplSel.append(opt);
  }
  tplSel.value = values.fpTemplate || "";

  const tzSel = byId("fp-timezone-select");
  tzSel.replaceChildren();
  for (const item of state.fpTimezoneOptions || []) {
    const opt = node("option", item.label);
    opt.value = item.value;
    tzSel.append(opt);
  }
  tzSel.value = values.fpTimezone || "";

  const langSel = byId("fp-lang-select");
  langSel.replaceChildren();
  for (const item of state.fpLangOptions || []) {
    const opt = node("option", item.label);
    opt.value = item.value;
    langSel.append(opt);
  }
  langSel.value = values.fpLang || "";

  byId("fp-cpu-select").value = String(values.fpCpu || 0);
  byId("fp-memory-select").value = String(values.fpMemory || 0);
  byId("fp-seed-input").value = values.fpSeed ? String(values.fpSeed) : "";
}

async function refreshFingerprintPreview() {
  const box = byId("fp-config-box");
  if (box.hidden) return;
  const out = byId("fp-preview-summary");
  try {
    const summary = await invoke("fingerprint_preview", {
      id: state.editing?.id || "",
      email: form.elements.email.value.trim(),
      region: form.elements.region.value.trim(),
      exitRegion: form.elements.exitRegion.value.trim(),
      fpTemplate: byId("fp-template-select").value,
      fpSeed: Number(byId("fp-seed-input").value) || 0,
      fpCpu: Number(byId("fp-cpu-select").value) || 0,
      fpMemory: Number(byId("fp-memory-select").value) || 0,
      fpTimezone: byId("fp-timezone-select").value,
      fpLang: byId("fp-lang-select").value,
    });
    out.textContent = `显卡: ${summary.gpuLabel} · CPU ${summary.cpu}核 / 内存 ${summary.memory}GB · 时区 ${summary.timezone} · 语言 ${summary.lang} · 噪声种子 #${summary.seed}`;
  } catch (err) {
    out.textContent = "预览失败：" + String(err.message || err);
  }
}

function syncFingerprintUi() {
  const isShardx = byId("account-browser-engine").value === "shardx";
  byId("fp-config-box").hidden = !isShardx;
  if (!isShardx) return;
  const note = byId("fp-safety-note");
  if (state.shardxRuntime?.available) {
    note.textContent = `✓ ShardX C++ 内核 158 已就绪（${state.shardxRuntime.templatesCount} 套真机模板）· 使用独立目录 profiles/<id>--shardx，绝不覆盖正版 Chrome 158 登录态。`;
  } else {
    note.textContent = "⚠ 尚未检测到 ShardX 内核，请确认 runtime/shardx-chromium/ShardX-Windows/chrome.exe 已就绪或在全局设置指定路径。";
  }
  refreshFingerprintPreview();
}

function syncColorSwatch() {
  const val = byId("profile-color-preset").value;
  form.elements.profileColor.value = val;
  byId("profile-color-swatch").style.backgroundColor = val || pickColor(state.editing || { email: form.elements.email.value });
}

function toggleSecretInput(inputId, btnId) {
  const el = byId(inputId);
  const btn = byId(btnId);
  const show = el.type === "password";
  el.type = show ? "text" : "password";
  btn.textContent = show ? "隐藏" : "显示";
}

async function editAccount(account) {
  state.editing = account;
  form.reset();
  stopTotpTimer();

  const addModeBar = byId("account-add-mode-bar");
  if (addModeBar) addModeBar.hidden = Boolean(account);
  const dcDetailBtn = byId("set-default-chrome-from-detail");
  if (dcDetailBtn && account) {
    const isDc = Boolean(state.defaultChrome?.active && state.defaultChrome.activeAccountId === account.id);
    dcDetailBtn.textContent = isDc ? "↩ 恢复原默认 Chrome 数据" : "★ 设为默认 Chrome 数据";
  }

  const values = account || {};
  form.elements.email.value = values.email || "";
  form.elements.email.readOnly = Boolean(account);
  const unlockEmailBtn = byId("unlock-form-email");
  if (unlockEmailBtn) {
    unlockEmailBtn.hidden = !account;
    unlockEmailBtn.textContent = "修改邮箱";
  }
  const emailHintEl = byId("form-email-hint");
  if (emailHintEl) emailHintEl.hidden = true;
  const rtInputEl = byId("secret-rt-input");
  if (rtInputEl) {
    rtInputEl.value = "";
    rtInputEl.type = "password";
  }
  const rtVisBtn = byId("toggle-form-rt-vis");
  if (rtVisBtn) rtVisBtn.textContent = "显示";
  const rtStEl = byId("form-rt-verify-status");
  if (rtStEl) {
    rtStEl.hidden = true;
    rtStEl.textContent = "";
    rtStEl.className = "cell-secondary";
  }
  form.elements.name.value = values.name || "";
  form.elements.tags.value = (values.tags || []).join("、");
  if (byId("detail-account-group")) {
    byId("detail-account-group").value = values.accountGroup || (account ? "" : (state.view === "custom_group" && state.customGroup !== "__ungrouped__" ? state.customGroup : ""));
  }
  form.elements.notes.value = values.notes || "";
  form.elements.authorization.value = values.authorization || "unknown";
  form.elements.recoveryEmail.value = values.recoveryEmail || "";
  form.elements.twoFactor.value = values.twoFactor || "unknown";
  form.elements.subscription.value = values.subscription || "";
  form.elements.subscriptionExpires.value = values.subscriptionExpires || "";
  form.elements.checkedOn.value = values.checkedOn || "";
  form.elements.region.value = values.region || "";
  form.elements.networkMode.value = values.networkMode === "unknown" ? "system" : (values.networkMode || "system");
  form.elements.exitRegion.value = values.exitRegion || "";
  form.elements.antigravityState.value = values.antigravityState || "unknown";
  form.elements.antigravityCheckedOn.value = values.antigravityCheckedOn || "";
  if (byId("detail-family-name")) {
    byId("detail-family-name").value = values.familyGroupName || "";
    byId("detail-family-id").value = values.familyGroupId || "";
    byId("detail-family-role").value = values.familyRole || "";
    byId("detail-family-slot").value = String(values.familySlot || 0);
  }

  // 启动页预设
  const launch = values.launchUrl || "";
  if (LAUNCH_PRESETS.has(launch)) {
    byId("launch-url-preset").value = launch;
    form.elements.launchUrl.value = launch;
  } else {
    byId("launch-url-preset").value = "__custom__";
    form.elements.launchUrl.value = launch;
  }
  syncLaunchUrlUi();

  // 颜色预设
  byId("profile-color-preset").value = values.profileColor || "";
  syncColorSwatch();

  // 浏览器内核与 C++ 指纹设置
  byId("account-browser-engine").value = account
    ? (values.browserEngine || "chrome")
    : (state.settings?.defaultNewAccountEngine || "chrome");
  populateFingerprintSelects(values);
  syncFingerprintUi();

  // 重置安全凭据与代理控件
  byId("secret-password").value = "";
  byId("secret-password").type = "password";
  byId("toggle-password-vis").textContent = "显示";
  byId("secret-totp").value = "";
  byId("secret-totp").type = "password";
  byId("toggle-totp-vis").textContent = "显示";
  byId("secret-recovery-codes").value = "";
  byId("secret-proxy-url").value = "";
  byId("secret-proxy-url").type = "password";
  byId("toggle-proxy-vis").textContent = "显示";
  byId("totp-live-card").hidden = true;
  byId("local-proxy-presets").hidden = true;
  byId("proxy-test-result").textContent = "";

  // 年龄验证状态展示（已从主列表移入详情弹窗，避免干扰反重力日常使用）
  const ageRow = byId("detail-age-row");
  const ageBadge = byId("detail-age-badge");
  const ageNote = byId("detail-age-note");
  const ageOpenBtn = byId("detail-age-open-btn");
  if (ageRow && ageBadge && ageNote) {
    ageRow.hidden = !account;
    const isBday = values.ageStatus === "needs_birthday" || (values.tags || []).includes("缺生日");
    ageRow.classList.toggle("is-warn", values.ageStatus === "needs_verification" || isBday);
    if (isBday) {
      ageBadge.textContent = "🎂 缺生日";
      ageBadge.className = "chip chip-blocker-bday";
      ageNote.textContent = "Google 提示需先补填/确认出生日期（未填容易在后续验证触发人脸/证件校验）";
      if (ageOpenBtn) ageOpenBtn.textContent = "去补填生日";
    } else if (values.ageStatus === "needs_verification") {
      ageBadge.textContent = "🔞 需年龄验证";
      ageBadge.className = "chip chip-age-warn";
      ageNote.textContent = "不影响反重力正常使用；如需处理可点右侧打开验证页";
      if (ageOpenBtn) ageOpenBtn.textContent = "打开年龄验证页";
    } else if (values.ageStatus === "verified") {
      ageBadge.textContent = "✓ 已通过年龄验证";
      ageBadge.className = "chip chip-age-ok";
      ageNote.textContent = "Google 账号已完成年龄验证";
      if (ageOpenBtn) ageOpenBtn.textContent = "打开年龄验证页";
    } else {
      ageBadge.textContent = "未检测";
      ageBadge.className = "chip";
      ageNote.textContent = "不影响反重力使用，可在列表点「读资料」探测";
      if (ageOpenBtn) ageOpenBtn.textContent = "打开年龄验证页";
    }
  }

  // 付款资料状态展示（点击可直达 https://payments.google.com/gp/w/u/0/home/settings，自动过重验）
  const payRow = byId("detail-payment-row");
  const payBadge = byId("detail-payment-badge");
  const payNote = byId("detail-payment-note");
  const payInfoBox = byId("detail-payment-info-box");
  const payDetailsBtn = byId("detail-payment-details-btn");
  const payCloseBtn = byId("detail-payment-close-btn");
  if (payInfoBox) {
    payInfoBox.hidden = true;
    payInfoBox.replaceChildren();
  }
  if (payDetailsBtn) {
    payDetailsBtn.disabled = false;
    payDetailsBtn.textContent = "读付款详情";
  }
  if (payCloseBtn) {
    payCloseBtn.disabled = false;
    payCloseBtn.textContent = "自动关闭资料";
  }
  if (payRow && payBadge && payNote) {
    payRow.hidden = !account;
    const payStatus = values.paymentProfileStatus || "unknown";
    if (payStatus === "has_profile") {
      payBadge.textContent = "已有付款资料";
      payBadge.className = "chip chip-pay-has";
      payNote.textContent = "已建立 Google Payments 付款资料，可读取详情、自动关闭或直达设置页";
      if (payCloseBtn) payCloseBtn.hidden = false;
    } else if (payStatus === "no_profile") {
      payBadge.textContent = "无付款资料";
      payBadge.className = "chip chip-pay-none";
      payNote.textContent = "尚未建立付款资料，点右侧可前往 Google Payments 页面";
      if (payCloseBtn) payCloseBtn.hidden = true;
    } else {
      payBadge.textContent = "未检测";
      payBadge.className = "chip";
      payNote.textContent = "可点「读付款详情」自动探测详情，或点右侧打开付款资料页";
      if (payCloseBtn) payCloseBtn.hidden = false;
    }
  }
  byId("maintenance-status").textContent = "";
  byId("profile-maintenance").hidden = !account;
  populateProxyPoolSelect(byId("account-proxy-pool-select"), values.proxyId || "");
  syncProxyUi();

  byId("form-error").textContent = "";
  byId("dialog-title").textContent = account ? "账号详情与设置" : "新增账号";
  byId("dialog-subtitle").textContent = account ? account.email : "密码、2FA 密钥和代理账密将使用 Windows DPAPI 加密存储";
  accountDialog.showModal();
  (account ? form.elements.name : form.elements.email).focus();

  // 加载该账号的 DPAPI 加密凭据（仅在打开详情页时解密单条）
  if (account) {
    try {
      const sec = await invoke("secrets_get", { accountId: account.id });
      if (state.editing?.id !== account.id) return;
      byId("secret-password").value = sec.password || "";
      byId("secret-totp").value = sec.totpSecret || "";
      byId("secret-recovery-codes").value = sec.recoveryCodes || "";
      byId("secret-proxy-url").value = sec.proxyUrl || "";
      if (sec.totpSecret) startTotpTimer();
    } catch (error) {
      byId("form-error").textContent = "读取加密凭据失败：" + String(error.message || error);
    }
  }
}

async function saveAccount(event) {
  event.preventDefault();
  byId("form-error").textContent = "";
  const draft = Object.fromEntries(new FormData(form));
  draft.tags = draft.tags.split(/[,，、;；|]/).map((tag) => tag.trim()).filter(Boolean);
  if (byId("launch-url-preset").value !== "__custom__") {
    draft.launchUrl = byId("launch-url-preset").value;
  }

  const secrets = {
    password: byId("secret-password").value,
    totpSecret: byId("secret-totp").value.trim(),
    recoveryCodes: byId("secret-recovery-codes").value.trim(),
    proxyUrl: byId("secret-proxy-url").value.trim(),
  };

  draft.proxyId = draft.networkMode === "proxy" ? byId("account-proxy-pool-select").value : "";
  draft.browserEngine = byId("account-browser-engine").value || "chrome";
  draft.fpTemplate = byId("fp-template-select").value || "";
  draft.fpSeed = Number(byId("fp-seed-input").value) || 0;
  draft.fpCpu = Number(byId("fp-cpu-select").value) || 0;
  draft.fpMemory = Number(byId("fp-memory-select").value) || 0;
  draft.fpTimezone = byId("fp-timezone-select").value || "";
  draft.fpLang = byId("fp-lang-select").value || "";

  const famName = String(byId("detail-family-name")?.value || "").trim();
  const prevFamId = String(byId("detail-family-id")?.value || "").trim();
  if (!famName) {
    draft.familyGroupId = "";
    draft.familyGroupName = "";
    draft.familyRole = "";
    draft.familySlot = 0;
  } else {
    const existingByName = state.accounts.find((a) => a.familyGroupName && a.familyGroupName === famName && a.familyGroupId);
    draft.familyGroupId = existingByName
      ? existingByName.familyGroupId
      : (prevFamId && state.editing?.familyGroupName === famName ? prevFamId : `fg-${Date.now().toString(36)}`);
    draft.familyGroupName = famName;
    draft.familyRole = byId("detail-family-role")?.value || "member";
    draft.familySlot = Number(byId("detail-family-slot")?.value) || 0;
  }

  if (draft.networkMode === "proxy" && !draft.proxyId && !secrets.proxyUrl) {
    byId("form-error").textContent = "已选择「独立代理 IP」，请从代理池选择节点，或手动填写代理地址。";
    return;
  }

  const nextEmail = String(draft.email || "").trim().toLowerCase();
  const isEmailChanged = Boolean(state.editing && nextEmail !== String(state.editing.email || "").toLowerCase());
  if (isEmailChanged) {
    const okRename = await appConfirm(
      `确定将账号邮箱从 ${state.editing.email} 修改为 ${nextEmail} 吗？\n\n原独立浏览器 Profile、密码、2FA 与历史额度都将完整保留。`,
      { title: "确认修改账号邮箱", confirmText: "确认修改" },
    );
    if (!okRename) return;
  }

  const inlineRt = String(byId("secret-rt-input")?.value || "").trim();
  const saveButton = byId("save-account");
  saveButton.disabled = true;
  try {
    const res = await invoke("save_account", {
      draft,
      id: state.editing?.id ?? null,
      secrets,
      allowEmailChange: isEmailChanged,
      refreshToken: inlineRt,
      verifyRt: true,
    });
    if (res?.rtMismatch) {
      const m = res.rtMismatch;
      await loadWorkspace();
      const fix = await appConfirm(
        `账号基础资料已保存，但粘贴的 RT 核验实际属于 ${m.realEmail}（与 ${m.targetEmail} 不一致），已拦截绑定！\n\n是否立即将该账号邮箱更正为 ${m.realEmail} 并绑定此 RT？`,
        { title: "RT 归属邮箱不匹配", confirmText: `更正邮箱为 ${m.realEmail} 并绑定` },
      );
      if (fix) {
        await invoke("rename_account_email", { accountId: m.targetAccountId, newEmail: m.realEmail });
        await invoke("rt_save", {
          accountId: m.targetAccountId,
          email: m.realEmail,
          refreshToken: m.refreshToken,
          clientLabel: "antigravity",
          verifyIdentity: true,
        });
        await loadWorkspace();
        accountDialog.close();
        message(`✓ 已更正账号邮箱为 ${m.realEmail} 并成功绑定 RT。`);
      } else {
        byId("form-error").textContent = `RT 实际属于 ${m.realEmail}，未写入该账号（基础资料已保存）。`;
      }
      return;
    }
    await loadWorkspace();
    accountDialog.close();
    if (res?.rtEmailMismatch) {
      message(`已保存 ${res.email}，注意：该号原有 RT 实测属于 ${res.rtEmailMismatch}，建议点「RT」核验或重绑。`, { tone: "warn" });
    } else {
      message(`✓ 已保存 ${res.email || nextEmail}${res?.rtSaved ? "（RT 已核验入库）" : ""}。`);
    }
  } catch (error) {
    byId("form-error").textContent = String(error.message || error);
  } finally {
    saveButton.disabled = false;
  }
}

// ---------------------------------------------------------------- 删除、清理缓存、导入/导出

function openDeleteConfirm() {
  if (!state.editing) return;
  byId("delete-desc").textContent = `确定要从工作台删除 ${state.editing.email} 吗？其额度历史、Token 记录、RT 令牌与加密 2FA/密码将一并移除。`;
  byId("delete-remove-profile").checked = false;
  byId("delete-error").textContent = "";
  deleteDialog.showModal();
}

async function confirmDelete(event) {
  event.preventDefault();
  if (!state.editing) return;
  const target = state.editing;
  const removeProfile = byId("delete-remove-profile").checked;
  const btn = byId("delete-confirm");
  btn.disabled = true;
  byId("delete-error").textContent = "";
  try {
    const res = await invoke("delete_account", { id: target.id, removeProfile });
    deleteDialog.close();
    accountDialog.close();
    await loadWorkspace();
    await refreshRunning();
    refreshTrashCount().catch(() => {});
    const delMsg = `已删除账号 ${res.email}${res.profileRemoved ? "（本地 Chrome Profile 目录已一并清理）" : ""}。`;
    if (res.trashBatchId) {
      message(delMsg, {
        tone: "warn",
        actionLabel: "撤销恢复",
        onAction: () => restoreTrashBatch(res.trashBatchId),
      });
    } else {
      message(delMsg);
    }
  } catch (error) {
    byId("delete-error").textContent = String(error.message || error);
  } finally {
    btn.disabled = false;
  }
}

function decodeCsv(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("gb18030", { fatal: true }).decode(bytes);
  }
}

async function importFile(event) {
  const file = event.target.files[0];
  const usage = event.target.id === "usage-csv-file";
  event.target.value = "";
  if (!file || state.busy) return;
  state.busy = true;
  byId("import-button").disabled = true;
  byId("import-usage-button").disabled = true;
  message("正在导入 " + file.name + "…");
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("CSV 超过 10 MB。请拆成多个文件导入。");
    const contents = decodeCsv(await file.arrayBuffer());
    const result = await invoke(usage ? "import_usage" : "import_csv", {
      contents,
      verifyRt: !usage && byId("csv-verify-rt") ? byId("csv-verify-rt").checked : false,
    });
    if (!usage) {
      clearFilters();
      if (importDialog.open) importDialog.close();
    }
    await loadWorkspace();
    if (usage) {
      message("用量导入完成。写入 " + result.written + " 条，无变动 " + result.unchanged + " 条。");
    } else {
      const rtExtra = result.rtSaved > 0 ? `，RT 入库 ${result.rtSaved} 条` : "";
      const badExtra = (result.rtMismatched?.length || 0) + (result.rtInvalid?.length || 0);
      const warnExtra = badExtra > 0 ? `（拦截串号/失效 RT ${badExtra} 条）` : "";
      const savedRtIds = Array.isArray(result.rtSavedAccountIds) ? result.rtSavedAccountIds.filter(Boolean) : [];
      message(`导入完成。新增 ${result.created} 条，更新 ${result.updated} 条，无变动 ${result.unchanged} 条${rtExtra}${warnExtra}。`, {
        tone: badExtra > 0 ? "warn" : "ok",
        ...(savedRtIds.length > 0
          ? {
              actionLabel: "⚡ 后台自动登录",
              durationMs: 9000,
              onAction: () => openAutoLoginDialog(savedRtIds, `刚通过 CSV 导入 RT 的 ${savedRtIds.length} 个账号`),
            }
          : {}),
      });
    }
  } catch (error) {
    message("导入失败。请检查文件和字段格式。\n" + String(error.message || error), true);
  } finally {
    state.busy = false;
    byId("import-button").disabled = false;
    byId("import-usage-button").disabled = false;
  }
}

function downloadTextFile(text, filename, mime = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = node("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function downloadTemplate(usage = false) {
  const now = new Date();
  const observedAt = now.toISOString();
  const fiveReset = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  const weekReset = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const template = usage
    ? "账号,类型,记录时间,模型组,5小时剩余,5小时重置,周剩余,周重置,记录ID,总Token,输入Token,输出Token,缓存Token,推理Token\r\n" +
      ["name@example.com", "额度", observedAt, "Gemini", 75, fiveReset, 61, weekReset, "", "", "", "", "", ""].join(",") + "\r\n" +
      ["name@example.com", "用量", observedAt, "", "", "", "", "", "demo-run-001", 1200, 930, 270, 180, 60].join(",") + "\r\n"
    : "账号,名称,标签,备注,地区,网络方式,出口地区,启动页,反重力状态,反重力核对日期,授权状态,辅助邮箱,两步验证,订阅,订阅到期日,核对日期,RT\r\n" +
      "name@example.com,示例账号,主力、美国,可填写备注,美国,跟随系统,,,未核对,,未核对,,未核对,,,,\r\n";
  downloadTextFile("\ufeff" + template, usage ? "用量快照模板.csv" : "账号导入模板.csv");
}

function clearFilters() {
  state.page = 1;
  state.query = "";
  state.listFilter = null;
  state.region = "";
  state.statusFilter = "";
  state.paymentFilter = "";
  state.subscriptionFilter = "";
  state.familyRoleFilter = "";
  state.customGroupFilter = "";
  state.tagFilter = "";
  state.creditsFilter = "";
  if (byId("credits-filter")) byId("credits-filter").value = "";
  state.notesOnly = false;
  state.expiry = "";
  byId("search").value = "";
  byId("expiry-filter").value = "";
  if (byId("status-filter")) byId("status-filter").value = "";
  if (byId("payment-filter")) byId("payment-filter").value = "";
  if (byId("subscription-filter")) byId("subscription-filter").value = "";
  if (byId("family-role-filter")) byId("family-role-filter").value = "";
  if (byId("custom-group-filter")) byId("custom-group-filter").value = "";
  if (byId("tag-filter")) byId("tag-filter").value = "";
  if (byId("notes-only-filter")) byId("notes-only-filter").checked = false;
  setView("all");
}

// ---------------------------------------------------------------- 勾选批量删除弹窗 & 自定义账号分组弹窗

function openBatchDeleteDialog() {
  const targets = state.accounts.filter((a) => state.selected.has(a.id));
  if (targets.length === 0) {
    message("请先勾选要删除的账号。", true);
    return;
  }
  byId("bd-title").textContent = `🗑 批量删除 ${targets.length} 个选中账号`;
  byId("bd-subtitle").textContent = "默认仅删除工作台记录并保留本地浏览器 Profile 目录，可按需选择处理方式。";
  const listEl = byId("bd-list");
  listEl.replaceChildren();
  const preview = targets.slice(0, 10);
  for (const acc of preview) {
    const line = node("div", "", "cb-item");
    line.textContent = `${acc.email}${acc.accountGroup ? ` · 📁 ${acc.accountGroup}` : ""}${acc.subscription ? ` · ${acc.subscription}` : ""}`;
    listEl.append(line);
  }
  if (targets.length > preview.length) {
    listEl.append(node("div", `… 另有 ${targets.length - preview.length} 个账号`, "cb-item"));
  }
  const keepRadio = document.querySelector('input[name="bd-profile-action"][value="keep"]');
  if (keepRadio) keepRadio.checked = true;
  byId("bd-feedback").textContent = "";
  byId("bd-feedback").classList.remove("rt-error");
  byId("bd-confirm").textContent = `确认删除 ${targets.length} 个账号`;
  byId("bd-confirm").disabled = false;
  if (!batchDeleteDialog.open) batchDeleteDialog.showModal();
}

async function runBatchDelete() {
  const ids = [...state.selected];
  if (ids.length === 0) return;
  const actionEl = document.querySelector('input[name="bd-profile-action"]:checked');
  const profileAction = actionEl ? actionEl.value : "keep";
  const btn = byId("bd-confirm");
  const fb = byId("bd-feedback");
  btn.disabled = true;
  fb.textContent = "正在删除选中账号…";
  fb.classList.remove("rt-error");
  try {
    const res = await invoke("batch_delete_accounts", { accountIds: ids, profileAction });
    for (const item of res.deleted || []) state.selected.delete(item.id);
    await loadWorkspace();
    refreshTrashCount().catch(() => {});
    batchDeleteDialog.close();
    const parts = [`已删除 ${res.deletedCount} 个账号`];
    if (res.profileAction === "keep") parts.push("已保留本地浏览器 Profile 目录");
    else if (res.profileAction === "move_backup" && res.movedBackupDir) parts.push(`Profile 已安全移至 ${res.movedBackupDir}`);
    else if (res.profileAction === "delete") parts.push("已同步删除本地 Profile 目录");
    if (res.skippedRunning?.length > 0) {
      parts.push(`跳过 ${res.skippedRunning.length} 个窗口运行中的账号`);
    }
    const batchDelMsg = `✓ ${parts.join("；")}。`;
    if (res.trashBatchId && res.deletedCount > 0) {
      message(batchDelMsg, {
        tone: "warn",
        actionLabel: "撤销恢复",
        onAction: () => restoreTrashBatch(res.trashBatchId),
      });
    } else {
      message(batchDelMsg);
    }
  } catch (err) {
    fb.textContent = String(err.message || err);
    fb.classList.add("rt-error");
  } finally {
    btn.disabled = false;
  }
}

function openCustomGroupDialog({ mode = "create", oldName = "", accountIds = [] } = {}) {
  customGroupModalState = { mode, oldName, accountIds: [...accountIds] };
  const title = byId("cg-title");
  const sub = byId("cg-subtitle");
  const presetWrap = byId("cg-assign-presets");
  const sel = byId("cg-select-existing");
  const nameLabel = byId("cg-name-label");
  const input = byId("cg-name-input");
  const removeBtn = byId("cg-remove-from-group");
  const confirmBtn = byId("cg-confirm");
  const fb = byId("cg-feedback");

  fb.textContent = "";
  fb.classList.remove("rt-error");
  input.value = "";

  if (mode === "rename") {
    title.textContent = `重命名分组「${oldName}」`;
    sub.textContent = "该分组下所有账号的分组名称会同步更新。";
    presetWrap.hidden = true;
    removeBtn.hidden = true;
    nameLabel.childNodes[0].textContent = "新分组名称";
    input.value = oldName;
    confirmBtn.textContent = "保存新名称";
  } else if (mode === "assign") {
    title.textContent = `📁 将 ${accountIds.length} 个账号移入分组`;
    sub.textContent = "选一个已有分组，或在下方直接输入新分组名即可一步新建并移入。";
    presetWrap.hidden = state.customGroups.length === 0;
    removeBtn.hidden = false;
    sel.replaceChildren();
    const emptyOpt = node("option", "— 不选已有分组（在下方新建） —");
    emptyOpt.value = "";
    sel.append(emptyOpt);
    for (const g of state.customGroups) {
      const opt = node("option", `📁 ${g}`);
      opt.value = g;
      sel.append(opt);
    }
    if (state.view === "custom_group" && state.customGroup && state.customGroup !== "__ungrouped__") {
      sel.value = state.customGroup;
    }
    nameLabel.childNodes[0].textContent = state.customGroups.length > 0 ? "或直接新建分组名（优先使用此处输入）" : "新分组名称";
    confirmBtn.textContent = "确认移入";
  } else {
    title.textContent = "＋ 新建账号分组";
    sub.textContent = "创建文件夹式账号分组，方便把自己的号和导入别人的号分开管理。";
    presetWrap.hidden = true;
    removeBtn.hidden = true;
    nameLabel.childNodes[0].textContent = "分组名称";
    confirmBtn.textContent = "创建分组";
  }

  if (!customGroupDialog.open) customGroupDialog.showModal();
  input.focus();
}

async function runCustomGroupSubmit(event) {
  event.preventDefault();
  const fb = byId("cg-feedback");
  const btn = byId("cg-confirm");
  const typed = byId("cg-name-input").value.trim();
  const picked = byId("cg-select-existing")?.value || "";
  fb.textContent = "";
  fb.classList.remove("rt-error");
  btn.disabled = true;
  try {
    if (customGroupModalState.mode === "create") {
      if (!typed) throw new Error("请输入分组名称。");
      await invoke("custom_group_create", { name: typed });
      await loadWorkspace();
      customGroupDialog.close();
      setView("custom_group", typed);
      message(`✓ 已创建账号分组「${typed}」。`);
    } else if (customGroupModalState.mode === "rename") {
      if (!typed) throw new Error("请输入新分组名称。");
      const oldName = customGroupModalState.oldName;
      const res = await invoke("custom_group_rename", { oldName, newName: typed });
      if (state.view === "custom_group" && state.customGroup === oldName) state.customGroup = typed;
      if (state.customGroupFilter === oldName) state.customGroupFilter = typed;
      await loadWorkspace();
      customGroupDialog.close();
      message(`✓ 分组「${oldName}」已更名为「${typed}」（同步更新 ${res.updated} 个账号）。`);
    } else if (customGroupModalState.mode === "assign") {
      const targetGroup = typed || picked;
      if (!targetGroup) throw new Error("请选择已有分组，或输入一个新的分组名称。");
      const res = await invoke("custom_group_assign", {
        accountIds: customGroupModalState.accountIds,
        groupName: targetGroup,
      });
      await loadWorkspace();
      customGroupDialog.close();
      message(`✓ 已将 ${res.total} 个账号移入分组「${targetGroup}」。`);
    }
  } catch (err) {
    fb.textContent = String(err.message || err);
    fb.classList.add("rt-error");
  } finally {
    btn.disabled = false;
  }
}

async function deleteCustomGroup(name, memberCount) {
  const ok = await appConfirm(
    `确定删除分组「${name}」吗？\n\n仅移除该分组名称，组内 ${memberCount} 个账号会保留在「未分组」中，绝不会删除任何账号。`,
    { title: "删除自定义分组", confirmText: "删除分组", danger: true },
  );
  if (!ok) return;
  try {
    const res = await invoke("custom_group_delete", { name });
    if (state.view === "custom_group" && state.customGroup === name) {
      state.view = "all";
      state.customGroup = "";
    }
    if (state.customGroupFilter === name) state.customGroupFilter = "";
    await loadWorkspace();
    message(`✓ 已删除分组「${name}」（${res.cleared} 个账号已归入未分组）。`);
  } catch (err) {
    message("删除分组失败：" + String(err.message || err), true);
  }
}

function formatBytes(bytes) {
  if (!bytes) return "0 MB";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

// ---------------------------------------------------------------- 双模式批量导入弹窗（cards-*.txt / CSV）

function switchImportTab(tab) {
  const isCards = tab !== "csv";
  for (const btn of document.querySelectorAll(".import-tab")) {
    const active = btn.dataset.importTab === (isCards ? "cards" : "csv");
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  }
  byId("import-pane-cards").hidden = !isCards;
  byId("import-pane-csv").hidden = isCards;
  byId("cards-import-run").hidden = !isCards;
}

let cardsPreviewTimer = null;
let lastCardsPreview = null;
function renderCardsDedupBox(duplicates = []) {
  const box = byId("cards-dedup-box");
  if (!box) return;
  box.replaceChildren();
  if (!Array.isArray(duplicates) || duplicates.length === 0) {
    box.hidden = true;
    return;
  }
  for (const item of duplicates) {
    const row = node("div", "", "cards-dedup-row");
    row.append(node("span", item.email, "cards-dedup-email"));
    const meta = [];
    if (item.existingGroup) meta.push(`分组: ${item.existingGroup}`);
    else meta.push("未分组");
    if (item.existingState && antigravity[item.existingState]) {
      meta.push(antigravity[item.existingState][0]);
    }
    row.append(node("span", meta.join(" · "), "cards-dedup-meta"));
    box.append(row);
  }
}

function updateCardsPreview() {
  const el = byId("cards-preview-count");
  const toggleBtn = byId("cards-dedup-toggle");
  const dedupBox = byId("cards-dedup-box");
  if (!el) return;
  const raw = byId("cards-paste").value;
  if (!raw.trim()) {
    lastCardsPreview = null;
    el.textContent = "尚未粘贴账号行";
    el.className = "cell-secondary inline-status";
    if (toggleBtn) toggleBtn.hidden = true;
    if (dedupBox) { dedupBox.hidden = true; dedupBox.replaceChildren(); }
    return;
  }
  if (cardsPreviewTimer) clearTimeout(cardsPreviewTimer);
  cardsPreviewTimer = setTimeout(async () => {
    try {
      const p = await invoke("preview_batch_cards", { text: raw });
      lastCardsPreview = p;
      if (p.empty) {
        el.textContent = "尚未粘贴账号行";
        el.className = "cell-secondary inline-status";
        if (toggleBtn) toggleBtn.hidden = true;
        if (dedupBox) { dedupBox.hidden = true; dedupBox.replaceChildren(); }
      } else if (p.ok) {
        const parts = [];
        if (p.withPassword) parts.push(`密码 ${p.withPassword}`);
        if (p.withTotp) parts.push(`2FA ${p.withTotp}`);
        if (p.withRecovery) parts.push(`辅邮 ${p.withRecovery}`);
        if (p.withRt) parts.push(`RT ${p.withRt}`);
        const uniqueTotal = p.totalUnique ?? p.total;
        const dedupParts = [];
        if (typeof p.freshCount === "number") dedupParts.push(`全新 ${p.freshCount}`);
        if (p.duplicateCount > 0) dedupParts.push(`库内重复 ${p.duplicateCount}`);
        if (p.internalDupCount > 0) dedupParts.push(`文本自去重 ${p.internalDupCount}`);
        const dedupStr = dedupParts.length ? ` · ${dedupParts.join(" · ")}` : "";
        el.textContent = `✓ 已识别 ${uniqueTotal} 条账号${parts.length ? `（${parts.join(" · ")}）` : ""}${dedupStr}`;
        el.className = p.duplicateCount > 0
          ? "cell-secondary inline-status is-ok"
          : "cell-secondary inline-status is-ok";
        if (toggleBtn) {
          toggleBtn.hidden = !(p.duplicateCount > 0);
          toggleBtn.textContent = `查看重复 (${p.duplicateCount || 0})`;
        }
        renderCardsDedupBox(p.duplicates || []);
        if (dedupBox && !(p.duplicateCount > 0)) dedupBox.hidden = true;
      } else {
        el.textContent = `⚠ 格式待检查：${p.error}`;
        el.className = "cell-secondary inline-status is-err";
        if (toggleBtn) toggleBtn.hidden = true;
        if (dedupBox) dedupBox.hidden = true;
      }
    } catch { /* ignore */ }
  }, 150);
}

function renderCardsRtConflicts(mismatched = [], invalid = []) {
  const box = byId("cards-rt-conflicts");
  if (!box) return;
  box.replaceChildren();
  const totalBad = mismatched.length + invalid.length;
  if (totalBad === 0) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.append(node("div", `⚠ 拦截了 ${mismatched.length} 条串号 RT、${invalid.length} 条失效 RT（账号已导入，问题 RT 未绑定）：`, "rt-mismatch-head"));
  for (const item of mismatched) {
    const row = node("div", "", "rt-mismatch-row");
    row.append(node("div", `导入邮箱：${item.declaredEmail} → RT 实测归属：${item.realEmail}（${item.maskedToken}）`, "rt-mismatch-desc"));
    const acts = node("div", "", "rt-mismatch-acts");
    const renameBtn = button(`更正该号邮箱为 ${item.realEmail} 并绑定`, "mini-btn", async () => {
      renameBtn.disabled = true;
      try {
        await invoke("rename_account_email", { accountId: item.accountId, newEmail: item.realEmail });
        await invoke("rt_save", { accountId: item.accountId, email: item.realEmail, refreshToken: item.refreshToken, clientLabel: "antigravity", verifyIdentity: true });
        await loadWorkspace();
        row.remove();
        if (box.querySelectorAll(".rt-mismatch-row").length === 0) box.hidden = true;
        message(`✓ 已将邮箱更正为 ${item.realEmail} 并绑定 RT。`);
      } catch (err) {
        message(String(err.message || err), true);
        renameBtn.disabled = false;
      }
    });
    const rebindBtn = button(item.matchedRealAccountId ? `归位到已有账号 ${item.realEmail}` : `新建 ${item.realEmail} 并绑定 RT`, "mini-btn", async () => {
      rebindBtn.disabled = true;
      try {
        await invoke("rt_import", { text: `${item.realEmail},${item.refreshToken}`, autoCreate: true, verifyIdentity: false });
        await loadWorkspace();
        row.remove();
        if (box.querySelectorAll(".rt-mismatch-row").length === 0) box.hidden = true;
        message(`✓ 已将串号 RT 归位到 ${item.realEmail}。`);
      } catch (err) {
        message(String(err.message || err), true);
        rebindBtn.disabled = false;
      }
    });
    acts.append(renameBtn, rebindBtn);
    row.append(acts);
    box.append(row);
  }
  for (const inv of invalid) {
    const row = node("div", "", "rt-mismatch-row");
    row.append(node("div", `✕ ${inv.email}（${inv.maskedToken}）：${inv.error}`, "rt-mismatch-desc"));
    box.append(row);
  }
}

function openImportDialog(tab = "cards") {
  lastImportedAccounts = [];
  byId("cards-paste").value = "";
  if (byId("cards-default-group")) {
    byId("cards-default-group").value = (state.view === "custom_group" && state.customGroup && state.customGroup !== "__ungrouped__")
      ? state.customGroup
      : "";
  }
  byId("cards-default-tags").value = "";
  byId("cards-default-region").value = "";
  byId("cards-default-network").value = "system";
  byId("cards-default-engine").value = "";
  if (byId("cards-dup-policy")) byId("cards-dup-policy").value = "merge";
  if (byId("cards-dedup-toggle")) byId("cards-dedup-toggle").hidden = true;
  if (byId("cards-dedup-box")) { byId("cards-dedup-box").hidden = true; byId("cards-dedup-box").replaceChildren(); }
  lastImportSummary = null;
  byId("cards-result-box").hidden = true;
  byId("import-feedback").textContent = "";
  byId("import-feedback").classList.remove("rt-error");
  updateCardsPreview();
  switchImportTab(tab);
  if (!importDialog.open) importDialog.showModal();
  if (tab === "cards") byId("cards-paste").focus();
}

async function runBatchCardsImport() {
  const text = byId("cards-paste").value.trim();
  const fb = byId("import-feedback");
  if (!text) {
    fb.textContent = "请先粘贴账号文本或点击「选择 .txt 文件」。";
    fb.classList.add("rt-error");
    return;
  }
  const btn = byId("cards-import-run");
  btn.disabled = true;
  const verifyRt = byId("cards-verify-rt") ? byId("cards-verify-rt").checked : true;
  fb.textContent = verifyRt ? "正在解析、加密入库并联网核验携带的 RT 归属邮箱…" : "正在解析并加密入库…";
  fb.classList.remove("rt-error");
  byId("cards-result-box").hidden = true;
  renderCardsRtConflicts([], []);
  try {
    const importGroup = byId("cards-default-group")?.value.trim() || "";
    const duplicatePolicy = byId("cards-dup-policy")?.value || "merge";
    const res = await invoke("import_batch_cards", {
      text,
      accountGroup: importGroup,
      defaultTags: byId("cards-default-tags").value,
      region: byId("cards-default-region").value,
      networkMode: byId("cards-default-network").value,
      browserEngine: byId("cards-default-engine").value,
      duplicatePolicy,
      verifyRt,
    });
    lastImportSummary = res;
    lastImportedAccounts = res.accounts || [];
    clearFilters();
    if (importGroup && (res.created > 0 || duplicatePolicy === "overwrite")) {
      setView("custom_group", importGroup);
    }
    await loadWorkspace();
    const rtNote = res.rtSaved > 0 ? `，同时核验并入库 ${res.rtSaved} 条 RT` : "";
    const skipNote = res.skippedDuplicates > 0 ? `，跳过库内重复 ${res.skippedDuplicates}` : "";
    const intDupNote = res.internalDupCount > 0 ? `，文本内去重 ${res.internalDupCount}` : "";
    const misN = res.rtMismatched?.length || 0;
    const invN = res.rtInvalid?.length || 0;
    const conflictNote = (misN + invN) > 0 ? `（拦截串号 ${misN} · 失效 ${invN}）` : "";
    const summaryText = `✓ 已处理 ${res.total} 个唯一账号（新增 ${res.created}，更新 ${res.updated}${skipNote}${intDupNote}${rtNote}）${conflictNote}。`;
    byId("cards-result-text").textContent = summaryText;
    renderCardsRtConflicts(res.rtMismatched || [], res.rtInvalid || []);

    const allIds = Array.isArray(res.allMatchedIds) && res.allMatchedIds.length > 0
      ? res.allMatchedIds
      : lastImportedAccounts.map((a) => a.id).filter(Boolean);
    const createdIds = Array.isArray(res.createdIds) ? res.createdIds : [];
    const selAllBtn = byId("cards-select-imported");
    const selCreatedBtn = byId("cards-select-created");
    const filterBtn = byId("cards-filter-imported");
    const autoLoginBtn = byId("cards-auto-login-imported");
    const launchFirstBtn = byId("cards-launch-oauth-first");
    const openFloatBtn = byId("cards-open-float-first");

    if (selAllBtn) {
      selAllBtn.hidden = allIds.length === 0;
      selAllBtn.textContent = (res.created === 0 && res.updated === 0 && res.skippedDuplicates > 0)
        ? `☑ 一键勾选涉及的已有账号 (${allIds.length})`
        : `☑ 一键勾选本次导入 (${allIds.length})`;
    }
    if (selCreatedBtn) {
      const showCreatedOnly = createdIds.length > 0 && createdIds.length < allIds.length;
      selCreatedBtn.hidden = !showCreatedOnly;
      selCreatedBtn.textContent = `☑ 仅勾选全新导入 (${createdIds.length})`;
    }
    if (filterBtn) {
      filterBtn.hidden = allIds.length === 0;
      filterBtn.textContent = `🔍 仅筛选本次批次 (${allIds.length})`;
    }
    const withPwdCount = lastImportedAccounts.filter((a) => state.secretsMap.get(a.id)?.hasPassword).length;
    if (autoLoginBtn) {
      autoLoginBtn.hidden = withPwdCount === 0;
      autoLoginBtn.textContent = `⚡ 后台自动登录刚导入账号 (${withPwdCount})`;
      autoLoginBtn.classList.toggle("primary", false);
    }
    if (launchFirstBtn) {
      launchFirstBtn.hidden = lastImportedAccounts.length === 0;
      launchFirstBtn.classList.toggle("primary", false);
    }
    if (openFloatBtn) {
      openFloatBtn.hidden = lastImportedAccounts.length === 0;
    }
    byId("cards-result-box").hidden = allIds.length === 0 && (misN + invN) === 0;
    fb.textContent = (misN + invN) > 0
      ? "导入完成，但检测到部分 RT 归属异常，请在上方一键纠偏。"
      : (allIds.length > 0
        ? "导入完成！可点「一键勾选本次导入」直接分配代理、批量测活或后台自动登录。"
        : "处理完成。");
    fb.classList.toggle("rt-error", (misN + invN) > 0);
    message(summaryText, { tone: (misN + invN) > 0 ? "warn" : "ok" });
  } catch (error) {
    fb.textContent = String(error.message || error);
    fb.classList.add("rt-error");
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------- 全局统一设置弹窗

function syncSettingsLaunchUi() {
  const preset = byId("set-launch-preset").value;
  byId("set-launch-custom-wrap").hidden = preset !== "__custom__";
}

function syncSettingsNetUi() {
  const mode = byId("set-net-mode").value;
  byId("set-proxy-wrap").hidden = mode !== "proxy";
}

function currentSettingsLaunchUrl() {
  const preset = byId("set-launch-preset").value;
  return preset === "__custom__" ? byId("set-launch-custom").value.trim() : preset;
}

function renderOAuthClientSettingsUi(info) {
  const stEl = byId("set-oauth-status");
  const idEl = byId("set-oauth-client-id");
  const secEl = byId("set-oauth-client-secret");
  const visBtn = byId("toggle-oauth-secret-vis");
  const clearBtn = byId("clear-oauth-client-btn");
  const data = info || {};
  if (stEl) {
    if (data.configured && data.source === "ui") {
      stEl.textContent = `✓ 已通过本机 DPAPI 加密保存（Secret: ${data.maskedClientSecret || "***"}）`;
      stEl.className = "cell-secondary is-ok";
    } else if (data.configured && data.source === "env") {
      stEl.textContent = `✓ 已通过环境变量 CAW_OAUTH_CLIENT_ID / CAW_OAUTH_CLIENT_SECRET 注入（Secret: ${data.maskedClientSecret || "***"}）`;
      stEl.className = "cell-secondary is-ok";
    } else if (data.source === "partial") {
      stEl.textContent = "⚠ OAuth 凭据配置不完整（缺少 client_id 或 client_secret），请补齐后保存。";
      stEl.className = "cell-secondary is-warn";
    } else {
      stEl.textContent = "未配置默认 OAuth 客户端：仅需执行网页 OAuth 授权或 RT 刷新/核验时填写（纯 Chrome Profile 管理无需配置）。";
      stEl.className = "cell-secondary";
    }
  }
  if (idEl) idEl.value = data.clientId || "";
  if (secEl) {
    secEl.value = "";
    secEl.type = "password";
    secEl.placeholder = data.hasClientSecret
      ? `已配置（${data.maskedClientSecret || "***"}），留空保持不变`
      : "输入 Google OAuth client_secret（可选，也可通过环境变量注入）";
  }
  if (visBtn) visBtn.textContent = "显示";
  if (clearBtn) clearBtn.hidden = !data.hasUiConfig;
  const copyShareBtn = byId("copy-oauth-share-btn");
  if (copyShareBtn) copyShareBtn.disabled = !data.configured;
  const avail = state.oauthLocalAvailability || {};
  const badgeText = avail.hasAntigravity
    ? `✓ 已检测到本机 ${avail.antigravityLabel || "Antigravity"}`
    : (avail.available ? "✓ 检测到本机配套配置" : "未检测到本机 Antigravity（可粘贴口令或选目录）");
  for (const id of ["set-oauth-local-badge", "ow-local-badge"]) {
    const el = byId(id);
    if (el) {
      el.textContent = badgeText;
      el.classList.toggle("is-ready", Boolean(avail.available));
    }
  }
}

let oauthWizardPendingRetry = null;

function openOAuthWizard(onConfigured = null) {
  oauthWizardPendingRetry = typeof onConfigured === "function" ? onConfigured : null;
  renderOAuthClientSettingsUi(state.oauthClient);
  const fb = byId("ow-feedback");
  if (fb) { fb.hidden = true; fb.textContent = ""; }
  const inp = byId("ow-paste-input");
  if (inp) inp.value = "";
  const dlg = byId("oauth-wizard-dialog");
  if (dlg && !dlg.open) dlg.showModal();
}

async function ensureOAuthClientReady(onConfigured = null) {
  if (state.oauthClient?.configured) return true;
  try {
    const latest = await invoke("oauth_client_get");
    state.oauthClient = latest;
    if (latest?.configured) return true;
  } catch { /* ignore */ }
  openOAuthWizard(onConfigured);
  return false;
}
window.ensureOAuthClientReady = ensureOAuthClientReady;

function openSettingsDialog() {
  const cfg = state.settings || {};
  const fb = byId("settings-feedback");
  fb.textContent = "";
  fb.classList.remove("rt-error");
  renderSettingsThemeGrid();
  applyTheme(state.theme, state.customAccent);

  const launch = cfg.defaultLaunchUrl || "";
  if (SETTINGS_LAUNCH_PRESETS.has(launch)) {
    byId("set-launch-preset").value = launch;
    byId("set-launch-custom").value = "";
  } else {
    byId("set-launch-preset").value = "__custom__";
    byId("set-launch-custom").value = launch;
  }
  syncSettingsLaunchUi();

  byId("set-net-mode").value = cfg.defaultNetworkMode || "system";
  populateProxyPoolSelect(byId("set-proxy-id"), cfg.defaultProxyId || "", "请选择代理池节点");
  syncSettingsNetUi();

  byId("set-webrtc-guard").checked = cfg.preventWebRtcLeak !== false;
  byId("set-vary-window").checked = cfg.varyWindowSize !== false;
  byId("set-match-lang").checked = Boolean(cfg.matchRegionLang);
  byId("set-chrome-path").value = cfg.chromePath || "";
  if (byId("set-edge-path")) byId("set-edge-path").value = cfg.edgePath || "";
  if (byId("set-brave-path")) byId("set-brave-path").value = cfg.bravePath || "";
  byId("set-fp-seed").checked = Boolean(cfg.enableFingerprintSeed);
  byId("set-default-engine").value = cfg.defaultNewAccountEngine || "chrome";
  if (byId("set-default-browser-target")) {
    byId("set-default-browser-target").value = cfg.defaultBrowserTarget || "chrome";
  }
  byId("set-shardx-path").value = cfg.shardxPath || "";
  const detCard = byId("set-browsers-detect-card");
  if (detCard && state.installedBrowsers) {
    const b = state.installedBrowsers;
    const fmt = (entry) => (entry?.installed ? `✓ ${entry.label}` : `✗ ${entry?.label || "未安装"}`);
    detCard.textContent = `本机内核探测：${fmt(b.chrome)} · ${fmt(b.edge)} · ${fmt(b.brave)} · ${fmt(b.shardx)}`;
    detCard.classList.remove("is-missing");
  }
  if (byId("set-auto-quota-enabled")) {
    byId("set-auto-quota-enabled").checked = cfg.autoQuotaEnabled !== false;
    byId("set-auto-quota-min").value = String(cfg.autoQuotaIntervalMin || 8);
    byId("set-prefer-socks5").checked = Boolean(cfg.preferSocks5Export);
    if (byId("set-minimize-to-tray")) byId("set-minimize-to-tray").checked = Boolean(cfg.minimizeToTray);
  }
  if (byId("set-ui-language")) byId("set-ui-language").value = cfg.uiLanguage || "zh-CN";
  if (byId("set-minimal-mode")) byId("set-minimal-mode").checked = Boolean(cfg.minimalMode);
  if (byId("set-check-updates")) byId("set-check-updates").checked = cfg.checkUpdatesEnabled !== false;
  if (byId("set-ag-exe-path")) byId("set-ag-exe-path").value = cfg.antigravityExePath || "";
  if (byId("set-oauth-test-result")) {
    byId("set-oauth-test-result").hidden = true;
    byId("set-oauth-test-result").textContent = "";
  }
  renderOAuthClientSettingsUi(state.oauthClient);
  renderExternalExtensionsUi(state.extensions);
  renderAntigravitySettingsStatus(state.antigravityEnv);
  const privDetail = byId("set-privacy-detail");
  if (privDetail) {
    privDetail.textContent = `${state.dpapiAvailable ? "✓ Windows DPAPI 加密已启用" : "⚠ 当前环境 DPAPI 不可用"} · 数据目录：${state.dataDirectory || "本机"} · 仅请求你主动触发的 Google / 代理 / GitHub 检查端点，绝不上传任何账号或凭据。`;
  }

  const sxCard = byId("set-shardx-status");
  if (state.shardxRuntime?.available) {
    sxCard.textContent = `✓ 已就绪：${state.shardxRuntime.engineLabel}（${state.shardxRuntime.templatesCount} 套真实 Windows GPU 模板）· 路径：${state.shardxRuntime.binaryPath}`;
    sxCard.classList.remove("is-missing");
  } else {
    sxCard.textContent = "⚠ 未检测到 ShardX C++ 指纹内核 158，可在下方手动指定 ShardX-Windows\\chrome.exe 路径。";
    sxCard.classList.add("is-missing");
  }

  const scopeLabel = state.selected.size > 0 ? `已勾选的 ${state.selected.size} 个账号` : `全部 ${state.accounts.length} 个账号`;
  byId("set-apply-launch-all").textContent = `将该启动页批量应用到${scopeLabel}`;
  byId("set-apply-net-all").textContent = `将该网络方式批量应用到${scopeLabel}`;
  byId("set-apply-engine-sel").textContent = state.selected.size > 0
    ? `将所选内核批量应用到已勾选的 ${state.selected.size} 个账号（老目录保留不覆盖）`
    : "将所选内核批量应用到已勾选账号（请先在主列表勾选）";
  byId("set-apply-engine-sel").disabled = state.selected.size === 0;

  if (!settingsDialog.open) settingsDialog.showModal();
}

async function saveGlobalSettings(event) {
  if (event) event.preventDefault();
  const fb = byId("settings-feedback");
  const btn = byId("settings-save-btn");
  btn.disabled = true;
  fb.textContent = "正在保存全局设置…";
  fb.classList.remove("rt-error");
  try {
    const payload = {
      defaultLaunchUrl: currentSettingsLaunchUrl(),
      defaultNetworkMode: byId("set-net-mode").value,
      defaultProxyId: byId("set-net-mode").value === "proxy" ? byId("set-proxy-id").value : "",
      autoFloating: state.autoFloating,
      autoFill: state.autoFill,
      preventWebRtcLeak: byId("set-webrtc-guard").checked,
      varyWindowSize: byId("set-vary-window").checked,
      matchRegionLang: byId("set-match-lang").checked,
      chromePath: byId("set-chrome-path").value.trim(),
      edgePath: byId("set-edge-path") ? byId("set-edge-path").value.trim() : "",
      bravePath: byId("set-brave-path") ? byId("set-brave-path").value.trim() : "",
      enableFingerprintSeed: byId("set-fp-seed").checked,
      defaultNewAccountEngine: byId("set-default-engine").value || "chrome",
      defaultBrowserTarget: byId("set-default-browser-target") ? byId("set-default-browser-target").value : "chrome",
      shardxPath: byId("set-shardx-path").value.trim(),
      autoQuotaEnabled: byId("set-auto-quota-enabled") ? byId("set-auto-quota-enabled").checked : true,
      autoQuotaIntervalMin: byId("set-auto-quota-min") ? Math.max(2, Math.min(120, Number(byId("set-auto-quota-min").value) || 8)) : 8,
      preferSocks5Export: byId("set-prefer-socks5") ? byId("set-prefer-socks5").checked : false,
      minimizeToTray: byId("set-minimize-to-tray") ? byId("set-minimize-to-tray").checked : false,
      uiLanguage: byId("set-ui-language") ? byId("set-ui-language").value : state.uiLanguage,
      minimalMode: byId("set-minimal-mode") ? byId("set-minimal-mode").checked : state.minimalMode,
      checkUpdatesEnabled: byId("set-check-updates") ? byId("set-check-updates").checked : true,
      antigravityExePath: byId("set-ag-exe-path") ? byId("set-ag-exe-path").value.trim() : "",
      theme: state.theme,
      customAccent: state.customAccent,
    };
    await invoke("settings_save", payload);
    const oaIdInput = byId("set-oauth-client-id");
    const oaSecInput = byId("set-oauth-client-secret");
    if (oaIdInput && oaSecInput) {
      const nextOaId = oaIdInput.value.trim();
      const nextOaSec = oaSecInput.value.trim();
      const curOa = state.oauthClient || {};
      const idChanged = nextOaId !== String(curOa.clientId || "").trim();
      if (nextOaSec || (nextOaId && (idChanged || !curOa.hasUiConfig))) {
        state.oauthClient = await invoke("oauth_client_save", {
          clientId: nextOaId,
          clientSecret: nextOaSec,
          keepExistingSecret: !nextOaSec,
        });
      }
    }
    await loadWorkspace();
    renderOAuthClientSettingsUi(state.oauthClient);
    fb.textContent = "✓ 全局设置已保存（新打开的独立 Chrome 窗口将自动生效）。";
    message("全局设置已保存。");
  } catch (error) {
    fb.textContent = String(error.message || error);
    fb.classList.add("rt-error");
  } finally {
    btn.disabled = false;
  }
}

async function batchApplySettings(kind) {
  const fb = byId("settings-feedback");
  fb.classList.remove("rt-error");
  const accountIds = state.selected.size > 0 ? [...state.selected] : [];
  try {
    if (kind === "launch") {
      const launchUrl = currentSettingsLaunchUrl();
      await invoke("settings_save", { ...state.settings, defaultLaunchUrl: launchUrl });
      const res = await invoke("batch_apply_accounts", { accountIds, applyLaunchUrl: true, launchUrl });
      await loadWorkspace();
      fb.textContent = `✓ 已将启动页统一应用到 ${res.updated} 个账号。`;
      message(`已将启动页统一应用到 ${res.updated} 个账号。`);
    } else if (kind === "engine") {
      if (state.selected.size === 0) {
        throw new Error("为保护已有 Chrome 158 登录态，请先在主列表勾选目标账号后再批量切换内核。");
      }
      const browserEngine = byId("set-default-engine").value || "chrome";
      const res = await invoke("batch_apply_accounts", { accountIds, applyEngine: true, browserEngine });
      await loadWorkspace();
      const label = browserEngine === "shardx" ? "ShardX C++ 指纹内核 158（独立目录）" : "正版 Google Chrome";
      fb.textContent = `✓ 已将 ${res.updated} 个勾选账号切换为「${label}」（原目录 Cookie 完整保留）。`;
      message(`已将 ${res.updated} 个账号切换为 ${label}。`);
    } else {
      const networkMode = byId("set-net-mode").value;
      const proxyId = byId("set-proxy-id").value;
      if (networkMode === "proxy" && !proxyId) {
        throw new Error("请先在右侧选择一个代理池节点，或前往「代理池管理」添加节点。");
      }
      const res = await invoke("batch_apply_accounts", { accountIds, applyNetwork: true, networkMode, proxyId });
      await loadWorkspace();
      fb.textContent = `✓ 已将网络/代理方式统一应用到 ${res.updated} 个账号。`;
      message(`已将网络/代理方式统一应用到 ${res.updated} 个账号。`);
    }
  } catch (error) {
    fb.textContent = String(error.message || error);
    fb.classList.add("rt-error");
  }
}

// ---------------------------------------------------------------- 代理池管理与分配弹窗

function poolFeedback(text, isError = false) {
  const fb = byId("pool-feedback");
  fb.textContent = text;
  fb.classList.toggle("rt-error", Boolean(isError));
}

function renderProxyPoolList() {
  const listEl = byId("pool-list");
  listEl.replaceChildren();

  const boundCounts = new Map();
  for (const acc of state.accounts) {
    if (acc.networkMode === "proxy" && acc.proxyId) {
      boundCounts.set(acc.proxyId, (boundCounts.get(acc.proxyId) || 0) + 1);
    }
  }

  const totalN = state.proxyPool.length;
  const usedN = state.proxyPool.filter((p) => Boolean(p.agyUsed)).length;
  const unusedN = totalN - usedN;
  const extraHostsN = Object.keys(state.proxyUsedHosts || {}).length;

  if (byId("pool-filter-all")) {
    byId("pool-filter-all").textContent = `全部 (${totalN})`;
    byId("pool-filter-all").classList.toggle("is-active", state.poolAgyFilter === "all");
  }
  if (byId("pool-filter-unused")) {
    byId("pool-filter-unused").textContent = `未导 AGY (${unusedN})`;
    byId("pool-filter-unused").classList.toggle("is-active", state.poolAgyFilter === "unused");
  }
  if (byId("pool-filter-used")) {
    const extraSuffix = extraHostsN > usedN ? ` · 含历史主机 ${extraHostsN}` : "";
    byId("pool-filter-used").textContent = `🔒 AGY 已用 (${usedN}${extraSuffix})`;
    byId("pool-filter-used").classList.toggle("is-active", state.poolAgyFilter === "used");
  }

  const selCount = state.selected.size;
  byId("pool-assign-rr").textContent = selCount > 0
    ? `均衡分配给已勾选的 ${selCount} 个账号`
    : "均衡分配给未配代理的账号";
  byId("pool-clear-selected").textContent = selCount > 0
    ? `把勾选的 ${selCount} 个账号改为跟随系统`
    : "把全部账号改为跟随系统";

  if (state.proxyPool.length === 0) {
    listEl.append(node("div", "代理池暂无节点。请在下方批量粘贴代理地址，或点击上方「导入本机/Clash 节点」。", "pool-empty"));
    return;
  }

  const visibleItems = state.proxyPool.filter((item) => {
    if (state.poolAgyFilter === "unused") return !item.agyUsed;
    if (state.poolAgyFilter === "used") return Boolean(item.agyUsed);
    return true;
  });
  if (visibleItems.length === 0) {
    listEl.append(node("div", state.poolAgyFilter === "used"
      ? "当前没有标记为「AGY 已用」的节点。"
      : "当前所有代理池节点均已标为「AGY 已用」（仍可不勾选「仅用未导过 AGY」继续用于养号，或导入新代理 / 释放标记）。", "pool-empty"));
    return;
  }

  for (const item of visibleItems) {
    const row = node("div", "", "pool-item" + (item.agyUsed ? " is-agy-used" : ""));
    const info = node("div", "", "pool-item-info");

    const head = node("div", "", "pool-item-head");
    head.append(node("span", item.name || item.maskedUrl, "pool-item-name"));
    const bound = boundCounts.get(item.id) || 0;
    head.append(pill(`绑定 ${bound} 个号`, bound > 0 ? "neutral" : ""));
    if (item.agyUsed) {
      const ownerShort = item.agyUsedByEmail ? item.agyUsedByEmail.split("@")[0] : "";
      const usedPill = pill(ownerShort ? `🔒 AGY已用 (${ownerShort})` : "🔒 AGY已用", "warning");
      usedPill.title = [
        "已通过 AGY 批量导出使用（禁止给其他账号导 AGY，仍可分配用于日常养号）",
        item.agyUsedByEmail ? `原导号：${item.agyUsedByEmail}` : "",
        item.agyUsedAt ? `时间：${localizedDate.format(new Date(item.agyUsedAt))}` : "",
      ].filter(Boolean).join(" · ");
      head.append(usedPill);
    }
    if (item.lastOk === true) {
      const okParts = [];
      if (item.exitRegion) okParts.push(item.exitRegion);
      if (item.latencyMs != null) okParts.push(`${item.latencyMs}ms`);
      head.append(pill("✓ " + (okParts.join(" · ") || "可用"), "positive"));
    } else if (item.lastOk === false) {
      const errPill = pill("✕ 不可用", "warning");
      errPill.title = item.lastError || "上次测速失败";
      head.append(errPill);
    }
    info.append(head);

    const subParts = [item.maskedUrl];
    if (item.exitIp) subParts.push("IP " + item.exitIp);
    if (item.lastOk === false && item.lastError) subParts.push(item.lastError);
    info.append(node("span", subParts.join(" · "), "cell-secondary mono-small"));

    const actions = node("div", "", "pool-item-actions");
    const testBtn = button("测速", "mini-btn", async () => {
      testBtn.disabled = true;
      testBtn.textContent = "测速中…";
      poolFeedback(`正在测试 ${item.name}…`);
      try {
        const res = await invoke("proxy_pool_test", { id: item.id });
        await loadWorkspace();
        if (res.item?.lastOk) {
          poolFeedback(`✓ ${item.name} 连通：${res.item.exitRegion || "未知地区"} · ${res.item.latencyMs}ms（IP ${res.item.exitIp || "未知"}）。`);
        } else {
          poolFeedback(`${item.name} 测试失败：${res.item?.lastError || "未知错误"}`, true);
        }
      } catch (error) {
        poolFeedback(String(error.message || error), true);
      } finally {
        testBtn.disabled = false;
        testBtn.textContent = "测速";
      }
    });

    const assignLabel = selCount > 0 ? `分配给勾选(${selCount})` : "分配给全部";
    const assignBtn = button(assignLabel, "mini-btn", async () => {
      try {
        const res = await invoke("proxy_pool_assign", {
          mode: "single",
          proxyId: item.id,
          accountIds: selCount > 0 ? [...state.selected] : [],
        });
        await loadWorkspace();
        poolFeedback(`✓ 已将「${item.name}」分配给 ${res.assigned} 个账号。`);
        message(`已将代理「${item.name}」分配给 ${res.assigned} 个账号。`);
      } catch (error) {
        poolFeedback(String(error.message || error), true);
      }
    });

    const agyLockBtn = button(item.agyUsed ? "释放AGY" : "标AGY已用", "mini-btn", async () => {
      try {
        if (item.agyUsed) {
          await invoke("proxy_pool_release_agy_used", { proxyIds: [item.id], hosts: item.host ? [item.host] : [] });
          await loadWorkspace();
          renderProxyPoolList();
          poolFeedback(`✓ 已释放「${item.name}」的 AGY 已用标记，可重新用于导出 AGY。`);
        } else {
          await invoke("proxy_pool_mark_agy_used", {
            entries: [{ proxyId: item.id, host: item.host || "", note: "手动标记" }],
          });
          await loadWorkspace();
          renderProxyPoolList();
          poolFeedback(`🔒 已将「${item.name}」标为 AGY 已用（不影响养号，仅禁止其他账号导 AGY）。`);
        }
      } catch (error) {
        poolFeedback(String(error.message || error), true);
      }
    });
    agyLockBtn.title = item.agyUsed
      ? "解除 AGY 已用锁定，恢复可给其他账号导出 AGY"
      : "手动标为 AGY 已用（防误上台）";

    const delBtn = button("删除", "mini-btn danger-outline", async () => {
      if (!(await appConfirm(`确定从代理池删除「${item.name}」吗？绑定该节点的账号将自动回退为跟随系统代理。`, { title: "删除代理节点", confirmText: "删除", danger: true }))) return;
      try {
        await invoke("proxy_pool_delete", { id: item.id });
        await loadWorkspace();
        poolFeedback(`已删除代理节点「${item.name}」。`);
      } catch (error) {
        poolFeedback(String(error.message || error), true);
      }
    });

    const copyProxyBtn = button("复制代理", "mini-btn", async () => {
      try {
        const res = await invoke("proxy_pool_copy", { id: item.id });
        await navigator.clipboard.writeText(res.value);
        poolFeedback(`✓ 已复制「${item.name}」完整代理连接串${res.convertedToSocks5 ? "（已自动转为 SOCKS5 :50101）" : ""}。`);
        message(`已复制代理「${item.name}」连接串。`);
      } catch (error) {
        poolFeedback(String(error.message || error), true);
      }
    });
    actions.append(testBtn, copyProxyBtn, assignBtn, agyLockBtn, delBtn);
    row.append(info, actions);
    listEl.append(row);
  }
}

function openProxyPoolDialog() {
  poolFeedback("");
  byId("pool-paste").value = "";
  renderProxyPoolList();
  if (!proxyPoolDialog.open) proxyPoolDialog.showModal();
}

// ---------------------------------------------------------------- 批量导出账号信息弹窗

function exportTargetAccounts() {
  const scope = byId("export-scope").value;
  if (scope === "selected") {
    return filteredAccounts().filter((a) => state.selected.has(a.id))
      .concat(state.accounts.filter((a) => state.selected.has(a.id) && !filteredAccounts().some((f) => f.id === a.id)));
  }
  if (scope === "all") return sortAccounts(state.accounts);
  return filteredAccounts();
}

function updateExportSummary() {
  const fmt = byId("export-format").value;
  const isAgy = fmt === "agy_json";
  const isProxyLines = fmt === "proxy_lines";
  const agySec = byId("exp-agy-section");
  const fieldsSec = byId("exp-fields-section");
  if (agySec) agySec.hidden = !isAgy && !isProxyLines;
  if (fieldsSec) fieldsSec.hidden = isAgy || isProxyLines;
  if (byId("exp-agy-only-ok-wrap")) byId("exp-agy-only-ok-wrap").hidden = !isAgy;
  if (byId("exp-agy-require-proxy-wrap")) byId("exp-agy-require-proxy-wrap").hidden = !isAgy;
  if (byId("exp-agy-forbid-reused-wrap")) byId("exp-agy-forbid-reused-wrap").hidden = !isAgy;
  if (byId("exp-agy-mark-used-wrap")) byId("exp-agy-mark-used-wrap").hidden = !isAgy;
  if (byId("exp-agy-auto-swap-wrap")) byId("exp-agy-auto-swap-wrap").hidden = !isAgy;
  if (byId("exp-proxy-mark-used-wrap")) byId("exp-proxy-mark-used-wrap").hidden = !isProxyLines;

  const targets = exportTargetAccounts();
  let pwdCount = 0;
  let totpCount = 0;
  let recCount = 0;
  let rtCount = 0;
  let proxyCount = 0;
  let agyReadyCount = 0;
  let reusedConflictCount = 0;
  let batchDupCount = 0;
  let sameOwnerReexportCount = 0;
  const forbidReused = Boolean(byId("exp-agy-forbid-reused")?.checked);
  const autoSwap = Boolean(byId("exp-agy-auto-swap")?.checked);
  const usedHosts = state.proxyUsedHosts || {};
  const seenPreviewHosts = new Set();
  const unusedPoolAvail = state.proxyPool.filter((p) => !p.agyUsed && p.lastOk !== false && p.host && !usedHosts[p.host]).length;
  let swapUsed = 0;

  for (const acc of targets) {
    const sec = state.secretsMap.get(acc.id);
    if (sec?.hasPassword) pwdCount += 1;
    if (sec?.hasTotp) totpCount += 1;
    if (acc.recoveryEmail) recCount += 1;
    const hasRt = rtPanel.hasToken(acc.id);
    if (hasRt) rtCount += 1;
    const poolEntry = findPoolEntry(acc.proxyId);
    const hasProxy = acc.networkMode === "proxy" && Boolean(acc.proxyId || sec?.hasProxy);
    if (hasProxy) proxyCount += 1;
    const okState = !byId("exp-agy-only-ok")?.checked || (acc.antigravityState !== "restricted" && acc.antigravityState !== "ineligible");
    if (!hasRt || !okState) continue;

    let host = "";
    if (hasProxy) {
      host = String(poolEntry?.host || "").toLowerCase();
      if (!host) {
        const disp = String(poolEntry?.maskedUrl || sec?.proxyDisplay || acc.proxyLabel || "");
        const hm = disp.match(/@([^/:]+)(?::\d+)?/) || disp.match(/\/\/([^/:]+)/);
        if (hm) host = hm[1].toLowerCase();
      }
    }
    const usedRec = host ? usedHosts[host] : null;
    const isSameOwner = Boolean(
      usedRec &&
      ((usedRec.accountId && usedRec.accountId === acc.id) ||
        (usedRec.email && usedRec.email.toLowerCase() === acc.email.toLowerCase())),
    );
    const isCrossReuse = Boolean(forbidReused && usedRec && !isSameOwner);
    const isBatchDup = Boolean(forbidReused && host && seenPreviewHosts.has(host));

    if ((!hasProxy && byId("exp-agy-require-proxy")?.checked) || isCrossReuse || isBatchDup) {
      if (autoSwap && swapUsed < unusedPoolAvail) {
        swapUsed += 1;
        agyReadyCount += 1;
      } else if (isCrossReuse) {
        reusedConflictCount += 1;
      } else if (isBatchDup) {
        batchDupCount += 1;
      }
      continue;
    }

    if (host) seenPreviewHosts.add(host);
    if (isSameOwner) sameOwnerReexportCount += 1;
    agyReadyCount += 1;
  }

  if (isAgy) {
    const extraNotes = [];
    if (sameOwnerReexportCount > 0) extraNotes.push(`同号重导 ${sameOwnerReexportCount}`);
    if (reusedConflictCount > 0) extraNotes.push(`跨号 IP 冲突将跳过 ${reusedConflictCount}`);
    if (batchDupCount > 0) extraNotes.push(`同批 IP 重复将跳过 ${batchDupCount}`);
    if (autoSwap) extraNotes.push(`池内未导 AGY 可替补 ${unusedPoolAvail} 个`);
    const extraStr = extraNotes.length ? ` · ${extraNotes.join(" · ")}` : "";
    byId("exp-agy-hint").textContent = targets.length > 0
      ? `预计导出 ${agyReadyCount} / ${targets.length} 条 AGY 批量上号 JSON（有 RT ${rtCount} · 独立代理 ${proxyCount}${extraStr}）。`
      : "当前范围内没有可导出的账号。";
    byId("export-copy-btn").textContent = "一键复制 JSON";
    byId("export-download-btn").textContent = "下载 .json 文件";
    byId("export-copy-btn").disabled = agyReadyCount === 0;
    byId("export-download-btn").disabled = agyReadyCount === 0;
  } else if (isProxyLines) {
    byId("exp-agy-hint").textContent = targets.length > 0
      ? `当前范围共有 ${proxyCount} 个账号绑定了独立代理（导出将自动去重）。`
      : "当前范围内没有可导出的账号。";
    byId("export-copy-btn").textContent = "一键复制代理列表";
    byId("export-download-btn").textContent = "下载 .txt 文件";
    byId("export-copy-btn").disabled = proxyCount === 0;
    byId("export-download-btn").disabled = proxyCount === 0;
  } else {
    byId("export-summary-text").textContent = targets.length > 0
      ? `将导出 ${targets.length} 个账号（其中有密码 ${pwdCount} · 2FA ${totpCount} · 辅邮 ${recCount} · 有 RT ${rtCount}）。`
      : "当前所选范围内没有可导出的账号。";
    byId("export-copy-btn").textContent = "一键复制文本";
    byId("export-download-btn").textContent = "下载导出文件";
    byId("export-copy-btn").disabled = targets.length === 0;
    byId("export-download-btn").disabled = targets.length === 0;
  }
}

function renderExportAgyConflicts(conflicts = []) {
  const box = byId("exp-agy-conflicts");
  if (!box) return;
  box.replaceChildren();
  if (!Array.isArray(conflicts) || conflicts.length === 0) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.append(node("div", `⚠ 以下 ${conflicts.length} 个账号因 AGY IP 冲突已跳过（未包含在导出结果中）：`, "cards-dedup-email"));
  for (const c of conflicts.slice(0, 60)) {
    const row = node("div", "", "cards-dedup-row");
    row.append(node("span", c.email, "cards-dedup-email"), node("span", c.reason, "cards-dedup-meta"));
    box.append(row);
  }
  if (conflicts.length > 60) {
    box.append(node("div", `… 还有 ${conflicts.length - 60} 条冲突`, "cards-dedup-meta"));
  }
}

function openExportDialog(preferredScope = "", preferredFormat = "") {
  const fb = byId("export-feedback");
  fb.textContent = "";
  fb.classList.remove("rt-error");
  renderExportAgyConflicts([]);
  if (preferredScope) {
    byId("export-scope").value = preferredScope;
  } else {
    byId("export-scope").value = state.selected.size > 0 ? "selected" : "filtered";
  }
  if (preferredFormat) {
    byId("export-format").value = preferredFormat;
  }
  if (byId("exp-convert-socks5")) {
    byId("exp-convert-socks5").checked = Boolean(state.settings?.preferSocks5Export) || byId("export-format").value === "agy_json";
  }
  updateExportSummary();
  if (!exportDialog.open) exportDialog.showModal();
}

async function runExportAccounts(mode) {
  const fb = byId("export-feedback");
  fb.classList.remove("rt-error");
  renderExportAgyConflicts([]);
  const targets = exportTargetAccounts();
  if (targets.length === 0) {
    fb.textContent = "没有可导出的账号。";
    fb.classList.add("rt-error");
    return;
  }
  const fmt = byId("export-format").value;
  const copyBtn = byId("export-copy-btn");
  const dlBtn = byId("export-download-btn");
  copyBtn.disabled = true;
  dlBtn.disabled = true;
  fb.textContent = "正在解密并生成导出内容…";
  try {
    if (fmt === "agy_json") {
      const res = await invoke("export_agy_batch_json", {
        accountIds: targets.map((a) => a.id),
        convertProxySellerToSocks5: Boolean(byId("exp-convert-socks5")?.checked),
        onlyAvailable: Boolean(byId("exp-agy-only-ok")?.checked),
        requireProxy: Boolean(byId("exp-agy-require-proxy")?.checked),
        forbidReusedHost: Boolean(byId("exp-agy-forbid-reused")?.checked),
        allowSameAccountReexport: true,
        markProxyUsed: Boolean(byId("exp-agy-mark-used")?.checked),
        autoSwapUnusedProxy: Boolean(byId("exp-agy-auto-swap")?.checked),
      });
      const skipNotes = [];
      if (res.skippedNoRt) skipNotes.push(`无 RT ${res.skippedNoRt}`);
      if (res.skippedNoProxy) skipNotes.push(`无代理 ${res.skippedNoProxy}`);
      if (res.skippedBanned) skipNotes.push(`封号/不符 ${res.skippedBanned}`);
      if (res.skippedReusedProxy) skipNotes.push(`IP 已被他号用过 ${res.skippedReusedProxy}`);
      if (res.skippedBatchDupProxy) skipNotes.push(`同批 IP 重复 ${res.skippedBatchDupProxy}`);
      const metaNotes = [];
      if (res.sameAccountReexportCount) metaNotes.push(`同号重导 ${res.sameAccountReexportCount}`);
      if (res.autoSwappedCount) metaNotes.push(`自动替补新 IP ${res.autoSwappedCount}`);
      if (res.markedHosts) metaNotes.push(`新标 AGY 已用 ${res.markedHosts} 个 IP`);
      const skipSuffix = skipNotes.length ? `（已跳过：${skipNotes.join("，")}）` : "";
      const metaSuffix = metaNotes.length ? ` · ${metaNotes.join(" · ")}` : "";
      renderExportAgyConflicts(res.skippedConflicts || []);

      if (mode === "copy") {
        await navigator.clipboard.writeText(res.compactText);
        fb.textContent = `✓ 已复制 ${res.count} 条 AGY 批量上号 JSON 到剪贴板${metaSuffix}${skipSuffix}。`;
        message(`已复制 ${res.count} 条 AGY 批量上号 JSON${metaSuffix}${skipSuffix}。`);
      } else {
        downloadTextFile(res.text, res.filename, res.mime);
        fb.textContent = `✓ 已导出 ${res.count} 条 AGY 批量上号 JSON 至 ${res.filename}${metaSuffix}${skipSuffix}。`;
        message(`已导出 AGY 批量上号 JSON（${res.count} 条${metaSuffix}）。`);
      }
      if (res.markedHosts > 0 || res.markedNodes > 0 || res.autoSwappedCount > 0) {
        await loadWorkspace();
        updateExportSummary();
      }
      return;
    }

    if (fmt === "proxy_lines") {
      const res = await invoke("export_proxy_lines", {
        accountIds: targets.map((a) => a.id),
        convertProxySellerToSocks5: Boolean(byId("exp-convert-socks5")?.checked),
        uniqueOnly: true,
        markProxyUsed: Boolean(byId("exp-proxy-mark-used")?.checked),
      });
      const markNote = res.markedHosts > 0 ? `（已标为 AGY 已用 ${res.markedHosts} 个 IP）` : "";
      if (mode === "copy") {
        await navigator.clipboard.writeText(res.text);
        fb.textContent = `✓ 已复制 ${res.count} 条去重代理连接串到剪贴板${markNote}。`;
        message(`已复制 ${res.count} 条代理连接串${markNote}。`);
      } else {
        downloadTextFile(res.text, res.filename, res.mime);
        fb.textContent = `✓ 已导出 ${res.count} 条代理连接串到 ${res.filename}${markNote}。`;
        message(`已导出 ${res.count} 条代理连接串${markNote}。`);
      }
      if (res.markedHosts > 0 || res.markedNodes > 0) {
        await loadWorkspace();
      }
      return;
    }

    const res = await invoke("export_accounts_bundle", {
      accountIds: targets.map((a) => a.id),
      format: fmt,
      includePassword: byId("exp-include-pwd").checked,
      includeTotp: byId("exp-include-totp").checked,
      includeRecovery: byId("exp-include-rec").checked,
      includeRt: byId("exp-include-rt").checked,
    });
    const rtNote = byId("exp-include-rt").checked
      ? `（含 RT ${res.rtCount} 条${res.missingRtCount ? `，无 RT ${res.missingRtCount} 条` : ""}）`
      : "（不含 RT）";
    if (mode === "copy") {
      await navigator.clipboard.writeText(res.text);
      fb.textContent = `✓ 已复制 ${res.count} 个账号到剪贴板${rtNote}。`;
      message(`已批量复制 ${res.count} 个账号信息${rtNote}。`);
    } else {
      downloadTextFile(res.text, res.filename, res.mime);
      fb.textContent = `✓ 已导出 ${res.count} 个账号到 ${res.filename}${rtNote}。`;
      message(`已批量导出 ${res.count} 个账号（${res.filename}）${rtNote}。`);
    }
  } catch (error) {
    fb.textContent = "导出失败：" + String(error.message || error);
    fb.classList.add("rt-error");
  } finally {
    updateExportSummary();
  }
}

// ---------------------------------------------------------------- 5sim 接码助手弹窗

const fivesimState = {
  balance: null,
  email: "",
  order: null,
  pollTimer: null,
  pollDeadline: 0,
  busy: false,
  consecutiveFailsByOp: new Map(),
};

function fivesimFeedback(text, isError = false) {
  const el = byId("fivesim-feedback");
  el.textContent = text;
  el.classList.toggle("rt-error", Boolean(isError));
}

function stopFiveSimPoll() {
  if (fivesimState.pollTimer) {
    clearInterval(fivesimState.pollTimer);
    fivesimState.pollTimer = null;
  }
}

function syncFiveSimComboText() {
  const c = byId("fs-country").value.trim() || "indonesia";
  const op = byId("fs-operator").value.trim() || "virtual66";
  const p = byId("fs-product").value.trim() || "google";
  byId("fs-current-combo").textContent = `${c} · ${op} · ${p}`;
}

function renderFiveSimOrder() {
  const card = byId("fs-order-card");
  const ord = fivesimState.order;
  if (!ord) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  byId("fs-order-meta").textContent = `订单 #${ord.id} · ${ord.country || ""} / ${ord.operator || ""} · $${Number(ord.price || 0).toFixed(4)}`;
  byId("fs-order-phone").textContent = ord.phone || "—";

  const statusPill = byId("fs-order-status");
  const codeEl = byId("fs-order-code");
  const copyCodeBtn = byId("fs-copy-code");
  const smsTextEl = byId("fs-sms-text");

  if (ord.code) {
    codeEl.textContent = formatCode(ord.code);
    copyCodeBtn.disabled = false;
    statusPill.textContent = ord.status === "FINISHED" ? "✓ 已完成" : "✓ 已收到验证码";
    statusPill.className = "pill positive";
  } else {
    codeEl.textContent = "--- ---";
    copyCodeBtn.disabled = true;
    if (ord.status === "CANCELED" || ord.status === "BANNED" || ord.status === "TIMEOUT") {
      statusPill.textContent = ord.status === "BANNED" ? "已拉黑退费" : (ord.status === "TIMEOUT" ? "已超时" : "已取消退费");
      statusPill.className = "pill warning";
    } else {
      const rem = fivesimState.pollDeadline > 0
        ? Math.max(0, Math.ceil((fivesimState.pollDeadline - Date.now()) / 1000))
        : 0;
      statusPill.textContent = rem > 0 ? `等待短信… ${rem}s` : "等待短信…";
      statusPill.className = "pill neutral";
    }
  }

  if (ord.smsText) {
    smsTextEl.hidden = false;
    smsTextEl.textContent = "短信原文：" + ord.smsText;
  } else {
    smsTextEl.hidden = true;
  }

  const ended = ["CANCELED", "BANNED", "FINISHED", "TIMEOUT"].includes(ord.status);
  byId("fs-cancel-btn").disabled = fivesimState.busy || ended || Boolean(ord.code);
  byId("fs-finish-btn").disabled = fivesimState.busy || ended || !ord.code;
  byId("fs-ban-rebuy-btn").disabled = fivesimState.busy;
  byId("fs-check-btn").disabled = fivesimState.busy || ended;
}

async function pollFiveSimOnce(manual = false) {
  const ord = fivesimState.order;
  if (!ord) {
    stopFiveSimPoll();
    return;
  }
  try {
    const res = await invoke("fivesim_check", { orderId: ord.id });
    fivesimState.order = { ...ord, ...res };
    if (res.code) {
      stopFiveSimPoll();
      const opKey = `${ord.country || ""}:${ord.operator || ""}`.toLowerCase();
      fivesimState.consecutiveFailsByOp.delete(opKey);
      renderFiveSimOrder();
      try { await navigator.clipboard.writeText(res.code); } catch { /* ignore */ }
      fivesimFeedback(`✓ 已收到 6 位验证码 ${res.code}（已自动复制到剪贴板），请直接粘贴到浏览器验证框！`);
      message(`5sim 已收到验证码 ${res.code}（已自动复制）。`);
      return;
    }
    if (["CANCELED", "BANNED", "FINISHED", "TIMEOUT"].includes(res.status)) {
      stopFiveSimPoll();
      renderFiveSimOrder();
      fivesimFeedback(`订单 #${ord.id} 状态已变更为 ${res.status}。`, res.status === "TIMEOUT");
      return;
    }
    if (fivesimState.pollDeadline > 0 && Date.now() >= fivesimState.pollDeadline) {
      stopFiveSimPoll();
      renderFiveSimOrder();
      fivesimFeedback(`订单 #${ord.id} 等待短信已超设定时长，可点「换号（拉黑退费重买）」或「取消退费」。`, true);
      return;
    }
    renderFiveSimOrder();
    if (manual) fivesimFeedback(`订单 #${ord.id} 尚未收到短信，正在继续自动轮询…`);
  } catch (error) {
    if (manual) fivesimFeedback(String(error.message || error), true);
  }
}

function startFiveSimPoll() {
  stopFiveSimPoll();
  const timeoutSec = Math.max(20, Number(byId("fs-timeout").value) || state.fivesim?.smsTimeoutSec || 90);
  fivesimState.pollDeadline = Date.now() + timeoutSec * 1000;
  renderFiveSimOrder();
  let tick = 0;
  fivesimState.pollTimer = setInterval(() => {
    tick += 1;
    renderFiveSimOrder();
    if (tick % 3 === 0) pollFiveSimOnce(false);
  }, 1000);
}

async function buyFiveSimNumber() {
  if (fivesimState.busy) return;
  fivesimState.busy = true;
  byId("fs-buy-btn").disabled = true;
  fivesimFeedback("正在向 5sim 申请号码…");
  try {
    const res = await invoke("fivesim_buy", {
      apiKey: byId("fs-api-key").value.trim(),
      country: byId("fs-country").value.trim(),
      operator: byId("fs-operator").value.trim(),
      product: byId("fs-product").value.trim(),
      maxPrice: Number(byId("fs-max-price").value) || 0,
    });
    fivesimState.order = { ...res, code: "", smsText: "" };
    try { await navigator.clipboard.writeText(res.phone); } catch { /* ignore */ }
    startFiveSimPoll();
    fivesimFeedback(`✓ 已买到号码 ${res.phone}（$${Number(res.price || 0).toFixed(4)}，已自动复制），请粘贴到页面发送短信，下方将自动轮询收码！`);
    message(`5sim 已取号 ${res.phone}（已自动复制）。`);
    refreshFiveSimBalanceSilent();
  } catch (error) {
    fivesimFeedback(String(error.message || error), true);
  } finally {
    fivesimState.busy = false;
    byId("fs-buy-btn").disabled = false;
    renderFiveSimOrder();
  }
}

async function banAndRebuyFiveSim() {
  if (fivesimState.busy) return;
  const old = fivesimState.order;
  fivesimState.busy = true;
  renderFiveSimOrder();
  stopFiveSimPoll();
  try {
    if (old && !["CANCELED", "BANNED", "FINISHED"].includes(old.status)) {
      const opKey = `${old.country || ""}:${old.operator || ""}`.toLowerCase();
      const failCount = (fivesimState.consecutiveFailsByOp.get(opKey) || 0) + 1;
      fivesimState.consecutiveFailsByOp.set(opKey, failCount);
      const useBan = failCount >= 3 && failCount % 3 === 0;
      if (useBan) {
        fivesimFeedback(`同运营商已连续失败 ${failCount} 次，正在对旧订单 #${old.id} 执行 ban 退费并重买…`);
        try {
          await invoke("fivesim_ban", { orderId: old.id });
        } catch {
          await invoke("fivesim_cancel", { orderId: old.id }).catch(() => {});
        }
      } else {
        fivesimFeedback(`正在对旧订单 #${old.id} 执行 cancel 退费（保护 5sim 信誉，第 ${failCount} 次）并重买…`);
        await invoke("fivesim_cancel", { orderId: old.id }).catch(() => {});
      }
    }
    fivesimState.busy = false;
    await buyFiveSimNumber();
  } catch (error) {
    fivesimState.busy = false;
    renderFiveSimOrder();
    fivesimFeedback(String(error.message || error), true);
  }
}

async function refreshFiveSimBalanceSilent() {
  const key = byId("fs-api-key").value.trim();
  if (!key && !state.fivesim?.hasApiKey) return;
  try {
    const prof = await invoke("fivesim_profile", { apiKey: key });
    fivesimState.balance = prof.balance;
    fivesimState.email = prof.email;
    const pillEl = byId("fs-balance-pill");
    pillEl.textContent = `余额 $${prof.balance.toFixed(4)}`;
    pillEl.className = prof.balance > 0 ? "pill positive" : "pill warning";
    const badge = byId("fivesim-badge");
    if (badge) badge.textContent = `$${prof.balance.toFixed(2)}`;
  } catch { /* ignore silent failure */ }
}

async function loadFiveSimPrices() {
  const btn = byId("fs-check-prices");
  btn.disabled = true;
  btn.textContent = "查询中…";
  fivesimFeedback("正在查询 5sim 实时库存与价格…");
  try {
    const country = byId("fs-country").value.trim() || "indonesia";
    const product = byId("fs-product").value.trim() || "google";
    const res = await invoke("fivesim_prices", { country, product });
    const box = byId("fs-prices-box");
    const list = byId("fs-prices-list");
    list.replaceChildren();
    box.hidden = false;
    const curOp = byId("fs-operator").value.trim().toLowerCase();
    const inStock = (res.operators || []).filter((o) => o.count > 0);
    byId("fs-prices-title").textContent = `${res.country} / ${res.product} 在库运营商共 ${inStock.length} 个（点击切换）`;
    if (inStock.length === 0) {
      list.append(node("span", "当前该国家/服务暂无库存，可换其他国家再查。", "cell-secondary"));
    } else {
      for (const op of inStock.slice(0, 18)) {
        const rateTxt = op.rate ? ` · ${op.rate}%` : "";
        const chip = button(
          `${op.operator} · $${op.cost} · 余${op.count}${rateTxt}`,
          "fs-op-chip" + (op.operator.toLowerCase() === curOp ? " is-active" : ""),
          () => {
            byId("fs-operator").value = op.operator;
            syncFiveSimComboText();
            for (const c of list.querySelectorAll(".fs-op-chip")) c.classList.remove("is-active");
            chip.classList.add("is-active");
            fivesimFeedback(`已切换运营商为 ${op.operator}（$${op.cost} · 余 ${op.count}），点「保存 5sim 配置」可设为默认。`);
          },
        );
        list.append(chip);
      }
    }
    const v66 = inStock.find((o) => o.operator.toLowerCase() === curOp);
    fivesimFeedback(v66
      ? `✓ 当前运营商 ${v66.operator} 有货：$${v66.cost} · 余 ${v66.count} 个${v66.rate ? ` · 成功率 ${v66.rate}%` : ""}。`
      : `查询完成，共 ${inStock.length} 个在库运营商（当前所选 ${curOp || "未填"} 暂无库存，可点击上方有货运营商切换）。`);
  } catch (error) {
    fivesimFeedback(String(error.message || error), true);
  } finally {
    btn.disabled = false;
    btn.textContent = "查当前库存/价格";
  }
}

async function openFiveSimDialog() {
  fivesimFeedback("");
  try {
    state.fivesim = await invoke("fivesim_get_config");
  } catch { /* use cached */ }
  const cfg = state.fivesim || {};
  byId("fs-api-key").value = "";
  byId("fs-api-key").type = "password";
  byId("fs-toggle-key").textContent = "显示";
  byId("fs-api-key").placeholder = cfg.hasApiKey
    ? `已 DPAPI 加密保存（${cfg.maskedApiKey}），留空保持不变`
    : "粘贴 5sim 个人中心 API Key";
  byId("fs-country").value = cfg.country || "indonesia";
  byId("fs-operator").value = cfg.operator || "virtual66";
  byId("fs-product").value = cfg.product || "google";
  byId("fs-max-price").value = cfg.maxPrice || 0;
  byId("fs-timeout").value = cfg.smsTimeoutSec || 90;
  syncFiveSimComboText();
  renderFiveSimOrder();
  if (!fivesimDialog.open) fivesimDialog.showModal();
  if (cfg.hasApiKey) refreshFiveSimBalanceSilent();
}

// ---------------------------------------------------------------- v0.10.0 单号复制代理 / 轻量刷新额度 / 自动刷额 / 家庭组探测与分配 / 封号清理

async function copyRowProxy(account, btnEl) {
  if (btnEl) btnEl.disabled = true;
  try {
    const res = await invoke("account_copy_proxy", { accountId: account.id });
    await navigator.clipboard.writeText(res.value);
    if (btnEl) {
      btnEl.classList.add("is-copied");
      const origChildren = [...btnEl.childNodes];
      btnEl.textContent = "✓";
      clearTimeout(btnEl._copiedTimer);
      btnEl._copiedTimer = setTimeout(() => {
        btnEl.classList.remove("is-copied");
        btnEl.replaceChildren(...origChildren);
      }, 1400);
    }
    message(`已复制 ${account.email} 的代理连接串${res.convertedToSocks5 ? "（SOCKS5 :50101）" : ""}。`);
  } catch (error) {
    message(String(error.message || error), true);
  } finally {
    if (btnEl) btnEl.disabled = false;
  }
}

async function quickRefreshAccountQuota(account) {
  if (!account || state.refreshingQuota.has(account.id)) return;
  state.refreshingQuota.add(account.id);
  render();
  try {
    const res = await invoke("rt_quota_quick", { accountId: account.id });
    await loadWorkspace();
    const count = res.written?.length || 0;
    message(`✓ ${account.email} 额度已刷新（同步 ${count} 组，0 Token 轻量探测）。`);
  } catch (error) {
    message(`${account.email} 刷新额度失败：` + String(error.message || error), true);
  } finally {
    state.refreshingQuota.delete(account.id);
    render();
  }
}

function renderAutoQuotaUi() {
  const pillBtn = byId("auto-quota-toggle-btn");
  const nowBtn = byId("auto-quota-now-btn");
  if (!pillBtn) return;
  pillBtn.classList.toggle("is-paused", !autoQuotaUi.enabled && !autoQuotaUi.running);
  pillBtn.classList.toggle("is-running", Boolean(autoQuotaUi.running));
  if (nowBtn) {
    nowBtn.classList.toggle("is-spinning", Boolean(autoQuotaUi.running));
    nowBtn.disabled = Boolean(autoQuotaUi.running);
  }
  if (autoQuotaUi.running) {
    pillBtn.textContent = `⟳ 正在刷额 (${autoQuotaUi.currentDone}/${autoQuotaUi.currentTotal})`;
    return;
  }
  if (!autoQuotaUi.enabled) {
    pillBtn.textContent = `⏸ 自动刷额已暂停 (${autoQuotaUi.intervalMin}m)`;
    return;
  }
  let nextHint = "";
  if (autoQuotaUi.nextRunAt) {
    const dt = new Date(autoQuotaUi.nextRunAt);
    if (!Number.isNaN(dt.getTime())) {
      const hh = String(dt.getHours()).padStart(2, "0");
      const mm = String(dt.getMinutes()).padStart(2, "0");
      nextHint = ` · 下次 ${hh}:${mm}`;
    }
  }
  pillBtn.textContent = `⟳ 自动刷额 ${autoQuotaUi.intervalMin}m${nextHint}`;
}

async function probeFamilyGroupForAccount(account) {
  if (!account || state.probingFamily.has(account.id)) return;
  state.probingFamily.add(account.id);
  render();
  message(`正在后台屏外探测 ${account.email} 的 Google 家庭组成员列表（约 4–8 秒）…`);
  try {
    const res = await invoke("probe_family_group", { accountId: account.id });
    if (!res.hasFamilyGroup || !res.members || res.members.length === 0) {
      message(`${account.email} 当前未加入或未创建任何 Google 家庭组。`);
      return;
    }
    openFamilyProbeDialog(res);
  } catch (error) {
    message(`${account.email} 探测家庭组失败：` + String(error.message || error), true);
  } finally {
    state.probingFamily.delete(account.id);
    render();
  }
}

function openFamilyProbeDialog(probeRes) {
  lastFamilyProbe = probeRes;
  const fb = byId("fp-probe-feedback");
  fb.textContent = "";
  fb.classList.remove("rt-error");

  const matchedCount = (probeRes.members || []).filter((m) => m.matchedAccountId).length;
  const totalCount = (probeRes.members || []).length;
  const remText = probeRes.remainingSlots != null ? `剩余 ${probeRes.remainingSlots} 空位` : `最多 6 席`;
  const planText = probeRes.sharedPlan ? ` · 共享方案：${probeRes.sharedPlan}` : "";
  const storeText = probeRes.storageSummary ? ` · ${probeRes.storageSummary}` : "";

  const metaEl = byId("fp-probe-meta");
  metaEl.replaceChildren();
  metaEl.append(
    node("span", `共检测到 ${totalCount} 名家庭成员（工作台命中 ${matchedCount} 个）· ${remText}${planText}${storeText}`, "rt-value"),
    node("span", `组 ID: ${probeRes.familyGroupId}`, "cell-secondary mono-small"),
  );

  byId("fp-probe-group-name").value = probeRes.suggestedGroupName || probeRes.familyGroupId || "Google 家庭组";

  const listEl = byId("fp-probe-list");
  listEl.replaceChildren();
  for (const m of probeRes.members || []) {
    const matched = Boolean(m.matchedAccountId);
    const row = node("div", "", "fp-probe-item" + (matched ? "" : " is-unmatched"));
    const left = node("div", "", "fp-probe-left");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = matched; // 默认全部工作台内命中账号勾选拉入
    cb.disabled = !matched;
    cb.dataset.accountId = m.matchedAccountId || "";
    cb.dataset.role = m.role || "member";
    const info = node("div", "", "fp-probe-info");
    const roleTag = m.role === "manager" ? "👑 管理员" : "成员";
    const titleStr = `${m.email || "(未读到邮箱)"} · ${m.name || ""} (${roleTag})`;
    info.append(node("span", titleStr, "fp-probe-email"));
    if (matched) {
      const curNote = m.currentFamilyGroupId
        ? `当前所在组：${m.currentFamilyGroupName || m.currentFamilyGroupId}`
        : "当前未分组 · 将拉入此家庭组";
      info.append(node("span", curNote, "cell-secondary"));
    } else {
      info.append(node("span", "工作台未收录该邮箱（仅作完整成员名单展示）", "cell-secondary"));
    }
    left.append(cb, info);

    const ctrls = node("div", "", "fp-probe-controls");
    const roleSel = document.createElement("select");
    roleSel.className = "fp-item-role";
    roleSel.disabled = !matched;
    const oMgr = node("option", "👑 管理员"); oMgr.value = "manager";
    const oMem = node("option", "成员"); oMem.value = "member";
    roleSel.append(oMgr, oMem);
    roleSel.value = m.role === "manager" ? "manager" : "member";

    const slotSel = document.createElement("select");
    slotSel.className = "fp-item-slot";
    slotSel.disabled = !matched;
    for (let s = 1; s <= 6; s++) {
      const opt = node("option", `${s} 号位`);
      opt.value = String(s);
      slotSel.append(opt);
    }
    slotSel.value = String(m.suggestedSlot >= 1 && m.suggestedSlot <= 6 ? m.suggestedSlot : 1);

    ctrls.append(roleSel, slotSel);
    row.append(left, ctrls);
    listEl.append(row);
  }

  byId("fp-probe-apply").disabled = matchedCount === 0;
  if (!familyProbeDialog.open) familyProbeDialog.showModal();
}

function getDistinctFamilyGroups() {
  const map = new Map();
  for (const acc of state.accounts) {
    if (!acc.familyGroupId) continue;
    if (!map.has(acc.familyGroupId)) {
      map.set(acc.familyGroupId, {
        id: acc.familyGroupId,
        name: acc.familyGroupName || acc.familyGroupId,
        count: 0,
        usedSlots: new Set(),
      });
    }
    const g = map.get(acc.familyGroupId);
    g.count += 1;
    if (acc.familySlot) g.usedSlots.add(Number(acc.familySlot));
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
}

function syncFamilyAssignUi() {
  const val = byId("fa-group-select").value;
  byId("fa-new-name-wrap").hidden = val !== "__new__";
  byId("fa-role-wrap").hidden = val === "__remove__";
  byId("fa-slot-wrap").hidden = val === "__remove__";
}

function openFamilyAssignDialog(accountIds, preferredGroupId = "") {
  const ids = [...new Set((accountIds || []).filter(Boolean))];
  if (ids.length === 0) {
    message("请先勾选要分配家庭组的账号。", true);
    return;
  }
  familyAssignTargetIds = ids;
  byId("fa-subtitle").textContent = `已选 ${ids.length} 个账号：可移入已有家庭组、手动新建家庭组，或移出当前分组。`;
  byId("fa-feedback").textContent = "";
  byId("fa-feedback").classList.remove("rt-error");

  const sel = byId("fa-group-select");
  sel.replaceChildren();
  const groups = getDistinctFamilyGroups();
  for (const g of groups) {
    const opt = node("option", `👨‍👩‍👧 ${g.name}（${g.count}/6 席位）`);
    opt.value = g.id;
    sel.append(opt);
  }
  const newOpt = node("option", "＋ 新建家庭组…"); newOpt.value = "__new__";
  const rmOpt = node("option", "移出家庭组（设为未分组）"); rmOpt.value = "__remove__";
  sel.append(newOpt, rmOpt);

  if (preferredGroupId && groups.some((g) => g.id === preferredGroupId)) {
    sel.value = preferredGroupId;
  } else if (groups.length > 0) {
    sel.value = groups[0].id;
  } else {
    sel.value = "__new__";
  }
  byId("fa-new-name").value = "";
  byId("fa-role").value = "member";
  byId("fa-start-slot").value = "0";
  syncFamilyAssignUi();
  if (!familyAssignDialog.open) familyAssignDialog.showModal();
}

function openCleanBannedDialog() {
  const banned = state.accounts.filter((a) => a.antigravityState === "restricted");
  const fb = byId("cb-feedback");
  fb.textContent = "";
  fb.classList.remove("rt-error");
  if (banned.length === 0) {
    message("当前没有检测到已封号/停用的账号。");
    return;
  }
  const listEl = byId("cb-list");
  listEl.replaceChildren();
  for (const acc of banned) {
    const rtSum = rtPanel.getSummary(acc.id);
    const row = node("div", "", "cb-row");
    row.append(
      node("span", acc.email, "cb-email"),
      node("span", (rtSum?.lastError || "已封号/停用").slice(0, 60), "cb-reason"),
    );
    listEl.append(row);
  }
  byId("cb-confirm").textContent = `确认清理全部 ${banned.length} 个已封号`;
  byId("cb-confirm").disabled = false;
  if (!cleanBannedDialog.open) cleanBannedDialog.showModal();
}

// ---------------------------------------------------------------- 事件绑定

for (const item of document.querySelectorAll(".nav-item")) {
  item.addEventListener("click", () => setView(item.dataset.view));
}
for (const card of document.querySelectorAll(".bento-card[data-kpi-view]")) {
  card.addEventListener("click", (ev) => {
    if (ev.target.closest("#clean-banned-button")) return;
    setView(card.dataset.kpiView || "all");
  });
  card.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      setView(card.dataset.kpiView || "all");
    }
  });
}
function applySidebarCollapsedUi() {
  const ws = byId("workspace-root");
  const expandBtn = byId("sidebar-expand-btn");
  if (ws) ws.classList.toggle("is-sidebar-collapsed", Boolean(state.sidebarCollapsed));
  if (expandBtn) expandBtn.hidden = !state.sidebarCollapsed;
}
function toggleSidebarCollapsed() {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  try { localStorage.setItem("caw.sidebarCollapsed", state.sidebarCollapsed ? "1" : "0"); } catch { /* ignore */ }
  applySidebarCollapsedUi();
}
byId("sidebar-collapse-btn")?.addEventListener("click", toggleSidebarCollapsed);
byId("sidebar-expand-btn")?.addEventListener("click", toggleSidebarCollapsed);
byId("group-search-input")?.addEventListener("input", (event) => {
  state.groupSearch = event.target.value;
  renderNavigation();
});
applySidebarCollapsedUi();
const autoFloatToggle = byId("auto-floating-toggle");
autoFloatToggle.checked = state.autoFloating;
autoFloatToggle.addEventListener("change", () => {
  state.autoFloating = autoFloatToggle.checked;
  try { localStorage.setItem("caw.autoFloating", state.autoFloating ? "1" : "0"); } catch { /* ignore */ }
  invoke("settings_save", { ...state.settings, autoFloating: state.autoFloating }).then((saved) => {
    state.settings = saved;
  }).catch(() => {});
});
const autoFillToggle = byId("auto-fill-toggle");
autoFillToggle.checked = state.autoFill;
autoFillToggle.addEventListener("change", () => {
  state.autoFill = autoFillToggle.checked;
  try { localStorage.setItem("caw.autoFill", state.autoFill ? "1" : "0"); } catch { /* ignore */ }
  invoke("settings_save", { ...state.settings, autoFill: state.autoFill }).then((saved) => {
    state.settings = saved;
  }).catch(() => {});
});
let searchDebounceTimer = null;
byId("search").addEventListener("input", (event) => {
  const val = event.target.value;
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  if (!val) {
    state.query = "";
    state.page = 1;
    render();
    return;
  }
  searchDebounceTimer = setTimeout(() => {
    state.query = val;
    state.page = 1;
    render();
  }, 150);
});
byId("region-filter").addEventListener("change", (event) => {
  state.region = event.target.value;
  state.page = 1;
  render();
});
byId("status-filter").addEventListener("change", (event) => {
  state.statusFilter = event.target.value;
  state.page = 1;
  render();
});
byId("payment-filter")?.addEventListener("change", (event) => {
  state.paymentFilter = event.target.value;
  state.page = 1;
  render();
});
byId("subscription-filter").addEventListener("change", (event) => {
  state.subscriptionFilter = event.target.value;
  state.page = 1;
  render();
});
byId("family-role-filter")?.addEventListener("change", (event) => {
  state.familyRoleFilter = event.target.value;
  state.page = 1;
  render();
});
byId("custom-group-filter")?.addEventListener("change", (event) => {
  state.customGroupFilter = event.target.value;
  state.page = 1;
  render();
});
byId("tag-filter").addEventListener("change", (event) => {
  state.tagFilter = event.target.value;
  state.page = 1;
  render();
});
byId("reset-filters-btn")?.addEventListener("click", clearFilters);
for (const mBtn of document.querySelectorAll(".mode-switch-btn")) {
  mBtn.addEventListener("click", () => setClassificationMode(mBtn.dataset.clsMode, true));
}
byId("notes-only-filter").addEventListener("change", (event) => {
  state.notesOnly = event.target.checked;
  state.page = 1;
  render();
});
byId("family-view-toggle").addEventListener("click", () => {
  state.familyView = !state.familyView;
  state.page = 1;
  render();
});
byId("scan-blockers-btn").addEventListener("click", async () => {
  const btn = byId("scan-blockers-btn");
  const titleEl = btn.querySelector(".di-title") || btn;
  const orig = titleEl.textContent;
  btn.disabled = true;
  titleEl.textContent = "扫描中…";
  try {
    const args = state.selected.size > 0 ? { accountIds: [...state.selected] } : {};
    const res = await invoke("scan_verify_blockers", args);
    await loadWorkspace();
    const { noDowngrade = 0, face = 0, birthday = 0 } = res.addedCounts || {};
    const totalAdded = noDowngrade + face + birthday;
    if (totalAdded > 0) {
      const parts = [];
      if (noDowngrade) parts.push(`无法降级 +${noDowngrade}`);
      if (face) parts.push(`需人脸 +${face}`);
      if (birthday) parts.push(`缺生日 +${birthday}`);
      message(`🔍 已离线扫描 ${res.scanned} 个账号：新标记 ${res.updatedAccounts} 个（${parts.join(" · ")}）。`);
    } else {
      message(`🔍 已离线扫描 ${res.scanned} 个账号，未发现新的验证卡点（已有标记保持不变）。`);
    }
  } catch (err) {
    message("扫描验证卡点失败：" + String(err.message || err), true);
  } finally {
    btn.disabled = false;
    titleEl.textContent = orig;
  }
});
byId("clean-banned-button").addEventListener("click", openCleanBannedDialog);
byId("auto-quota-toggle-btn").addEventListener("click", async () => {
  try {
    const next = await invoke("auto_quota_toggle", { enabled: !autoQuotaUi.enabled });
    Object.assign(autoQuotaUi, next);
    renderAutoQuotaUi();
    message(next.enabled ? `已恢复每 ${next.intervalMin} 分钟自动刷新额度。` : "已暂停自动定时刷新额度。");
  } catch (err) {
    message(String(err.message || err), true);
  }
});
byId("auto-quota-now-btn").addEventListener("click", async () => {
  try {
    message("正在对全部可用 RT 账号执行轻量额度刷新（0 Token）…");
    const res = await invoke("auto_quota_run_now");
    Object.assign(autoQuotaUi, res);
    renderAutoQuotaUi();
    await loadWorkspace();
    message(`✓ 轻量刷新完成：成功 ${res.lastOkCount} 个${res.lastFailCount ? `，失败 ${res.lastFailCount} 个` : ""}。`);
  } catch (err) {
    message("全量刷新额度失败：" + String(err.message || err), true);
  }
});
byId("expiry-filter").addEventListener("change", (event) => {
  state.expiry = event.target.value;
  state.page = 1;
  render();
});
byId("sort-select").value = state.sort;
byId("sort-select").addEventListener("change", (event) => {
  state.sort = event.target.value;
  state.page = 1;
  try { localStorage.setItem("caw.sort", state.sort); } catch { /* ignore */ }
  syncSortHeaderIndicators();
  render();
});
byId("select-all-rows").addEventListener("change", (event) => {
  const checked = event.target.checked;
  const pageList = state.lastPageSlice?.length ? state.lastPageSlice : filteredAccounts();
  for (const acc of pageList) {
    if (checked) state.selected.add(acc.id);
    else state.selected.delete(acc.id);
  }
  if (state.familyView) render();
  else {
    syncVisibleRowCheckboxes();
    updateBatchSelectBar(state.lastFiltered, pageList);
  }
});
byId("sel-select-all-filtered")?.addEventListener("click", () => {
  const allList = state.lastFiltered?.length ? state.lastFiltered : filteredAccounts();
  for (const acc of allList) state.selected.add(acc.id);
  if (state.familyView) render();
  else {
    syncVisibleRowCheckboxes();
    updateBatchSelectBar(allList, state.lastPageSlice);
  }
  message(`已全选当前筛选结果的全部 ${allList.length} 个账号。`);
});
function goToPage(nextPage) {
  const totalPages = Math.max(1, Number(byId("pg-total")?.textContent) || 1);
  const clamped = Math.min(totalPages, Math.max(1, Math.floor(Number(nextPage) || 1)));
  if (clamped === state.page) return;
  state.page = clamped;
  render();
  const scroller = byId("table-scroll");
  if (scroller) scroller.scrollTop = 0;
}
byId("pg-size")?.addEventListener("change", (event) => {
  const v = Number(event.target.value);
  state.pageSize = [0, 50, 100, 200, 500].includes(v) ? v : 100;
  state.page = 1;
  try { localStorage.setItem("caw.pageSize", String(state.pageSize)); } catch { /* ignore */ }
  render();
  const scroller = byId("table-scroll");
  if (scroller) scroller.scrollTop = 0;
});
byId("pg-first")?.addEventListener("click", () => goToPage(1));
byId("pg-prev")?.addEventListener("click", () => goToPage(state.page - 1));
byId("pg-next")?.addEventListener("click", () => goToPage(state.page + 1));
byId("pg-last")?.addEventListener("click", () => goToPage(Number(byId("pg-total")?.textContent) || 1));
byId("pg-jump")?.addEventListener("change", (event) => goToPage(event.target.value));
byId("pg-jump")?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    goToPage(event.target.value);
  }
});
byId("sel-batch-auto-oauth").addEventListener("click", () => openAutoOAuthDialog("selected_unauth", { mode: "oauth" }));
byId("sel-batch-auto-login")?.addEventListener("click", () => openAutoLoginDialog(null, "", "selected_all"));
byId("sel-assign-group")?.addEventListener("click", () => openCustomGroupDialog({ mode: "assign", accountIds: [...state.selected] }));
byId("sel-assign-family").addEventListener("click", () => openFamilyAssignDialog([...state.selected]));
byId("sel-assign-proxy").addEventListener("click", openProxyPoolDialog);
byId("sel-unbind-proxy")?.addEventListener("click", async () => {
  const ids = [...state.selected];
  if (ids.length === 0) return;
  try {
    const res = await invoke("proxy_pool_reclaim_apply", { accountIds: ids, fallbackMode: "system" });
    if (res.unbound === 0) {
      message("已勾选账号当前均未绑定独立代理。");
      return;
    }
    await loadWorkspace();
    message(`♻ 已解绑 ${res.unbound} 个账号的独立代理（平均节点负载 ${res.loadBefore.avgLoad} → ${res.loadAfter.avgLoad}）。`, { tone: "ok" });
  } catch (err) {
    message(String(err.message || err), true);
  }
});
byId("sel-batch-settings").addEventListener("click", openSettingsDialog);
byId("sel-batch-check").addEventListener("click", () => rtPanel.openBatch({ scope: "selected", mode: "check" }));
byId("sel-batch-probe").addEventListener("click", () => openBatchProbeDialog("selected"));
byId("sel-batch-export").addEventListener("click", () => openExportDialog("selected"));
byId("sel-batch-delete")?.addEventListener("click", openBatchDeleteDialog);
byId("sel-clear").addEventListener("click", () => {
  state.selected.clear();
  if (state.familyView) render();
  else {
    syncVisibleRowCheckboxes();
    updateBatchSelectBar(state.lastFiltered, state.lastPageSlice);
  }
});
byId("new-custom-group-btn")?.addEventListener("click", () => openCustomGroupDialog({ mode: "create" }));
byId("bd-close")?.addEventListener("click", () => batchDeleteDialog.close());
byId("bd-cancel")?.addEventListener("click", () => batchDeleteDialog.close());
byId("bd-confirm")?.addEventListener("click", runBatchDelete);
byId("cg-close")?.addEventListener("click", () => customGroupDialog.close());
byId("cg-cancel")?.addEventListener("click", () => customGroupDialog.close());
byId("custom-group-form")?.addEventListener("submit", runCustomGroupSubmit);
byId("cg-remove-from-group")?.addEventListener("click", async () => {
  const fb = byId("cg-feedback");
  try {
    const res = await invoke("custom_group_assign", {
      accountIds: customGroupModalState.accountIds,
      groupName: "",
    });
    await loadWorkspace();
    customGroupDialog.close();
    message(`✓ 已将 ${res.total} 个账号移出分组（设为未分组）。`);
  } catch (err) {
    fb.textContent = String(err.message || err);
    fb.classList.add("rt-error");
  }
});
byId("fivesim-button").addEventListener("click", openFiveSimDialog);
byId("proxy-pool-button").addEventListener("click", openProxyPoolDialog);
byId("settings-button").addEventListener("click", openSettingsDialog);
byId("empty-action").addEventListener("click", () => {
  if (state.accounts.length === 0) openImportDialog("cards");
  else clearFilters();
});
byId("add-button").addEventListener("click", () => editAccount(null));
byId("batch-auto-oauth-button").addEventListener("click", () => openAutoOAuthDialog("", { mode: "oauth" }));
byId("batch-auto-login-button")?.addEventListener("click", () => openAutoLoginDialog());
byId("batch-rt-button").addEventListener("click", () => rtPanel.openBatch());
byId("batch-probe-button")?.addEventListener("click", () => openBatchProbeDialog());

// 侧栏 8 色主题快选 + 设置弹窗自定义主色事件
for (const swBtn of document.querySelectorAll(".theme-swatch-btn")) {
  swBtn.addEventListener("click", () => setTheme(swBtn.dataset.themeId, "", true));
}
byId("set-custom-accent")?.addEventListener("input", (event) => {
  setTheme(state.theme, event.target.value, true);
});
byId("set-reset-accent")?.addEventListener("click", () => {
  setTheme(state.theme, "", true);
});

// 批量测地区 / 付款资料 / 家庭组弹窗事件
byId("bp-scope")?.addEventListener("change", updateBatchProbePreview);
byId("bp-include-profile")?.addEventListener("change", updateBatchProbePreview);
byId("bp-include-family")?.addEventListener("change", updateBatchProbePreview);
byId("bp-close")?.addEventListener("click", () => batchProbeDialog.close());
byId("bp-done")?.addEventListener("click", () => batchProbeDialog.close());
byId("bp-stop")?.addEventListener("click", () => {
  batchProbeAbort = true;
  const stopBtn = byId("bp-stop");
  if (stopBtn) stopBtn.disabled = true;
  byId("bp-feedback").textContent = "正在等待当前账号探测完成后停止…";
});
byId("bp-start")?.addEventListener("click", runBatchProbe);
byId("close-dialog").addEventListener("click", () => accountDialog.close());
byId("cancel-account").addEventListener("click", () => accountDialog.close());
accountDialog.addEventListener("close", () => {
  stopTotpTimer();
  state.editing = null;
});
byId("import-button").addEventListener("click", () => openImportDialog("cards"));
byId("import-usage-button").addEventListener("click", () => byId("usage-csv-file").click());
byId("import-rt-button").addEventListener("click", () => rtPanel.open(null));
byId("csv-file").addEventListener("change", importFile);
byId("usage-csv-file").addEventListener("change", importFile);

// 导入弹窗事件
for (const tabBtn of document.querySelectorAll(".import-tab")) {
  tabBtn.addEventListener("click", () => switchImportTab(tabBtn.dataset.importTab));
}
byId("import-close").addEventListener("click", () => importDialog.close());
byId("import-cancel").addEventListener("click", () => importDialog.close());
byId("cards-paste").addEventListener("input", updateCardsPreview);
byId("cards-file-btn").addEventListener("click", () => byId("cards-file").click());
byId("cards-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("文件超过 10 MB，请拆分后导入。");
    const contents = decodeCsv(await file.arrayBuffer());
    byId("cards-paste").value = contents;
    updateCardsPreview();
    byId("import-feedback").textContent = `已加载文件 ${file.name}，确认无误后点击「开始导入」。`;
    byId("import-feedback").classList.remove("rt-error");
  } catch (error) {
    byId("import-feedback").textContent = String(error.message || error);
    byId("import-feedback").classList.add("rt-error");
  }
});
byId("cards-import-run").addEventListener("click", runBatchCardsImport);
byId("cards-auto-login-imported")?.addEventListener("click", () => {
  const ids = lastImportedAccounts.map((a) => a.id).filter(Boolean);
  if (ids.length === 0) return;
  importDialog.close();
  openAutoLoginDialog(ids, `刚导入的 ${ids.length} 个账号`);
});
byId("cards-launch-oauth-first").addEventListener("click", () => {
  const first = lastImportedAccounts[0];
  if (!first) return;
  importDialog.close();
  rtPanel.quickAuth(first, true, state.autoFill);
});
byId("cards-open-float-first").addEventListener("click", () => {
  const first = lastImportedAccounts[0];
  if (!first) return;
  importDialog.close();
  openFloatingFor(first.id);
});
byId("csv-choose-btn").addEventListener("click", () => byId("csv-file").click());
byId("csv-template-btn").addEventListener("click", () => downloadTemplate(false));
byId("verify-antigravity-from-detail").addEventListener("click", () => {
  if (!state.editing) return;
  const target = state.editing;
  accountDialog.close();
  verifyAntigravity(target);
});
byId("probe-family-from-detail").addEventListener("click", () => {
  if (!state.editing) return;
  const target = state.editing;
  accountDialog.close();
  probeFamilyGroupForAccount(target);
});
byId("copy-proxy-from-detail").addEventListener("click", () => {
  if (!state.editing) return;
  copyRowProxy(state.editing, byId("copy-proxy-from-detail"));
});
byId("test-fingerprint-from-detail").addEventListener("click", async () => {
  if (!state.editing) return;
  const target = state.editing;
  accountDialog.close();
  try {
    await invoke("open_fingerprint_check", { id: target.id });
    message(`已在 ${target.email} 的独立浏览器打开 BrowserScan 指纹检测页。`);
  } catch (err) {
    message(String(err.message || err), true);
  }
});
byId("open-fivesim-from-detail").addEventListener("click", () => {
  accountDialog.close();
  openFiveSimDialog();
});
byId("detail-age-open-btn").addEventListener("click", () => {
  if (!state.editing) return;
  const target = state.editing;
  const isBday = target.ageStatus === "needs_birthday" || (target.tags || []).includes("缺生日");
  accountDialog.close();
  openAccountUrl(target, isBday ? BIRTHDAY_URL : AGE_VERIFY_URL, isBday ? "Google 出生日期设置页" : "Google 年龄验证页");
});
byId("detail-payment-open-btn")?.addEventListener("click", () => {
  if (!state.editing) return;
  const target = state.editing;
  accountDialog.close();
  openAccountUrl(target, PAYMENTS_SETTINGS_URL, "Google 付款资料页");
});

function renderDetailPaymentInfoBox(res) {
  const box = byId("detail-payment-info-box");
  if (!box) return;
  box.replaceChildren();
  const addKv = (label, value, full = false) => {
    const wrap = node("div", "", "detail-payment-kv" + (full ? " full" : ""));
    wrap.append(node("span", label), node("strong", value || "—"));
    box.append(wrap);
  };
  if (!res || !res.signedIn) {
    addKv("状态", res?.reauthReason || "该账号独立浏览器尚未登录 Google。", true);
    box.hidden = false;
    return;
  }
  if (res.paymentProfileStatus === "no_profile") {
    addKv("检测结果", "无付款资料（已直接重定向至付款中心注册页）", true);
    box.hidden = false;
    return;
  }
  addKv("付款资料 ID", res.profileId || (res.reauthStatus === "rejected" ? "重验被拒（仅读取钱包摘要）" : "未读取到"));
  addKv("付款国家 / 地区", res.country || "未读取到");
  if (res.accountType) addKv("账号类型", res.accountType);
  if (res.name) addKv("资料姓名", res.name);
  if (res.address) addKv("账单地址", res.address, true);
  addKv(
    "已保存付款方式",
    Array.isArray(res.paymentMethods) && res.paymentMethods.length > 0
      ? res.paymentMethods.join(" · ")
      : "未检测到已保存银行卡",
    true,
  );
  addKv(
    "订阅摘要",
    Array.isArray(res.subscriptions) && res.subscriptions.length > 0
      ? res.subscriptions.join(" · ")
      : "未检测到付费续订项",
    true,
  );
  if (res.reauthStatus && res.reauthStatus !== "not_needed" && res.reauthStatus !== "passed") {
    addKv("重验提示", res.reauthReason || res.reauthStatus, true);
  }
  box.hidden = false;
}

byId("detail-payment-details-btn")?.addEventListener("click", async () => {
  if (!state.editing) return;
  const target = state.editing;
  const btn = byId("detail-payment-details-btn");
  const payNote = byId("detail-payment-note");
  const payBadge = byId("detail-payment-badge");
  const payCloseBtn = byId("detail-payment-close-btn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "读取中…";
  }
  if (payNote) payNote.textContent = "正在屏外进入付款设置页并自动过重验读取详情…";
  try {
    const res = await invoke("probe_payment_details", { accountId: target.id });
    renderDetailPaymentInfoBox(res);
    await loadWorkspace();
    const fresh = state.accounts.find((a) => a.id === target.id);
    if (fresh && state.editing && state.editing.id === fresh.id) {
      state.editing = fresh;
    }
    if (payBadge && payNote) {
      if (res.paymentProfileStatus === "has_profile") {
        payBadge.textContent = "已有付款资料";
        payBadge.className = "chip chip-pay-has";
        payNote.textContent = res.profileId
          ? `已读取详情（ID ${res.profileId}${res.country ? " · " + res.country : ""}）`
          : "已确认存在付款资料（详见下方摘要）";
        if (payCloseBtn) payCloseBtn.hidden = false;
      } else if (res.paymentProfileStatus === "no_profile") {
        payBadge.textContent = "无付款资料";
        payBadge.className = "chip chip-pay-none";
        payNote.textContent = "已确认该账号无付款资料";
        if (payCloseBtn) payCloseBtn.hidden = true;
      } else {
        payNote.textContent = res.reauthReason || "付款资料状态未确认，请打开付款资料页查看";
      }
    }
  } catch (error) {
    if (payNote) payNote.textContent = "读取付款详情失败：" + String(error.message || error);
    message(`${target.email} 读取付款详情失败：` + String(error.message || error), true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "读付款详情";
    }
  }
});

byId("detail-payment-close-btn")?.addEventListener("click", async () => {
  if (!state.editing) return;
  const target = state.editing;
  const ok = window.confirm(
    `确认永久关闭 ${target.email} 的 Google Payments 付款资料吗？\n\n`
    + "关闭操作不可撤销（如有 Google Play 免费试用将立即失效；若存在活跃订阅或未结余额，Google 会自动阻止关闭）。",
  );
  if (!ok) return;

  const btn = byId("detail-payment-close-btn");
  const payNote = byId("detail-payment-note");
  const payBadge = byId("detail-payment-badge");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "正在关闭…";
  }
  if (payNote) payNote.textContent = "正在屏外自动重验并关闭付款资料（约 15–30 秒）…";
  try {
    const res = await invoke("close_payment_profile", { accountId: target.id });
    await loadWorkspace();
    const fresh = state.accounts.find((a) => a.id === target.id);
    if (fresh && state.editing && state.editing.id === fresh.id) {
      state.editing = fresh;
    }
    if (res.ok) {
      if (payBadge) {
        payBadge.textContent = "无付款资料";
        payBadge.className = "chip chip-pay-none";
      }
      if (payNote) payNote.textContent = res.message || "已成功关闭 Google 付款资料。";
      if (btn) btn.hidden = true;
      message(`✓ ${target.email}：${res.message || "已关闭付款资料"}`);
    } else {
      if (payNote) payNote.textContent = res.message || "未能完成关闭";
      message(`${target.email} 关闭付款资料未完成：${res.message || res.status}`, true);
    }
  } catch (error) {
    if (payNote) payNote.textContent = "关闭失败：" + String(error.message || error);
    message(`${target.email} 关闭付款资料失败：` + String(error.message || error), true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "自动关闭资料";
    }
  }
});
byId("open-age-verify-from-detail").addEventListener("click", () => {
  if (!state.editing) return;
  const target = state.editing;
  accountDialog.close();
  openAccountUrl(target, AGE_VERIFY_URL, "Google 年龄验证页");
});
byId("open-country-form-from-detail").addEventListener("click", () => {
  if (!state.editing) return;
  const target = state.editing;
  accountDialog.close();
  openAccountUrl(target, COUNTRY_FORM_URL, "Google 国家/地区改区申请页");
});
byId("copy-bundle-from-detail").addEventListener("click", () => {
  if (!state.editing) return;
  copyRowBundle(state.editing, false, byId("copy-bundle-from-detail"));
});
byId("copy-bundle-rt-from-detail").addEventListener("click", () => {
  if (!state.editing) return;
  copyRowBundle(state.editing, true, byId("copy-bundle-rt-from-detail"));
});
byId("open-floating-from-detail").addEventListener("click", () => {
  if (!state.editing) return;
  openFloatingFor(state.editing.id);
});
byId("download-template").addEventListener("click", () => downloadTemplate());
byId("usage-template").addEventListener("click", () => downloadTemplate(true));
byId("export-accounts").addEventListener("click", () => openExportDialog());

// 批量导出弹窗事件
byId("export-close").addEventListener("click", () => exportDialog.close());
byId("export-cancel").addEventListener("click", () => exportDialog.close());
byId("export-scope").addEventListener("change", updateExportSummary);
byId("export-format").addEventListener("change", updateExportSummary);
byId("export-copy-btn").addEventListener("click", () => runExportAccounts("copy"));
byId("export-download-btn").addEventListener("click", () => runExportAccounts("download"));

// 编辑弹窗内交互
byId("launch-url-preset").addEventListener("change", syncLaunchUrlUi);
byId("account-browser-engine").addEventListener("change", syncFingerprintUi);
byId("fp-template-select").addEventListener("change", refreshFingerprintPreview);
byId("fp-cpu-select").addEventListener("change", refreshFingerprintPreview);
byId("fp-memory-select").addEventListener("change", refreshFingerprintPreview);
byId("fp-timezone-select").addEventListener("change", refreshFingerprintPreview);
byId("fp-lang-select").addEventListener("change", refreshFingerprintPreview);
byId("fp-seed-input").addEventListener("input", refreshFingerprintPreview);
byId("fp-randomize-btn").addEventListener("click", async () => {
  try {
    const res = await invoke("fingerprint_random");
    byId("fp-seed-input").value = String(res.seed || "");
    if (res.templateId) byId("fp-template-select").value = res.templateId;
    refreshFingerprintPreview();
  } catch (err) {
    byId("fp-preview-summary").textContent = "随机生成失败：" + String(err.message || err);
  }
});
byId("network-mode-select").addEventListener("change", syncProxyUi);
byId("account-proxy-pool-select").addEventListener("change", syncProxyUi);
byId("profile-color-preset").addEventListener("change", syncColorSwatch);
byId("toggle-proxy-vis").addEventListener("click", () => toggleSecretInput("secret-proxy-url", "toggle-proxy-vis"));
byId("toggle-password-vis").addEventListener("click", () => toggleSecretInput("secret-password", "toggle-password-vis"));
byId("toggle-totp-vis").addEventListener("click", () => toggleSecretInput("secret-totp", "toggle-totp-vis"));
byId("copy-form-email").addEventListener("click", () => copyText(form.elements.email.value.trim(), "邮箱"));
byId("copy-recovery-email").addEventListener("click", () => copyText(form.elements.recoveryEmail.value.trim(), "辅助邮箱"));
byId("copy-password").addEventListener("click", () => copyText(byId("secret-password").value, "登录密码"));
byId("copy-totp-secret").addEventListener("click", () => copyText(byId("secret-totp").value.trim(), "2FA 原密钥"));
byId("copy-totp-code").addEventListener("click", () => {
  const code = byId("totp-live-code").dataset.rawCode || "";
  copyText(code, "2FA 验证码 " + code);
});
byId("secret-totp").addEventListener("input", () => {
  if (byId("secret-totp").value.trim()) startTotpTimer();
  else {
    stopTotpTimer();
    byId("totp-live-card").hidden = true;
  }
});

byId("detect-local-proxies").addEventListener("click", async () => {
  const btn = byId("detect-local-proxies");
  const select = byId("local-proxy-presets");
  btn.disabled = true;
  btn.textContent = "探测中…";
  try {
    const res = await invoke("detect_local_proxies");
    detectedProxyPresets = res.presets || [];
    select.replaceChildren();
    if (detectedProxyPresets.length === 0) {
      byId("proxy-test-result").textContent = "未探测到本机监听代理或 Clash HTTP/SOCKS5 节点，可直接手填。";
      select.hidden = true;
    } else {
      const placeholder = node("option", `发现 ${detectedProxyPresets.length} 个本机可用代理（点选自动填入）`);
      placeholder.value = "";
      select.append(placeholder);
      for (let i = 0; i < detectedProxyPresets.length; i++) {
        const p = detectedProxyPresets[i];
        const opt = node("option", `${p.label} — ${p.maskedUrl}`);
        opt.value = String(i);
        select.append(opt);
      }
      select.hidden = false;
      byId("proxy-test-result").textContent = `已读取 ${detectedProxyPresets.length} 个本机代理，请在右侧下拉选择。`;
    }
  } catch (error) {
    byId("proxy-test-result").textContent = "读取失败：" + String(error.message || error);
  } finally {
    btn.disabled = false;
    btn.textContent = "读取本机代理";
  }
});

byId("local-proxy-presets").addEventListener("change", (event) => {
  const idx = event.target.value;
  if (idx === "") return;
  const preset = detectedProxyPresets[Number(idx)];
  if (!preset) return;
  byId("secret-proxy-url").value = preset.proxyUrl;
  byId("proxy-test-result").textContent = `已填入：${preset.label}（${preset.maskedUrl}）`;
});

byId("test-proxy-btn").addEventListener("click", async () => {
  const btn = byId("test-proxy-btn");
  const out = byId("proxy-test-result");
  const mode = byId("network-mode-select").value;
  const proxyUrl = byId("secret-proxy-url").value.trim();
  const proxyId = byId("account-proxy-pool-select").value;
  btn.disabled = true;
  out.textContent = "正在连通测试…";
  out.classList.remove("error-text");
  try {
    const res = await invoke("test_proxy", { networkMode: mode, proxyUrl, proxyId });
    out.textContent = `连通成功 · 出口 IP: ${res.ip || "未知"} · 地区: ${res.loc || "未知"} · 延迟: ${res.latencyMs}ms`;
    if (res.loc && !form.elements.exitRegion.value.trim()) {
      form.elements.exitRegion.value = res.loc;
    }
  } catch (error) {
    out.textContent = "测试失败：" + String(error.message || error);
    out.classList.add("error-text");
  } finally {
    btn.disabled = false;
  }
});

byId("open-profile-dir-btn").addEventListener("click", async () => {
  if (!state.editing) return;
  try {
    await invoke("open_profile_dir", { id: state.editing.id });
  } catch (error) {
    byId("maintenance-status").textContent = String(error.message || error);
  }
});

byId("clean-cache-btn").addEventListener("click", async () => {
  if (!state.editing) return;
  const btn = byId("clean-cache-btn");
  btn.disabled = true;
  byId("maintenance-status").textContent = "正在清理缓存…";
  try {
    const res = await invoke("clean_profile_cache", { id: state.editing.id });
    byId("maintenance-status").textContent = `已释放 ${formatBytes(res.freedBytes)}（登录态未受影响）`;
  } catch (error) {
    byId("maintenance-status").textContent = String(error.message || error);
  } finally {
    btn.disabled = false;
  }
});

byId("delete-account-btn").addEventListener("click", openDeleteConfirm);
byId("delete-close").addEventListener("click", () => deleteDialog.close());
byId("delete-cancel").addEventListener("click", () => deleteDialog.close());
byId("delete-form").addEventListener("submit", confirmDelete);

// 全局设置弹窗事件
byId("settings-close").addEventListener("click", () => settingsDialog.close());
byId("settings-cancel").addEventListener("click", () => settingsDialog.close());
byId("set-launch-preset").addEventListener("change", syncSettingsLaunchUi);
byId("set-net-mode").addEventListener("change", syncSettingsNetUi);
byId("settings-form").addEventListener("submit", saveGlobalSettings);
byId("set-apply-launch-all").addEventListener("click", () => batchApplySettings("launch"));
byId("set-apply-net-all").addEventListener("click", () => batchApplySettings("network"));
byId("set-apply-engine-sel").addEventListener("click", () => batchApplySettings("engine"));
byId("toggle-oauth-secret-vis")?.addEventListener("click", () => {
  toggleSecretInput("set-oauth-client-secret", "toggle-oauth-secret-vis");
});
byId("clear-oauth-client-btn")?.addEventListener("click", async () => {
  const fb = byId("settings-feedback");
  try {
    state.oauthClient = await invoke("oauth_client_clear", {});
    renderOAuthClientSettingsUi(state.oauthClient);
    if (fb) {
      fb.classList.remove("rt-error");
      fb.textContent = "✓ 已清除本地保存的 OAuth 客户端凭据（将优先读取环境变量）。";
    }
  } catch (err) {
    if (fb) {
      fb.classList.add("rt-error");
      fb.textContent = String(err.message || err);
    }
  }
});

// 代理池弹窗事件
byId("pool-close").addEventListener("click", () => proxyPoolDialog.close());
byId("pool-done").addEventListener("click", () => proxyPoolDialog.close());
byId("pool-import-run").addEventListener("click", async () => {
  const text = byId("pool-paste").value.trim();
  if (!text) {
    poolFeedback("请先粘贴代理地址（每行一条）。", true);
    return;
  }
  const btn = byId("pool-import-run");
  btn.disabled = true;
  poolFeedback("正在解析并加密写入代理池…");
  try {
    const res = await invoke("proxy_pool_import", { text });
    byId("pool-paste").value = "";
    await loadWorkspace();
    poolFeedback(`✓ 导入完成：新增 ${res.created} 条，更新 ${res.updated} 条（当前共 ${res.items.length} 条）。`);
    message(`代理池已更新：新增 ${res.created} 条，更新 ${res.updated} 条。`);
  } catch (error) {
    poolFeedback(String(error.message || error), true);
  } finally {
    btn.disabled = false;
  }
});
byId("pool-import-local").addEventListener("click", async () => {
  const btn = byId("pool-import-local");
  btn.disabled = true;
  poolFeedback("正在探测本机与 Clash 代理节点…");
  try {
    const detected = await invoke("detect_local_proxies");
    const presets = detected.presets || [];
    if (presets.length === 0) {
      poolFeedback("未检测到本机监听端口或 Clash HTTP/SOCKS5 代理，请手动粘贴。", true);
      return;
    }
    const text = presets.map((p) => `${p.label}|${p.proxyUrl}`).join("\n");
    const res = await invoke("proxy_pool_import", { text });
    await loadWorkspace();
    poolFeedback(`✓ 已从本机/Clash 导入 ${res.created} 条新节点（更新 ${res.updated} 条）。`);
  } catch (error) {
    poolFeedback(String(error.message || error), true);
  } finally {
    btn.disabled = false;
  }
});
byId("pool-test-all").addEventListener("click", async () => {
  const btn = byId("pool-test-all");
  btn.disabled = true;
  btn.textContent = "测速中…";
  poolFeedback("正在逐个测速代理池节点，请稍候…");
  try {
    const res = await invoke("proxy_pool_test_all");
    await loadWorkspace();
    poolFeedback(`测速完成：✓ 可用 ${res.okCount} 条，✕ 失败 ${res.failCount} 条。`);
  } catch (error) {
    poolFeedback(String(error.message || error), true);
  } finally {
    btn.disabled = false;
    btn.textContent = "全量测速";
  }
});
byId("pool-assign-rr").addEventListener("click", async () => {
  try {
    const hasSelected = state.selected.size > 0;
    const onlyAgyUnused = Boolean(byId("pool-assign-only-unused")?.checked);
    const res = await invoke("proxy_pool_assign", {
      mode: "round_robin",
      accountIds: hasSelected ? [...state.selected] : [],
      onlyUnassigned: !hasSelected,
      onlyAgyUnused,
    });
    await loadWorkspace();
    const note = onlyAgyUnused ? "（仅用未导过 AGY 的节点）" : "";
    poolFeedback(`✓ 已按负载最轻均衡分配代理给 ${res.assigned} 个账号（使用 ${res.usedProxies} 个可用节点）${note}。`);
    message(`已均衡分配代理给 ${res.assigned} 个账号。`);
  } catch (error) {
    const msg = String(error.message || error);
    poolFeedback(msg.includes("没有可分配的目标账号")
      ? "所有账号均已绑定代理；如需重新均衡分配，请先在主列表勾选目标账号。"
      : msg, true);
  }
});
byId("pool-assign-random-unauth").addEventListener("click", async () => {
  try {
    const onlyAgyUnused = Boolean(byId("pool-assign-only-unused")?.checked);
    const res = await invoke("proxy_pool_assign", {
      mode: "random",
      onlyUnauthorized: true,
      onlyAgyUnused,
    });
    await loadWorkspace();
    const note = onlyAgyUnused ? "（仅用未导过 AGY 的节点）" : "";
    poolFeedback(`✓ 已随机均衡分配代理给 ${res.assigned} 个未授权账号（使用 ${res.usedProxies} 个可用节点）${note}。`);
    message(`已随机分配代理给 ${res.assigned} 个未授权账号。`);
  } catch (error) {
    poolFeedback(String(error.message || error), true);
  }
});
for (const [btnId, mode] of [["pool-filter-all", "all"], ["pool-filter-unused", "unused"], ["pool-filter-used", "used"]]) {
  byId(btnId)?.addEventListener("click", () => {
    state.poolAgyFilter = mode;
    renderProxyPoolList();
  });
}
byId("pool-import-used-toggle")?.addEventListener("click", () => {
  const box = byId("pool-import-used-box");
  if (!box) return;
  box.hidden = !box.hidden;
  if (!box.hidden) byId("pool-used-paste")?.focus();
});
byId("pool-import-used-cancel")?.addEventListener("click", () => {
  const box = byId("pool-import-used-box");
  if (box) box.hidden = true;
});
byId("pool-import-used-run")?.addEventListener("click", async () => {
  const text = byId("pool-used-paste")?.value || "";
  if (!text.trim()) {
    poolFeedback("请先粘贴历史已上台的 IP 列表、代理连接串或 AGY JSON。", true);
    return;
  }
  try {
    const res = await invoke("proxy_pool_import_agy_used", { text, note: "历史导入" });
    byId("pool-used-paste").value = "";
    if (byId("pool-import-used-box")) byId("pool-import-used-box").hidden = true;
    await loadWorkspace();
    renderProxyPoolList();
    poolFeedback(`🔒 已识别 ${res.extractedHosts} 个入口主机，新增标记 ${res.markedHosts} 个主机（匹配代理池 ${res.markedNodes} 个节点）为「AGY 已用」。`);
    message(`已导入 ${res.extractedHosts} 个历史 AGY 已用 IP。`);
  } catch (error) {
    poolFeedback(String(error.message || error), true);
  }
});
for (const cid of ["exp-agy-forbid-reused", "exp-agy-auto-swap", "exp-agy-mark-used", "exp-proxy-mark-used"]) {
  byId(cid)?.addEventListener("change", updateExportSummary);
}
byId("pool-clear-selected").addEventListener("click", async () => {
  const hasSelected = state.selected.size > 0;
  if (!hasSelected && !(await appConfirm("当前未勾选任何账号，确定把全部账号改回「跟随本机代理」吗？", { title: "恢复跟随系统代理", confirmText: "全部恢复", danger: true }))) {
    return;
  }
  try {
    const res = await invoke("proxy_pool_assign", {
      mode: "clear",
      fallbackMode: "system",
      accountIds: hasSelected ? [...state.selected] : [],
    });
    await loadWorkspace();
    poolFeedback(`✓ 已将 ${res.assigned} 个账号恢复为「跟随本机代理」。`);
    message(`已将 ${res.assigned} 个账号恢复为跟随系统代理。`);
  } catch (error) {
    poolFeedback(String(error.message || error), true);
  }
});

// 5sim 接码助手弹窗事件
byId("fivesim-close").addEventListener("click", () => fivesimDialog.close());
byId("fivesim-done").addEventListener("click", () => fivesimDialog.close());
byId("fs-toggle-key").addEventListener("click", () => toggleSecretInput("fs-api-key", "fs-toggle-key"));
byId("fs-country").addEventListener("input", syncFiveSimComboText);
byId("fs-operator").addEventListener("input", syncFiveSimComboText);
byId("fs-product").addEventListener("input", syncFiveSimComboText);
byId("fs-check-prices").addEventListener("click", loadFiveSimPrices);
byId("fs-buy-btn").addEventListener("click", buyFiveSimNumber);
byId("fs-check-btn").addEventListener("click", () => pollFiveSimOnce(true));
byId("fs-ban-rebuy-btn").addEventListener("click", banAndRebuyFiveSim);
byId("fs-copy-phone").addEventListener("click", () => {
  if (fivesimState.order?.phone) copyText(fivesimState.order.phone, "5sim 手机号 " + fivesimState.order.phone);
});
byId("fs-copy-code").addEventListener("click", () => {
  if (fivesimState.order?.code) copyText(fivesimState.order.code, "6 位短信验证码 " + fivesimState.order.code);
});
byId("fs-cancel-btn").addEventListener("click", async () => {
  const ord = fivesimState.order;
  if (!ord) return;
  stopFiveSimPoll();
  fivesimFeedback(`正在取消订单 #${ord.id} 并退费…`);
  try {
    await invoke("fivesim_cancel", { orderId: ord.id });
    fivesimState.order = { ...ord, status: "CANCELED" };
    renderFiveSimOrder();
    fivesimFeedback(`✓ 订单 #${ord.id} 已取消退费。`);
    refreshFiveSimBalanceSilent();
  } catch (error) {
    fivesimFeedback(String(error.message || error), true);
  }
});
byId("fs-finish-btn").addEventListener("click", async () => {
  const ord = fivesimState.order;
  if (!ord) return;
  stopFiveSimPoll();
  try {
    await invoke("fivesim_finish", { orderId: ord.id });
    fivesimState.order = { ...ord, status: "FINISHED" };
    renderFiveSimOrder();
    fivesimFeedback(`✓ 订单 #${ord.id} 已标记完成。`);
  } catch (error) {
    fivesimFeedback(String(error.message || error), true);
  }
});
byId("fs-test-profile").addEventListener("click", async () => {
  const btn = byId("fs-test-profile");
  btn.disabled = true;
  fivesimFeedback("正在验证 5sim API Key 并查询余额…");
  try {
    const prof = await invoke("fivesim_profile", { apiKey: byId("fs-api-key").value.trim() });
    fivesimState.balance = prof.balance;
    fivesimState.email = prof.email;
    const pillEl = byId("fs-balance-pill");
    pillEl.textContent = `余额 $${prof.balance.toFixed(4)}`;
    pillEl.className = prof.balance > 0 ? "pill positive" : "pill warning";
    const badge = byId("fivesim-badge");
    if (badge) badge.textContent = `$${prof.balance.toFixed(2)}`;
    fivesimFeedback(`✓ 连接成功！账号 ${prof.email || "—"} · 可用余额 $${prof.balance.toFixed(4)} · 信誉分 ${prof.rating}。`);
  } catch (error) {
    fivesimFeedback(String(error.message || error), true);
  } finally {
    btn.disabled = false;
  }
});
byId("fs-save-btn").addEventListener("click", async () => {
  const btn = byId("fs-save-btn");
  btn.disabled = true;
  try {
    const saved = await invoke("fivesim_save_config", {
      apiKey: byId("fs-api-key").value.trim(),
      country: byId("fs-country").value.trim(),
      operator: byId("fs-operator").value.trim(),
      product: byId("fs-product").value.trim(),
      maxPrice: Number(byId("fs-max-price").value) || 0,
      smsTimeoutSec: Number(byId("fs-timeout").value) || 90,
    });
    state.fivesim = saved;
    byId("fs-api-key").value = "";
    byId("fs-api-key").placeholder = saved.hasApiKey
      ? `已 DPAPI 加密保存（${saved.maskedApiKey}），留空保持不变`
      : "粘贴 5sim 个人中心 API Key";
    syncFiveSimComboText();
    render();
    fivesimFeedback(`✓ 5sim 配置已保存（${saved.country} · ${saved.operator} · ${saved.product}）。`);
    message("5sim 接码配置已保存。");
    if (saved.hasApiKey) refreshFiveSimBalanceSilent();
  } catch (error) {
    fivesimFeedback(String(error.message || error), true);
  } finally {
    btn.disabled = false;
  }
});
byId("fs-reset-preset").addEventListener("click", () => {
  byId("fs-country").value = "indonesia";
  byId("fs-operator").value = "virtual66";
  byId("fs-product").value = "google";
  byId("fs-max-price").value = 0;
  byId("fs-timeout").value = 90;
  syncFiveSimComboText();
  fivesimFeedback("已恢复为「印度尼西亚 · Virtual66 · Google」，点「保存 5sim 配置」即可保存。");
});

// ---------------------------------------------------------------- v0.9.0 后台批量自动授权队列

function aoFeedback(text, isError = false) {
  const el = byId("ao-feedback");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("rt-error", Boolean(isError));
}

const GOOGLE_MANUAL_LOGIN_URL = "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmyaccount.google.com%2F";

function getAutoOAuthRawScopeList(scope) {
  const mode = autoOAuthState.mode === "login_only" ? "login_only" : "oauth";
  const s = scope || byId("ao-scope")?.value || (mode === "login_only" ? "rt_no_browser" : "unauth_all");
  if (s === "custom_ids") {
    const idSet = new Set(autoOAuthState.customAccountIds || []);
    return state.accounts.filter((a) => idSet.has(a.id));
  }
  if (mode === "login_only") {
    if (s === "rt_no_browser") {
      return state.accounts.filter((a) => rtPanel.hasToken(a.id) && !a.hasBrowserProfile);
    }
    if (s === "no_browser_all") {
      return state.accounts.filter((a) => !a.hasBrowserProfile);
    }
    if (s === "selected_all") {
      return state.accounts.filter((a) => state.selected.has(a.id));
    }
    if (s === "filtered_all") {
      return filteredAccounts();
    }
    return state.accounts;
  }
  if (s === "selected_all") {
    return state.accounts.filter((a) => state.selected.has(a.id));
  }
  if (s === "selected_unauth") {
    return state.accounts.filter((a) => state.selected.has(a.id) && !rtPanel.hasToken(a.id));
  }
  if (s === "unauth_filtered") {
    return filteredAccounts().filter((a) => !rtPanel.hasToken(a.id));
  }
  return state.accounts.filter((a) => !rtPanel.hasToken(a.id));
}

function getAutoOAuthTargets(scope) {
  return getAutoOAuthRawScopeList(scope).filter((a) => state.secretsMap.get(a.id)?.hasPassword);
}

function rebuildAutoOAuthScopeOptions(preferredScope = "") {
  const scopeEl = byId("ao-scope");
  if (!scopeEl) return;
  const isLoginOnly = autoOAuthState.mode === "login_only";
  const hasCustom = Array.isArray(autoOAuthState.customAccountIds) && autoOAuthState.customAccountIds.length > 0;
  const opts = [];
  if (hasCustom) {
    const label = autoOAuthState.customLabel || `指定批次账号 (${autoOAuthState.customAccountIds.length} 个)`;
    opts.push({ value: "custom_ids", label: `📌 ${label}` });
  }
  if (isLoginOnly) {
    opts.push(
      { value: "rt_no_browser", label: "已有 RT 但尚未登录浏览器的账号（推荐）" },
      { value: "no_browser_all", label: "全部尚未登录浏览器的账号（含未授权）" },
      { value: "selected_all", label: "已勾选的全部账号（含重新校验/刷新登录态）" },
      { value: "filtered_all", label: "当前筛选列表中的全部账号" },
      { value: "all_with_pwd", label: "全部已保存密码的账号" },
    );
  } else {
    opts.push(
      { value: "unauth_all", label: "所有未授权且已保存密码的账号（推荐）" },
      { value: "unauth_filtered", label: "当前筛选列表中未授权的账号" },
      { value: "selected_unauth", label: "仅已勾选且未授权的账号" },
      { value: "selected_all", label: "已勾选的全部账号（含重新授权）" },
    );
  }
  const prevVal = scopeEl.value;
  scopeEl.replaceChildren();
  for (const item of opts) {
    const opt = document.createElement("option");
    opt.value = item.value;
    opt.textContent = item.label;
    scopeEl.append(opt);
  }
  const validValues = new Set(opts.map((o) => o.value));
  if (preferredScope && validValues.has(preferredScope)) {
    scopeEl.value = preferredScope;
  } else if (hasCustom && validValues.has("custom_ids")) {
    scopeEl.value = "custom_ids";
  } else if (validValues.has(prevVal)) {
    scopeEl.value = prevVal;
  } else {
    scopeEl.value = isLoginOnly ? "rt_no_browser" : "unauth_all";
  }
}

function applyAutoOAuthModeUI(mode, preferredScope = "") {
  const nextMode = mode === "login_only" ? "login_only" : "oauth";
  autoOAuthState.mode = nextMode;
  const isLoginOnly = nextMode === "login_only";

  for (const tabBtn of document.querySelectorAll("#ao-mode-tabs [data-ao-mode]")) {
    const active = tabBtn.dataset.aoMode === nextMode;
    tabBtn.classList.toggle("is-active", active);
    tabBtn.setAttribute("aria-selected", active ? "true" : "false");
    tabBtn.disabled = autoOAuthState.running;
  }

  const titleEl = byId("ao-title");
  if (titleEl) {
    titleEl.textContent = isLoginOnly
      ? "⚡ 后台批量自动登录浏览器（仅留存登录态，不动 RT）"
      : "⚡ 后台批量自动授权（自动登录 + 2FA + 点击允许）";
  }
  const subEl = byId("ao-subtitle");
  if (subEl) {
    subEl.textContent = isLoginOnly
      ? "适合已导入 RT 的账号：在屏外静默启动各账号独立 ShardX / Chrome 指纹窗口自动完成 Google 登录并持久化 Cookie，绝不覆盖已有 RT；遇人机或手机验证自动跳过。"
      : "使用各账号独立的 ShardX / Chrome 真指纹窗口在屏外静默运行，不抢键鼠焦点；遇到人机验证码或手机/扫码验证立即自动跳过并记入待人工处理列表。";
  }
  const scopeLabel = byId("ao-scope-label");
  if (scopeLabel) scopeLabel.textContent = isLoginOnly ? "登录目标范围" : "授权目标范围";
  const autoCheckWrap = byId("ao-auto-check-wrap");
  if (autoCheckWrap) autoCheckWrap.hidden = isLoginOnly;
  const fastHttpWrap = byId("ao-fast-http-wrap");
  if (fastHttpWrap) fastHttpWrap.hidden = isLoginOnly;
  const okLabel = byId("ao-stat-ok-label");
  if (okLabel) okLabel.textContent = isLoginOnly ? "登录成功" : "授权成功";
  const startBtn = byId("ao-start");
  if (startBtn && !autoOAuthState.running) {
    startBtn.textContent = isLoginOnly ? "开始后台登录" : "开始后台授权";
  }

  rebuildAutoOAuthScopeOptions(preferredScope);
  updateAutoOAuthSummaryUI();
}

function updateAutoOAuthSummaryUI() {
  const isLoginOnly = autoOAuthState.mode === "login_only";
  const raw = getAutoOAuthRawScopeList();
  const targets = raw.filter((a) => state.secretsMap.get(a.id)?.hasPassword);
  const proxyBound = targets.filter((a) => a.networkMode === "proxy").length;
  const distinctProxies = new Set(targets.filter((a) => a.networkMode === "proxy").map((a) => a.proxyId || a.proxyLabel || a.id)).size;
  const missingPwd = Math.max(0, raw.length - targets.length);

  const countEl = byId("ao-target-count");
  if (countEl) {
    countEl.textContent = `预计处理：${targets.length} 个账号` + (missingPwd > 0 ? `（另跳过 ${missingPwd} 个未存密码）` : "");
  }
  const hintEl = byId("ao-proxy-hint");
  if (hintEl) {
    if (targets.length === 0) {
      hintEl.textContent = isLoginOnly ? "当前范围无可自动登录的账号（可切换上方目标范围）" : "当前范围无可自动授权的账号";
    } else if (proxyBound === targets.length && distinctProxies >= 2) {
      hintEl.textContent = `✓ 全部已绑独立代理（${distinctProxies} 个出口 IP），推荐并发 2`;
    } else if (proxyBound > 0) {
      hintEl.textContent = `其中 ${proxyBound} 个走独立代理，${targets.length - proxyBound} 个走本机系统代理`;
    } else {
      hintEl.textContent = "当前均走本机系统代理，推荐并发 1 防同 IP 风控";
    }
  }
  const startBtn = byId("ao-start");
  if (startBtn && !autoOAuthState.running) {
    startBtn.disabled = targets.length === 0;
  }
}

function renderAutoOAuthManualList() {
  const section = byId("ao-manual-section");
  const listEl = byId("ao-manual-list");
  const pillEl = byId("ao-manual-count-pill");
  if (!section || !listEl) return;

  const isLoginOnly = autoOAuthState.mode === "login_only";
  const items = autoOAuthState.manualQueue || [];
  section.hidden = items.length === 0;
  if (pillEl) pillEl.textContent = `${items.length} 个待处理`;
  listEl.replaceChildren();

  for (const item of items) {
    const row = node("div", "", "ao-manual-item");
    const info = node("div", "", "ao-manual-info");
    info.append(
      node("span", item.email || item.accountId, "ao-manual-email"),
      node("span", item.reason || "需人工接管验证", "ao-manual-reason"),
    );
    const actions = node("div", "", "ao-manual-actions");
    const acc = state.accounts.find((a) => a.id === item.accountId);
    const primaryBtn = button(isLoginOnly ? "前台打开登录" : "前台授权", "mini-btn", () => {
      const latest = state.accounts.find((a) => a.id === item.accountId) || acc;
      if (!latest) return;
      autoOAuthDialog.close();
      if (isLoginOnly) {
        openAccountUrl(latest, GOOGLE_MANUAL_LOGIN_URL, "Google 登录页");
      } else {
        rtPanel.quickAuth(latest, true, state.autoFill);
      }
    });
    const verifyBtn = button("验证反重力", "mini-btn", () => {
      const latest = state.accounts.find((a) => a.id === item.accountId) || acc;
      if (!latest) return;
      autoOAuthDialog.close();
      verifyAntigravity(latest);
    });
    actions.append(primaryBtn, verifyBtn);
    row.append(info, actions);
    listEl.append(row);
  }
}

function syncAutoOAuthProgressUI(labelText) {
  const box = byId("ao-progress-box");
  if (!box) return;
  const total = autoOAuthState.total;
  const completed = autoOAuthState.completed;
  if (total > 0 || autoOAuthState.running) box.hidden = false;
  if (labelText) byId("ao-progress-label").textContent = labelText;
  byId("ao-progress-num").textContent = `${completed} / ${total}`;
  const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
  byId("ao-progress-fill").style.width = `${pct}%`;
  byId("ao-stat-ok").textContent = String(autoOAuthState.successCount);
  byId("ao-stat-manual").textContent = String(autoOAuthState.manualCount);
  byId("ao-stat-fail").textContent = String(autoOAuthState.failCount);
  byId("ao-stat-left").textContent = String(Math.max(0, total - completed));

  byId("ao-start").hidden = autoOAuthState.running;
  byId("ao-cancel-run").hidden = !autoOAuthState.running;
  byId("ao-scope").disabled = autoOAuthState.running;
  byId("ao-concurrency").disabled = autoOAuthState.running;
  byId("ao-delay").disabled = autoOAuthState.running;
  byId("ao-window-mode").disabled = autoOAuthState.running;
  byId("ao-auto-check").disabled = autoOAuthState.running;
  for (const tabBtn of document.querySelectorAll("#ao-mode-tabs [data-ao-mode]")) {
    tabBtn.disabled = autoOAuthState.running;
  }

  renderAutoOAuthManualList();
  renderNavigation();
}

function appendAutoOAuthLog(text, kind = "") {
  const logEl = byId("ao-log");
  if (!logEl) return;
  logEl.hidden = false;
  const line = node("div", text, "batch-log-line" + (kind ? ` is-${kind}` : ""));
  logEl.append(line);
  logEl.scrollTop = logEl.scrollHeight;
}

function openAutoLoginDialog(accountIds = null, customLabel = "", defaultScope = "") {
  const cleanIds = Array.isArray(accountIds) ? [...new Set(accountIds.map(String).filter(Boolean))] : [];
  return openAutoOAuthDialog(defaultScope, {
    mode: "login_only",
    customAccountIds: cleanIds,
    customLabel: String(customLabel || ""),
  });
}

async function openAutoOAuthDialog(defaultScope = "", options = {}) {
  aoFeedback("");
  try {
    const srv = await invoke("auto_oauth_state");
    if (srv) {
      autoOAuthState.running = Boolean(srv.running);
      if (srv.running && srv.mode) autoOAuthState.mode = srv.mode === "login_only" ? "login_only" : "oauth";
      autoOAuthState.total = Number(srv.total) || 0;
      autoOAuthState.completed = Number(srv.completed) || 0;
      autoOAuthState.successCount = Number(srv.successCount) || 0;
      autoOAuthState.manualCount = Number(srv.manualCount) || 0;
      autoOAuthState.failCount = Number(srv.failCount) || 0;
      autoOAuthState.manualQueue = Array.isArray(srv.manualQueue) ? srv.manualQueue : [];
    }
  } catch { /* ignore */ }

  if (!autoOAuthState.running) {
    const desiredMode = options?.mode === "login_only" ? "login_only" : (options?.mode === "oauth" ? "oauth" : "oauth");
    autoOAuthState.customAccountIds = Array.isArray(options?.customAccountIds) ? [...new Set(options.customAccountIds.map(String).filter(Boolean))] : [];
    autoOAuthState.customLabel = String(options?.customLabel || "");

    let pickScope = defaultScope || "";
    if (!pickScope) {
      if (autoOAuthState.customAccountIds.length > 0) {
        pickScope = "custom_ids";
      } else if (desiredMode === "login_only") {
        const hasRtNoBrowser = state.accounts.some((a) => rtPanel.hasToken(a.id) && !a.hasBrowserProfile && state.secretsMap.get(a.id)?.hasPassword);
        if (hasRtNoBrowser) pickScope = "rt_no_browser";
        else if (state.selected.size > 0) pickScope = "selected_all";
        else pickScope = "no_browser_all";
      } else if (state.selected.size > 0) {
        const selUnauth = state.accounts.filter((a) => state.selected.has(a.id) && !rtPanel.hasToken(a.id)).length;
        pickScope = selUnauth > 0 ? "selected_unauth" : "unauth_all";
      } else {
        pickScope = "unauth_all";
      }
    }
    applyAutoOAuthModeUI(desiredMode, pickScope);
    const targets = getAutoOAuthTargets();
    const proxyBound = targets.filter((a) => a.networkMode === "proxy").length;
    byId("ao-concurrency").value = (targets.length > 1 && proxyBound >= Math.ceil(targets.length / 2)) ? "2" : "1";
  } else {
    applyAutoOAuthModeUI(autoOAuthState.mode);
  }

  const isLoginOnly = autoOAuthState.mode === "login_only";
  syncAutoOAuthProgressUI(
    autoOAuthState.running
      ? (isLoginOnly ? "后台自动登录浏览器运行中…" : "后台自动授权运行中…")
      : (autoOAuthState.total > 0 ? (isLoginOnly ? "上次后台登录结果" : "上次后台授权结果") : ""),
  );
  if (!autoOAuthDialog.open) autoOAuthDialog.showModal();
}

byId("ao-close").addEventListener("click", () => autoOAuthDialog.close());
byId("ao-done").addEventListener("click", () => autoOAuthDialog.close());
byId("ao-scope").addEventListener("change", updateAutoOAuthSummaryUI);
for (const tabBtn of document.querySelectorAll("#ao-mode-tabs [data-ao-mode]")) {
  tabBtn.addEventListener("click", () => {
    if (autoOAuthState.running) return;
    const nextMode = tabBtn.dataset.aoMode === "login_only" ? "login_only" : "oauth";
    applyAutoOAuthModeUI(nextMode);
  });
}

byId("ao-start").addEventListener("click", async () => {
  const mode = autoOAuthState.mode === "login_only" ? "login_only" : "oauth";
  const isLoginOnly = mode === "login_only";
  const targets = getAutoOAuthTargets();
  if (targets.length === 0) {
    aoFeedback(
      isLoginOnly
        ? "当前范围没有可自动登录的账号（需已保存登录密码，可切换目标范围）。"
        : "当前范围没有可自动授权的账号（需未授权且已保存登录密码）。",
      true,
    );
    return;
  }
  const concurrency = Number(byId("ao-concurrency").value) || 2;
  const delayMs = Number(byId("ao-delay").value) || 3000;
  const visibleWindow = byId("ao-window-mode").value === "visible";
  const autoCheckAfterAuth = !isLoginOnly && Boolean(byId("ao-auto-check").checked);
  const fastHttpForSignedIn = !isLoginOnly && (byId("ao-fast-http") ? byId("ao-fast-http").checked : true);
  if (!isLoginOnly) {
    const ready = await ensureOAuthClientReady(() => byId("ao-start")?.click());
    if (!ready) return;
  }

  byId("ao-log").replaceChildren();
  byId("ao-log").hidden = false;
  aoFeedback("");
  autoOAuthState.running = true;
  autoOAuthState.total = targets.length;
  autoOAuthState.completed = 0;
  autoOAuthState.successCount = 0;
  autoOAuthState.manualCount = 0;
  autoOAuthState.failCount = 0;
  autoOAuthState.manualQueue = [];
  bgTaskManager.start("auto_oauth", {
    title: isLoginOnly ? "后台批量自动登录" : "后台批量自动授权",
    dialog: autoOAuthDialog,
    bgBtnId: "ao-bg-btn",
    onStop: () => { invoke("auto_oauth_cancel").catch(() => {}); },
  });
  bgTaskManager.update("auto_oauth", { current: 0, total: targets.length, text: `准备开始 (0/${targets.length})…` });
  syncAutoOAuthProgressUI(`已启动${isLoginOnly ? "后台登录" : "后台授权"}（共 ${targets.length} 个 · 并发 ${concurrency}${!isLoginOnly && fastHttpForSignedIn ? " · ⚡纯HTTP优先" : ""}）…`);

  try {
    const summary = await invoke("auto_oauth_start", {
      mode,
      accountIds: targets.map((a) => a.id),
      concurrency,
      delayMs,
      visibleWindow,
      autoCheckAfterAuth,
      fastHttpForSignedIn,
      livePing: true,
    });
    autoOAuthState.running = false;
    autoOAuthState.total = summary.total;
    autoOAuthState.completed = summary.completed;
    autoOAuthState.successCount = summary.successCount;
    autoOAuthState.manualCount = summary.manualCount;
    autoOAuthState.failCount = summary.failCount;
    autoOAuthState.manualQueue = summary.manualQueue || [];
    syncAutoOAuthProgressUI(isLoginOnly ? "后台批量登录已结束" : "后台批量授权已结束");
    await loadWorkspace();
    const aoDoneText = `${isLoginOnly ? "后台批量登录" : "后台批量授权"}结束：成功 ${summary.successCount} · 待人工 ${summary.manualCount} · 失败 ${summary.failCount}。`;
    aoFeedback(`✓ 完成！成功 ${summary.successCount} · 需人工接管 ${summary.manualCount} · 失败 ${summary.failCount}。`);
    bgTaskManager.finish("auto_oauth", { summary: aoDoneText, isError: summary.failCount > 0 && summary.successCount === 0 });
    message(aoDoneText);
  } catch (error) {
    autoOAuthState.running = false;
    syncAutoOAuthProgressUI("队列已中止");
    aoFeedback(String(error.message || error), true);
    bgTaskManager.finish("auto_oauth", { summary: String(error.message || error), isError: true });
  }
});

byId("ao-cancel-run").addEventListener("click", async () => {
  byId("ao-cancel-run").disabled = true;
  try {
    await invoke("auto_oauth_cancel");
    aoFeedback("正在停止队列并关闭后台浏览器…");
  } catch (error) {
    aoFeedback(String(error.message || error), true);
  } finally {
    byId("ao-cancel-run").disabled = false;
  }
});

if (window.accountWorkspace.onAutoOAuthEvent) {
  window.accountWorkspace.onAutoOAuthEvent((ev) => {
    if (!ev) return;
    if (ev.mode) autoOAuthState.mode = ev.mode === "login_only" ? "login_only" : "oauth";
    const isLoginOnly = autoOAuthState.mode === "login_only";
    if (ev.type === "start") {
      autoOAuthState.running = true;
      autoOAuthState.total = ev.total || 0;
      appendAutoOAuthLog(`▶ 开始${isLoginOnly ? "后台批量自动登录浏览器（保留原 RT）" : "后台批量授权"}：共 ${ev.total} 个账号（并发 ${ev.concurrency} · ${ev.visibleWindow ? "前台可见" : "屏外静默"}）`);
      syncAutoOAuthProgressUI(`后台运行中（并发 ${ev.concurrency}）…`);
    } else if (ev.type === "item_start") {
      syncAutoOAuthProgressUI(`[${ev.index}/${ev.total}] 正在处理 ${ev.email}…`);
      appendAutoOAuthLog(`… [${ev.index}/${ev.total}] ${ev.email}：启动独立指纹窗口`);
    } else if (ev.type === "item_step") {
      syncAutoOAuthProgressUI(`${ev.email}：${ev.step}`);
    } else if (ev.type === "item_done") {
      autoOAuthState.completed = ev.completed;
      autoOAuthState.total = ev.total;
      autoOAuthState.successCount = ev.successCount;
      autoOAuthState.manualCount = ev.manualCount;
      autoOAuthState.failCount = ev.failCount;
      autoOAuthState.manualQueue = ev.manualQueue || [];
      const r = ev.result || {};
      const icon = r.status === "success" ? "✓" : (r.status === "manual_required" ? "⚠" : "✕");
      const kind = r.status === "success" ? "ok" : (r.status === "manual_required" ? "warn" : "err");
      appendAutoOAuthLog(`${icon} ${r.email || r.accountId}：${r.reason}`, kind);
      syncAutoOAuthProgressUI(`已完成 ${ev.completed} / ${ev.total}（成功 ${ev.successCount} · 待人工 ${ev.manualCount}）`);
      bgTaskManager.update("auto_oauth", {
        current: ev.completed,
        total: ev.total,
        text: `${ev.completed}/${ev.total} · 成功 ${ev.successCount}`,
      });
    } else if (ev.type === "cancelling") {
      syncAutoOAuthProgressUI(ev.message || "正在停止…");
      appendAutoOAuthLog("■ 收到停止指令，正在优雅退出当前窗口…", "warn");
    } else if (ev.type === "done") {
      autoOAuthState.running = false;
      autoOAuthState.completed = ev.completed;
      autoOAuthState.total = ev.total;
      autoOAuthState.successCount = ev.successCount;
      autoOAuthState.manualCount = ev.manualCount;
      autoOAuthState.failCount = ev.failCount;
      autoOAuthState.manualQueue = ev.manualQueue || [];
      appendAutoOAuthLog(
        ev.cancelled
          ? `■ 队列已手动停止（已完成 ${ev.completed}/${ev.total}：成功 ${ev.successCount} · 待人工 ${ev.manualCount} · 失败 ${ev.failCount}）`
          : `✅ 队列全部完成（成功 ${ev.successCount} · 需人工接管 ${ev.manualCount} · 失败 ${ev.failCount}）`,
        ev.manualCount > 0 || ev.failCount > 0 ? "warn" : "ok",
      );
      syncAutoOAuthProgressUI(ev.cancelled ? "已手动停止" : "全部完成");
      loadWorkspace().catch(() => {});
    }
  });
}

// 导出弹窗 AGY / 代理选项动态预览 + 家庭组弹窗 + 封号清理弹窗事件
for (const expId of ["exp-convert-socks5", "exp-agy-only-ok", "exp-agy-require-proxy"]) {
  const el = byId(expId);
  if (el) el.addEventListener("change", updateExportSummary);
}

// 家庭组探测确认弹窗（默认全选，支持部分勾选拉入或不拉入）
byId("fp-probe-close").addEventListener("click", () => familyProbeDialog.close());
byId("fp-probe-skip").addEventListener("click", () => {
  familyProbeDialog.close();
  message("已跳过拉入家庭组，未改动账号分组。");
});
byId("fp-probe-check-all").addEventListener("click", () => {
  for (const cb of byId("fp-probe-list").querySelectorAll("input[type='checkbox']:not(:disabled)")) {
    cb.checked = true;
  }
});
byId("fp-probe-uncheck-all").addEventListener("click", () => {
  for (const cb of byId("fp-probe-list").querySelectorAll("input[type='checkbox']:not(:disabled)")) {
    cb.checked = false;
  }
});
byId("fp-probe-apply").addEventListener("click", async () => {
  if (!lastFamilyProbe) return;
  const fb = byId("fp-probe-feedback");
  fb.textContent = "";
  fb.classList.remove("rt-error");
  const groupName = byId("fp-probe-group-name").value.trim() || lastFamilyProbe.suggestedGroupName || lastFamilyProbe.familyGroupId;
  const assignments = [];
  for (const row of byId("fp-probe-list").querySelectorAll(".fp-probe-item")) {
    const cb = row.querySelector("input[type='checkbox']");
    if (!cb || !cb.checked || !cb.dataset.accountId) continue;
    const role = row.querySelector(".fp-item-role")?.value || "member";
    const slot = Number(row.querySelector(".fp-item-slot")?.value) || 0;
    assignments.push({ accountId: cb.dataset.accountId, role, slot });
  }
  if (assignments.length === 0) {
    fb.textContent = "未勾选任何账号；若不想分组请直接点「不拉入分组」。";
    fb.classList.add("rt-error");
    return;
  }
  const btn = byId("fp-probe-apply");
  btn.disabled = true;
  try {
    const res = await invoke("apply_family_group", {
      familyGroupId: lastFamilyProbe.familyGroupId,
      familyGroupName: groupName,
      assignments,
    });
    familyProbeDialog.close();
    state.familyView = true;
    await loadWorkspace();
    message(`✓ 已将 ${res.updated} 个账号拉入家庭组「${res.familyGroupName}」，并切换至家庭组视图。`);
  } catch (err) {
    fb.textContent = String(err.message || err);
    fb.classList.add("rt-error");
  } finally {
    btn.disabled = false;
  }
});

// 手动分配家庭组弹窗
byId("fa-close").addEventListener("click", () => familyAssignDialog.close());
byId("fa-cancel").addEventListener("click", () => familyAssignDialog.close());
byId("fa-group-select").addEventListener("change", syncFamilyAssignUi);
byId("fa-apply").addEventListener("click", async () => {
  const fb = byId("fa-feedback");
  fb.textContent = "";
  fb.classList.remove("rt-error");
  const choice = byId("fa-group-select").value;
  const btn = byId("fa-apply");
  btn.disabled = true;
  try {
    if (choice === "__remove__") {
      for (const id of familyAssignTargetIds) {
        await invoke("family_update_member", { accountId: id, remove: true });
      }
      familyAssignDialog.close();
      await loadWorkspace();
      message(`已将 ${familyAssignTargetIds.length} 个账号移出家庭组。`);
      return;
    }

    let gid = choice;
    let gname = "";
    const existingGroups = getDistinctFamilyGroups();
    const usedSlots = new Set();
    if (choice === "__new__") {
      gname = byId("fa-new-name").value.trim();
      if (!gname) throw new Error("请输入新家庭组名称。");
      gid = `fg-${Date.now().toString(36)}`;
    } else {
      const hit = existingGroups.find((g) => g.id === choice);
      gname = hit ? hit.name : choice;
      if (hit) for (const s of hit.usedSlots) usedSlots.add(s);
    }

    const role = byId("fa-role").value || "member";
    let nextSlot = Number(byId("fa-start-slot").value) || 0;
    const pickSlot = () => {
      if (nextSlot >= 1 && nextSlot <= 6) {
        const s = nextSlot;
        nextSlot = nextSlot < 6 ? nextSlot + 1 : 0;
        usedSlots.add(s);
        return s;
      }
      for (let s = 1; s <= 6; s++) {
        if (!usedSlots.has(s)) {
          usedSlots.add(s);
          return s;
        }
      }
      return 0;
    };

    const assignments = familyAssignTargetIds.map((id) => ({
      accountId: id,
      role,
      slot: pickSlot(),
    }));
    await invoke("apply_family_group", { familyGroupId: gid, familyGroupName: gname, assignments });
    familyAssignDialog.close();
    state.familyView = true;
    await loadWorkspace();
    message(`✓ 已将 ${assignments.length} 个账号分配到家庭组「${gname}」。`);
  } catch (err) {
    fb.textContent = String(err.message || err);
    fb.classList.add("rt-error");
  } finally {
    btn.disabled = false;
  }
});

// 一键清理已封号弹窗
byId("cb-close").addEventListener("click", () => cleanBannedDialog.close());
byId("cb-cancel").addEventListener("click", () => cleanBannedDialog.close());
byId("cb-confirm").addEventListener("click", async () => {
  const fb = byId("cb-feedback");
  const btn = byId("cb-confirm");
  fb.textContent = "正在清理已封号账号…";
  fb.classList.remove("rt-error");
  btn.disabled = true;
  try {
    const res = await invoke("delete_banned_accounts", {
      exportBackupCsv: Boolean(byId("cb-export-backup").checked),
      removeProfile: Boolean(byId("cb-remove-profile").checked),
    });
    if (res.backupCsv?.text) {
      downloadTextFile(res.backupCsv.text, res.backupCsv.filename, "text/csv;charset=utf-8");
    }
    cleanBannedDialog.close();
    await loadWorkspace();
    await refreshRunning();
    const skipNote = res.skippedRunning?.length ? `（跳过 ${res.skippedRunning.length} 个正在运行的窗口）` : "";
    message(`🧹 已清理 ${res.deletedCount} 个已封号账号${res.backupCsv ? "（已自动下载备份 CSV）" : ""}${skipNote}。`);
  } catch (err) {
    fb.textContent = String(err.message || err);
    fb.classList.add("rt-error");
  } finally {
    btn.disabled = false;
  }
});

if (window.accountWorkspace.onAutoQuotaStatus) {
  window.accountWorkspace.onAutoQuotaStatus((st) => {
    if (!st) return;
    Object.assign(autoQuotaUi, st);
    renderAutoQuotaUi();
  });
}

// ---------------------------------------------------------------- 批量探测未验证账号验证方式并自动分类

function pvFeedback(text, isError = false) {
  const el = byId("pv-feedback");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("rt-error", Boolean(isError));
}

function getProbeVerifyTargets(scope) {
  const s = scope || byId("pv-scope")?.value || "unclassified_unverified";
  const isUnverified = (a) => a.antigravityState === "needs_verification" || Boolean(rtPanel.getSummary(a.id)?.validationRequired);
  if (s === "selected") {
    return state.accounts.filter((a) => state.selected.has(a.id));
  }
  if (s === "filtered_unverified") {
    return filteredAccounts().filter(isUnverified);
  }
  if (s === "all_unverified") {
    return state.accounts.filter(isUnverified);
  }
  return state.accounts.filter((a) => {
    if (!isUnverified(a)) return false;
    const tags = Array.isArray(a.tags) ? a.tags : [];
    return !tags.includes("无法降级") && !tags.includes("人脸");
  });
}

function updateProbeVerifySummaryUI() {
  const targets = getProbeVerifyTargets();
  const countEl = byId("pv-target-count");
  if (countEl) countEl.textContent = `${targets.length} 个账号`;
  const startBtn = byId("pv-start");
  if (startBtn && !probeVerifyRunning) {
    startBtn.disabled = targets.length === 0;
  }
}

function appendProbeVerifyLog(text, kind = "") {
  const logEl = byId("pv-log");
  if (!logEl) return;
  logEl.hidden = false;
  logEl.append(node("div", text, "batch-log-line" + (kind ? ` is-${kind}` : "")));
  logEl.scrollTop = logEl.scrollHeight;
}

function openProbeVerifyDialog(defaultScope = "") {
  pvFeedback("");
  const scopeEl = byId("pv-scope");
  if (scopeEl && !probeVerifyRunning) {
    if (defaultScope) scopeEl.value = defaultScope;
    else if (state.selected.size > 0) scopeEl.value = "selected";
    else scopeEl.value = "unclassified_unverified";
  }
  updateProbeVerifySummaryUI();
  if (!probeVerifyDialog.open) probeVerifyDialog.showModal();
}

async function runProbeVerifyBatch() {
  if (probeVerifyRunning) return;
  const targets = getProbeVerifyTargets();
  if (targets.length === 0) {
    pvFeedback("当前范围没有可探测的账号，请切换范围或先勾选账号。", true);
    return;
  }

  probeVerifyRunning = true;
  probeVerifyAbort = false;
  lastProbeVerifySmsIds = [];
  const mode = byId("pv-mode")?.value || "fast";
  const concurrency = Math.max(1, Math.min(3, Number(byId("pv-concurrency")?.value) || 2));

  byId("pv-start").hidden = true;
  byId("pv-stop").hidden = false;
  byId("pv-send-to-queue").hidden = true;
  byId("pv-scope").disabled = true;
  if (byId("pv-mode")) byId("pv-mode").disabled = true;
  byId("pv-concurrency").disabled = true;
  byId("pv-progress-box").hidden = false;
  byId("pv-log").replaceChildren();
  byId("pv-log").hidden = false;
  pvFeedback("");

  let done = 0;
  let smsCount = 0;
  let qrCount = 0;
  let faceCount = 0;
  let consoleOkCount = 0;
  let otherCount = 0;
  const syncCounters = (labelText) => {
    byId("pv-cnt-sms").textContent = String(smsCount);
    byId("pv-cnt-qr").textContent = String(qrCount);
    byId("pv-cnt-face").textContent = String(faceCount);
    if (byId("pv-cnt-console-ok")) byId("pv-cnt-console-ok").textContent = String(consoleOkCount);
    byId("pv-cnt-other").textContent = String(otherCount);
    byId("pv-progress-num").textContent = `${done} / ${targets.length}`;
    byId("pv-progress-fill").style.width = `${Math.min(100, Math.round((done / targets.length) * 100))}%`;
    if (labelText) byId("pv-progress-label").textContent = labelText;
    bgTaskManager.update("probe_verify", { current: done, total: targets.length, text: `${done}/${targets.length} · SMS ${smsCount} · 人脸 ${faceCount} · 扫码 ${qrCount}` });
  };
  bgTaskManager.start("probe_verify", {
    title: "批量探测验证方式",
    dialog: probeVerifyDialog,
    bgBtnId: "pv-bg-btn",
    onStop: () => {
      probeVerifyAbort = true;
      pvFeedback("正在停止：等待当前运行中的探测收尾…");
    },
  });
  const modeText = mode === "fast" ? "直连 validationUrl 极速模式" : "Cloud Console 模式";
  syncCounters(`正在探测（${modeText} · 并发 ${concurrency}）…`);
  appendProbeVerifyLog(`▶ 开始批量探测验证方式：共 ${targets.length} 个账号（${modeText} · 并发 ${concurrency}）`);

  let cursor = 0;
  const workerFn = async () => {
    while (!probeVerifyAbort) {
      const idx = cursor++;
      if (idx >= targets.length) break;
      const acc = targets[idx];
      syncCounters(`[${idx + 1}/${targets.length}] 正在探测 ${acc.email}…`);
      try {
        const res = await invoke("probe_verify_method", { accountId: acc.id, mode });
        done += 1;
        const secNote = res.elapsedMs > 0 ? ` (${(res.elapsedMs / 1000).toFixed(1)}s)` : "";
        if (res.skipped) {
          otherCount += 1;
          appendProbeVerifyLog(`⊘ ${acc.email}：${res.reason || "已跳过"}`, "warn");
        } else if (res.category === "already_verified") {
          consoleOkCount += 1;
          appendProbeVerifyLog(`✅ ${acc.email}：已通过验证可用${secNote}`, "ok");
        } else if (res.category === "console_verified") {
          consoleOkCount += 1;
          const rLbl = res.verifyRound >= 2 ? formatVerifyRoundLabel(res.verifyRound) : "待二验";
          appendProbeVerifyLog(`✅ ${acc.email}：Cloud Console 一验已通过（无 Verify 弹窗）${secNote} → 已标记「Console 已过 / ${rLbl}」`, "ok");
        } else if (res.category === "sms") {
          smsCount += 1;
          lastProbeVerifySmsIds.push(acc.id);
          const optHint = res.selectionOptions?.length ? ` [${res.selectionOptions.join(" / ")}]` : "";
          const stageHint = res.consoleVerified === "unverified" ? " · Console 未过（待一验）" : "";
          appendProbeVerifyLog(`✓ ${acc.email}：可接码 (SMS)${optHint}${stageHint}${secNote} → 自动归类「未验证接码」`, "ok");
        } else if (res.category === "face") {
          faceCount += 1;
          const optHint = res.selectionOptions?.length ? ` [${res.selectionOptions.join(" / ")}]` : "";
          const stageHint = res.consoleVerified === "unverified" ? " · Console 未过（待一验）" : "";
          appendProbeVerifyLog(`⚠ ${acc.email}：需人脸/自拍${optHint}${stageHint}${secNote} → 已标「人脸」归类「未验证人脸」`, "warn");
        } else if (res.category === "qr") {
          qrCount += 1;
          const optHint = res.selectionOptions?.length ? ` [${res.selectionOptions.join(" / ")}]` : "";
          const stageHint = res.consoleVerified === "unverified" ? " · Console 未过（待一验）" : "";
          appendProbeVerifyLog(`⊘ ${acc.email}：仅扫码无法接码${optHint}${stageHint}${secNote} → 已标「无法降级」归类「仅扫码验证」`, "warn");
        } else {
          otherCount += 1;
          appendProbeVerifyLog(`⏳ ${acc.email}：${res.challengeType || "timeout"}${secNote} — ${res.reason || "未能确认验证方式（未改动分类）"}`, "err");
        }
      } catch (err) {
        done += 1;
        otherCount += 1;
        appendProbeVerifyLog(`✕ ${acc.email}：探测异常 — ${err.message || err}`, "err");
      }
      syncCounters(`已完成 ${done} / ${targets.length}`);
    }
  };

  try {
    const workerCount = Math.min(concurrency, targets.length);
    await Promise.all(Array.from({ length: workerCount }, () => workerFn()));
    await loadWorkspace();
    const summaryText = probeVerifyAbort
      ? `已停止探测（已完成 ${done}/${targets.length}：可接码 ${smsCount} · Console已过 ${consoleOkCount} · 仅扫码 ${qrCount} · 需人脸 ${faceCount} · 其它 ${otherCount}）。`
      : `✓ 探测与自动分类完成：可接码 ${smsCount} · Console已过 ${consoleOkCount} · 仅扫码 ${qrCount} · 需人脸 ${faceCount} · 其它 ${otherCount}。`;
    pvFeedback(summaryText);
    appendProbeVerifyLog(summaryText, smsCount > 0 ? "ok" : "warn");
    bgTaskManager.finish("probe_verify", { summary: summaryText });
    message(summaryText);
    if (lastProbeVerifySmsIds.length > 0) {
      const sendBtn = byId("pv-send-to-queue");
      sendBtn.textContent = `将 ${lastProbeVerifySmsIds.length} 个可接码账号选入队列`;
      sendBtn.hidden = false;
    }
  } finally {
    probeVerifyRunning = false;
    bgTaskManager.finish("probe_verify", {});
    byId("pv-start").hidden = false;
    byId("pv-stop").hidden = true;
    byId("pv-scope").disabled = false;
    if (byId("pv-mode")) byId("pv-mode").disabled = false;
    byId("pv-concurrency").disabled = false;
    updateProbeVerifySummaryUI();
  }
}

byId("probe-verify-method-btn")?.addEventListener("click", () => openProbeVerifyDialog());
byId("sel-probe-verify-method")?.addEventListener("click", () => openProbeVerifyDialog("selected"));
byId("pv-close")?.addEventListener("click", () => probeVerifyDialog.close());
byId("pv-done")?.addEventListener("click", () => probeVerifyDialog.close());
byId("pv-scope")?.addEventListener("change", updateProbeVerifySummaryUI);
byId("pv-start")?.addEventListener("click", runProbeVerifyBatch);
byId("pv-stop")?.addEventListener("click", () => {
  probeVerifyAbort = true;
  pvFeedback("正在停止：等待当前运行中的探测收尾…");
});
byId("pv-send-to-queue")?.addEventListener("click", async () => {
  if (lastProbeVerifySmsIds.length === 0) return;
  state.selected = new Set(lastProbeVerifySmsIds);
  renderAccounts();
  probeVerifyDialog.close();
  await openVerifyQueueDialog("selected");
  vqFeedback(`已自动勾选 ${lastProbeVerifySmsIds.length} 个可接码账号，点击「筛选并入队」后手动点「开始」即可。`);
});

// ---------------------------------------------------------------- 批量自动补填生日弹窗

function bbFeedback(text, isError = false) {
  const el = byId("bb-feedback");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("rt-error", Boolean(isError));
}

function getBatchBirthdayTargets(scope) {
  const s = scope || byId("bb-scope")?.value || "needs_birthday";
  const isNeedsBday = (a) => a.ageStatus === "needs_birthday" || (Array.isArray(a.tags) && a.tags.includes("缺生日"));
  if (s === "selected") {
    return state.accounts.filter((a) => state.selected.has(a.id));
  }
  if (s === "filtered_needs_birthday") {
    return filteredAccounts().filter(isNeedsBday);
  }
  return state.accounts.filter(isNeedsBday);
}

function updateBatchBirthdaySummaryUI() {
  const targets = getBatchBirthdayTargets();
  const countEl = byId("bb-target-count");
  if (countEl) countEl.textContent = `${targets.length} 个账号`;
  const startBtn = byId("bb-start");
  if (startBtn && !batchBirthdayRunning) {
    startBtn.disabled = targets.length === 0;
  }
}

function appendBatchBirthdayLog(text, kind = "") {
  const logEl = byId("bb-log");
  if (!logEl) return;
  logEl.hidden = false;
  logEl.append(node("div", text, "batch-log-line" + (kind ? ` is-${kind}` : "")));
  logEl.scrollTop = logEl.scrollHeight;
}

function openBatchBirthdayDialog(defaultScope = "") {
  bbFeedback("");
  const scopeEl = byId("bb-scope");
  if (scopeEl && !batchBirthdayRunning) {
    if (defaultScope) scopeEl.value = defaultScope;
    else if (state.selected.size > 0) scopeEl.value = "selected";
    else scopeEl.value = "needs_birthday";
  }
  updateBatchBirthdaySummaryUI();
  if (!batchBirthdayDialog.open) batchBirthdayDialog.showModal();
}

async function runBatchBirthdayFill() {
  if (batchBirthdayRunning) return;
  const targets = getBatchBirthdayTargets();
  if (targets.length === 0) {
    bbFeedback("当前范围没有需要补填生日的账号。", true);
    return;
  }
  const minYear = Math.max(1970, Math.min(2003, Number(byId("bb-min-year")?.value) || 1990));
  const maxYear = Math.max(minYear, Math.min(2004, Number(byId("bb-max-year")?.value) || 2000));
  const concurrency = Math.max(1, Math.min(3, Number(byId("bb-concurrency")?.value) || 2));

  batchBirthdayRunning = true;
  batchBirthdayAbort = false;
  byId("bb-start").hidden = true;
  byId("bb-stop").hidden = false;
  byId("bb-scope").disabled = true;
  byId("bb-min-year").disabled = true;
  byId("bb-max-year").disabled = true;
  byId("bb-concurrency").disabled = true;
  byId("bb-progress-box").hidden = false;
  byId("bb-log").replaceChildren();
  byId("bb-log").hidden = false;
  bbFeedback("");

  let done = 0;
  let savedCount = 0;
  let alreadyCount = 0;
  let failCount = 0;
  const syncCounters = (labelText) => {
    byId("bb-cnt-saved").textContent = String(savedCount);
    byId("bb-cnt-already").textContent = String(alreadyCount);
    byId("bb-cnt-fail").textContent = String(failCount);
    byId("bb-progress-num").textContent = `${done} / ${targets.length}`;
    byId("bb-progress-fill").style.width = `${Math.min(100, Math.round((done / targets.length) * 100))}%`;
    if (labelText) byId("bb-progress-label").textContent = labelText;
    bgTaskManager.update("batch_birthday", { current: done, total: targets.length, text: `${done}/${targets.length} · 成功 ${savedCount + alreadyCount}` });
  };
  bgTaskManager.start("batch_birthday", {
    title: "批量自动补填生日",
    dialog: batchBirthdayDialog,
    bgBtnId: "bb-bg-btn",
    onStop: () => {
      batchBirthdayAbort = true;
      bbFeedback("正在停止：等待当前运行中的账号收尾…");
    },
  });
  syncCounters(`正在补填生日（${minYear}~${maxYear} · 并发 ${concurrency}）…`);
  appendBatchBirthdayLog(`▶ 开始批量自动补填生日：共 ${targets.length} 个账号（年份 ${minYear}~${maxYear} · 并发 ${concurrency}）`);

  let cursor = 0;
  const workerFn = async () => {
    while (!batchBirthdayAbort) {
      const idx = cursor++;
      if (idx >= targets.length) break;
      const acc = targets[idx];
      syncCounters(`[${idx + 1}/${targets.length}] 正在补填 ${acc.email}…`);
      try {
        const res = await invoke("autofill_birthday", { accountId: acc.id, minYear, maxYear });
        done += 1;
        if (res.ok && res.status === "saved") {
          savedCount += 1;
          appendBatchBirthdayLog(`✓ ${acc.email}：已保存生日 ${res.birthday}，已清除「缺生日」标签`, "ok");
        } else if (res.ok && res.status === "already_set") {
          alreadyCount += 1;
          appendBatchBirthdayLog(`✓ ${acc.email}：账号已有生日，已清除「缺生日」标签`, "ok");
        } else {
          failCount += 1;
          appendBatchBirthdayLog(`⊘ ${acc.email}：${res.reason || res.status || "未能保存"}`, "warn");
        }
      } catch (err) {
        done += 1;
        failCount += 1;
        appendBatchBirthdayLog(`✕ ${acc.email}：补填失败 — ${err.message || err}`, "err");
      }
      syncCounters(`已完成 ${done} / ${targets.length}`);
    }
  };

  try {
    const workerCount = Math.min(concurrency, targets.length);
    await Promise.all(Array.from({ length: workerCount }, () => workerFn()));
    await loadWorkspace();
    const summaryText = batchBirthdayAbort
      ? `已停止补填（已完成 ${done}/${targets.length}：成功保存 ${savedCount} · 已有生日 ${alreadyCount} · 跳过/失败 ${failCount}）。`
      : `✓ 批量补填生日完成：成功保存 ${savedCount} · 已有生日 ${alreadyCount} · 跳过/失败 ${failCount}。`;
    bbFeedback(summaryText);
    appendBatchBirthdayLog(summaryText, savedCount + alreadyCount > 0 ? "ok" : "warn");
    bgTaskManager.finish("batch_birthday", { summary: summaryText, isError: failCount > 0 && savedCount + alreadyCount === 0 });
    message(summaryText);
  } finally {
    batchBirthdayRunning = false;
    bgTaskManager.finish("batch_birthday", {});
    byId("bb-start").hidden = false;
    byId("bb-stop").hidden = true;
    byId("bb-scope").disabled = false;
    byId("bb-min-year").disabled = false;
    byId("bb-max-year").disabled = false;
    byId("bb-concurrency").disabled = false;
    updateBatchBirthdaySummaryUI();
  }
}

byId("batch-birthday-button")?.addEventListener("click", () => openBatchBirthdayDialog());
byId("sel-batch-birthday")?.addEventListener("click", () => openBatchBirthdayDialog("selected"));
byId("bb-close")?.addEventListener("click", () => batchBirthdayDialog.close());
byId("bb-done")?.addEventListener("click", () => batchBirthdayDialog.close());
byId("bb-scope")?.addEventListener("change", updateBatchBirthdaySummaryUI);
byId("bb-start")?.addEventListener("click", runBatchBirthdayFill);
byId("bb-stop")?.addEventListener("click", () => {
  batchBirthdayAbort = true;
  bbFeedback("正在停止：等待当前运行中的账号收尾…");
});

// ---------------------------------------------------------------- v0.10.1 批量自动关闭 Google 付款资料

let closePaymentRunning = false;
let closePaymentAbort = false;

function cpFeedback(text, isError = false) {
  const el = byId("cp-feedback");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("rt-error", Boolean(isError));
}

function appendClosePaymentLog(text, tone = "") {
  const box = byId("cp-log");
  if (!box) return;
  box.hidden = false;
  box.append(node("div", text, "batch-log-item" + (tone ? " " + tone : "")));
  box.scrollTop = box.scrollHeight;
}

function getClosePaymentTargets() {
  const scope = byId("cp-scope")?.value || "selected_has_profile";
  if (scope === "all_has_profile") {
    return state.accounts.filter((a) => a.paymentProfileStatus === "has_profile");
  }
  if (scope === "selected_all") {
    return state.accounts.filter((a) => state.selected.has(a.id));
  }
  return state.accounts.filter((a) => state.selected.has(a.id) && a.paymentProfileStatus === "has_profile");
}

function updateClosePaymentSummaryUI() {
  const targets = getClosePaymentTargets();
  const cntEl = byId("cp-target-count");
  if (cntEl) cntEl.textContent = `${targets.length} 个账号`;
  const startBtn = byId("cp-start");
  const confirmed = Boolean(byId("cp-confirm-check")?.checked);
  if (startBtn && !closePaymentRunning) {
    startBtn.disabled = targets.length === 0 || !confirmed;
  }
  if (!closePaymentRunning) {
    if (targets.length === 0) {
      cpFeedback("当前范围内没有可处理的账号，可切换目标范围或先勾选账号。");
    } else if (!confirmed) {
      cpFeedback("请先勾选上方不可撤销确认框后再开始。");
    } else {
      cpFeedback("");
    }
  }
}

function openClosePaymentDialog(preferredScope = "") {
  if (!closePaymentDialog) return;
  const scopeEl = byId("cp-scope");
  if (!closePaymentRunning) {
    if (preferredScope && scopeEl) {
      scopeEl.value = preferredScope;
    } else if (scopeEl) {
      const hasSelPay = state.accounts.some((a) => state.selected.has(a.id) && a.paymentProfileStatus === "has_profile");
      scopeEl.value = hasSelPay ? "selected_has_profile" : "all_has_profile";
    }
    const chk = byId("cp-confirm-check");
    if (chk) chk.checked = false;
    byId("cp-progress-box").hidden = true;
    byId("cp-log").hidden = true;
    byId("cp-log").replaceChildren();
    byId("cp-stop").hidden = true;
    byId("cp-cnt-closed").textContent = "0";
    byId("cp-cnt-none").textContent = "0";
    byId("cp-cnt-blocked").textContent = "0";
    byId("cp-cnt-fail").textContent = "0";
  }
  updateClosePaymentSummaryUI();
  if (!closePaymentDialog.open) closePaymentDialog.showModal();
}

async function runBatchClosePayment() {
  if (closePaymentRunning) return;
  const targets = getClosePaymentTargets();
  if (targets.length === 0 || !byId("cp-confirm-check")?.checked) {
    updateClosePaymentSummaryUI();
    return;
  }

  closePaymentRunning = true;
  closePaymentAbort = false;
  bgTaskManager.start("close_payment", {
    title: "批量关闭付款资料",
    dialog: closePaymentDialog,
    bgBtnId: "cp-bg-btn",
    onStop: () => {
      closePaymentAbort = true;
      byId("cp-stop").disabled = true;
      cpFeedback("正在等待当前账号收尾后停止…");
    },
  });
  bgTaskManager.update("close_payment", { current: 0, total: targets.length, text: `准备开始 (0/${targets.length})…` });

  byId("cp-start").hidden = true;
  byId("cp-stop").hidden = false;
  byId("cp-stop").disabled = false;
  byId("cp-scope").disabled = true;
  byId("cp-confirm-check").disabled = true;
  byId("cp-log").replaceChildren();
  byId("cp-progress-box").hidden = false;
  byId("cp-progress-fill").style.width = "0%";

  let closedCnt = 0;
  let noneCnt = 0;
  let blockedCnt = 0;
  let failCnt = 0;

  try {
    for (let i = 0; i < targets.length; i++) {
      if (closePaymentAbort) {
        appendClosePaymentLog("⏹ 已按你的要求中止剩余关闭任务。", "warn");
        break;
      }
      const acc = targets[i];
      const pct = Math.round((i / targets.length) * 100);
      byId("cp-progress-fill").style.width = `${pct}%`;
      byId("cp-progress-num").textContent = `${i + 1} / ${targets.length}`;
      byId("cp-progress-label").textContent = `正在处理：${acc.email}`;
      cpFeedback(`正在处理 (${i + 1}/${targets.length})：${acc.email}…`);
      bgTaskManager.update("close_payment", { current: i, total: targets.length, text: `${i + 1}/${targets.length} · ${acc.email}` });

      if (state.running.has(acc.id)) {
        failCnt += 1;
        byId("cp-cnt-fail").textContent = String(failCnt);
        appendClosePaymentLog(`[${i + 1}/${targets.length}] ${acc.email} · 跳过（独立浏览器运行中，请先关闭窗口）`, "warn");
        continue;
      }

      try {
        const res = await invoke("close_payment_profile", { accountId: acc.id });
        if (res.ok && res.status === "closed") {
          closedCnt += 1;
          byId("cp-cnt-closed").textContent = String(closedCnt);
          const meta = [res.profileId, res.country].filter(Boolean).join(" · ");
          appendClosePaymentLog(`[${i + 1}/${targets.length}] ${acc.email} · ✓ 已关闭付款资料${meta ? `（${meta}）` : ""}`, "ok");
        } else if (res.ok && res.status === "already_no_profile") {
          noneCnt += 1;
          byId("cp-cnt-none").textContent = String(noneCnt);
          appendClosePaymentLog(`[${i + 1}/${targets.length}] ${acc.email} · 原本无付款资料，已同步状态`);
        } else if (res.status === "blocked" || res.status === "rejected" || res.status === "manual_required" || res.status === "missing_cred") {
          blockedCnt += 1;
          byId("cp-cnt-blocked").textContent = String(blockedCnt);
          appendClosePaymentLog(`[${i + 1}/${targets.length}] ${acc.email} · ${res.message || res.status}`, "warn");
        } else {
          failCnt += 1;
          byId("cp-cnt-fail").textContent = String(failCnt);
          appendClosePaymentLog(`[${i + 1}/${targets.length}] ${acc.email} · 失败：${res.message || res.status}`, "err");
        }
      } catch (err) {
        failCnt += 1;
        byId("cp-cnt-fail").textContent = String(failCnt);
        appendClosePaymentLog(`[${i + 1}/${targets.length}] ${acc.email} · 异常：${String(err.message || err)}`, "err");
      }

      await loadWorkspace();
    }

    byId("cp-progress-fill").style.width = "100%";
    const summaryText = `批量关闭付款资料结束：已关闭 ${closedCnt}，本无资料 ${noneCnt}，有订阅/重验受阻 ${blockedCnt}，失败/跳过 ${failCnt}。`;
    cpFeedback(summaryText);
    bgTaskManager.finish("close_payment", { summary: summaryText, isError: failCnt > 0 && closedCnt === 0 });
    message(summaryText);
  } finally {
    closePaymentRunning = false;
    bgTaskManager.finish("close_payment", {});
    byId("cp-start").hidden = false;
    byId("cp-stop").hidden = true;
    byId("cp-scope").disabled = false;
    byId("cp-confirm-check").disabled = false;
    updateClosePaymentSummaryUI();
  }
}

byId("batch-close-payment-button")?.addEventListener("click", () => openClosePaymentDialog());
byId("sel-close-payment")?.addEventListener("click", () => openClosePaymentDialog("selected_has_profile"));
byId("cp-close")?.addEventListener("click", () => closePaymentDialog.close());
byId("cp-done")?.addEventListener("click", () => closePaymentDialog.close());
byId("cp-scope")?.addEventListener("change", updateClosePaymentSummaryUI);
byId("cp-confirm-check")?.addEventListener("change", updateClosePaymentSummaryUI);
byId("cp-start")?.addEventListener("click", runBatchClosePayment);
byId("cp-stop")?.addEventListener("click", () => {
  closePaymentAbort = true;
  cpFeedback("正在停止：等待当前账号收尾…");
});

// ---------------------------------------------------------------- 串行验证队列面板（2 秒状态轮询 · 严禁自动启动）

const VERIFY_QUEUE_POLL_MS = 2000;
let verifyQueueSnapshot = null;
let verifyQueuePollTimer = null;
let verifyQueuePollInFlight = false;

function vqFeedback(text, isError = false) {
  const el = byId("vq-feedback");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("rt-error", Boolean(isError));
}

function formatVerifyQueueDuration(item) {
  if (!item || !item.startedAt) return "—";
  const startMs = Date.parse(item.startedAt);
  if (!Number.isFinite(startMs)) return "—";
  const endMs = item.finishedAt
    ? Date.parse(item.finishedAt)
    : (item.status === "running" ? Date.now() : NaN);
  if (!Number.isFinite(endMs)) return "—";
  const sec = Math.max(0, (endMs - startMs) / 1000);
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${mins}m ${rem}s`;
}

function verifyQueueStatusLabel(status) {
  if (status === "pending") return "pending · 等待";
  if (status === "running") return "running · 执行中";
  if (status === "done") return "done · 完成";
  if (status === "failed") return "failed · 失败";
  if (status === "skipped") return "skipped · 已跳过";
  return String(status || "unknown");
}

function renderVerifyQueue(snap) {
  verifyQueueSnapshot = snap || {
    running: false,
    paused: false,
    enqueuing: false,
    intervalMs: 15000,
    counts: { pending: 0, running: 0, done: 0, failed: 0, skipped: 0, total: 0 },
    items: [],
  };
  const counts = verifyQueueSnapshot.counts || { pending: 0, running: 0, done: 0, failed: 0, skipped: 0 };

  if (byId("vq-cnt-pending")) byId("vq-cnt-pending").textContent = String(counts.pending || 0);
  if (byId("vq-cnt-done")) byId("vq-cnt-done").textContent = String(counts.done || 0);
  if (byId("vq-cnt-failed")) byId("vq-cnt-failed").textContent = String(counts.failed || 0);
  if (byId("vq-cnt-skipped")) byId("vq-cnt-skipped").textContent = String(counts.skipped || 0);

  const badge = byId("verify-queue-badge");
  if (badge) {
    const activeNum = (counts.pending || 0) + (counts.running || 0);
    badge.hidden = activeNum === 0;
    badge.textContent = String(activeNum);
    badge.classList.toggle("is-running", Boolean(verifyQueueSnapshot.running && !verifyQueueSnapshot.paused));
  }

  const statePill = byId("vq-state-pill");
  const curConcurrency = Math.max(1, Math.min(3, Number(verifyQueueSnapshot.concurrency) || 1));
  if (statePill) {
    statePill.classList.remove("is-running", "is-paused", "is-enqueuing");
    const gapSec = Math.round((Number(verifyQueueSnapshot.intervalMs) || 15000) / 1000);
    if (verifyQueueSnapshot.enqueuing) {
      statePill.textContent = "入队筛选中…";
      statePill.classList.add("is-enqueuing");
    } else if (verifyQueueSnapshot.running && verifyQueueSnapshot.paused) {
      statePill.textContent = "已暂停（当前收尾中）";
      statePill.classList.add("is-paused");
    } else if (verifyQueueSnapshot.running) {
      statePill.textContent = `运行中 · 并发 ${curConcurrency} · 间隔 ${gapSec}s`;
      statePill.classList.add("is-running");
    } else if (verifyQueueSnapshot.paused) {
      statePill.textContent = "已暂停";
      statePill.classList.add("is-paused");
    } else {
      statePill.textContent = "空闲（等待人工启动）";
    }
  }

  const concSel = byId("vq-concurrency");
  if (concSel) {
    concSel.disabled = Boolean(verifyQueueSnapshot.running);
    if (verifyQueueSnapshot.running) {
      concSel.value = String(curConcurrency);
    }
  }

  const startBtn = byId("vq-start-btn");
  const pauseBtn = byId("vq-pause-btn");
  const clearBtn = byId("vq-clear-btn");
  const enqueueBtn = byId("vq-enqueue-btn");
  if (startBtn) {
    startBtn.disabled = Boolean(
      verifyQueueSnapshot.enqueuing ||
      (verifyQueueSnapshot.running && !verifyQueueSnapshot.paused) ||
      ((counts.pending || 0) === 0 && !verifyQueueSnapshot.paused),
    );
    startBtn.textContent = verifyQueueSnapshot.paused ? "继续开始" : "开始";
  }
  if (pauseBtn) {
    pauseBtn.disabled = !verifyQueueSnapshot.running || Boolean(verifyQueueSnapshot.paused);
  }
  if (clearBtn) {
    clearBtn.disabled = ((counts.done || 0) + (counts.failed || 0) + (counts.skipped || 0)) === 0;
  }
  if (enqueueBtn) {
    enqueueBtn.disabled = Boolean(verifyQueueSnapshot.enqueuing);
  }

  const tbody = byId("vq-list");
  if (!tbody) return;
  tbody.replaceChildren();
  const list = Array.isArray(verifyQueueSnapshot.items) ? verifyQueueSnapshot.items : [];
  if (list.length === 0) {
    const tr = document.createElement("tr");
    const td = node("td", "队列暂无记录，请先选择范围点击「筛选并入队」，再点击「开始」执行。", "vq-empty");
    td.colSpan = 4;
    tr.append(td);
    tbody.append(tr);
    return;
  }

  for (const item of list) {
    const tr = document.createElement("tr");
    const accTd = node("td", item.email || item.accountId, "vq-account-cell");
    const statusTd = document.createElement("td");
    statusTd.append(node("span", verifyQueueStatusLabel(item.status), `vq-status-chip is-${item.status || "pending"}`));
    const durTd = node("td", formatVerifyQueueDuration(item), "vq-duration-cell");
    const errText = item.status === "failed"
      ? (item.error || "执行失败")
      : item.status === "skipped"
        ? (item.reason || item.error || "未通过入队条件")
        : "—";
    const errTd = node(
      "td",
      errText,
      "vq-error-cell" + (item.status === "failed" ? " is-failed" : item.status === "skipped" ? " is-skipped" : ""),
    );
    tr.append(accTd, statusTd, durTd, errTd);
    tbody.append(tr);
  }
}

async function refreshVerifyQueueStatus() {
  if (verifyQueuePollInFlight) return verifyQueueSnapshot;
  verifyQueuePollInFlight = true;
  try {
    const snap = await invoke("queue_status");
    renderVerifyQueue(snap);
    syncVerifyQueuePoller();
    return snap;
  } finally {
    verifyQueuePollInFlight = false;
  }
}

function syncVerifyQueuePoller() {
  const shouldPoll = Boolean(
    verifyQueueDialog?.open ||
    verifyQueueSnapshot?.running ||
    verifyQueueSnapshot?.enqueuing,
  );
  if (shouldPoll && !verifyQueuePollTimer) {
    verifyQueuePollTimer = setInterval(() => {
      refreshVerifyQueueStatus().catch(() => {});
    }, VERIFY_QUEUE_POLL_MS);
  } else if (!shouldPoll && verifyQueuePollTimer) {
    clearInterval(verifyQueuePollTimer);
    verifyQueuePollTimer = null;
  }
}

function resolveVerifyQueueEnqueueIds(scope) {
  const s = scope || byId("vq-enqueue-scope")?.value || "needs_verification_filtered";
  if (s === "selected") {
    return state.accounts.filter((a) => state.selected.has(a.id)).map((a) => a.id);
  }
  const pool = s === "needs_verification_all" ? state.accounts : filteredAccounts();
  return pool
    .filter((a) => a.antigravityState === "needs_verification" || Boolean(rtPanel.getSummary(a.id)?.validationRequired))
    .map((a) => a.id);
}

async function enqueueAccountsIntoVerifyQueue(accountIds) {
  const ids = Array.isArray(accountIds) ? accountIds.filter(Boolean) : [];
  if (ids.length === 0) {
    vqFeedback("当前范围没有待筛选的账号，请切换范围或先勾选账号。", true);
    return;
  }
  const btn = byId("vq-enqueue-btn");
  if (btn) btn.disabled = true;
  vqFeedback(`正在逐个筛选 ${ids.length} 个账号（rt_check + 页面手机号输入框探测），请稍候…`);
  if (verifyQueueSnapshot) {
    verifyQueueSnapshot.enqueuing = true;
    renderVerifyQueue(verifyQueueSnapshot);
  }
  syncVerifyQueuePoller();
  try {
    const res = await invoke("queue_enqueue", { accountIds: ids });
    renderVerifyQueue(res.snapshot);
    const alreadyNote = res.alreadyQueued?.length ? `，已在队列 ${res.alreadyQueued.length} 个` : "";
    vqFeedback(`筛选完成：成功入队 ${res.enqueued.length} 个，跳过 ${res.skipped.length} 个${alreadyNote}。请点击「开始」手动启动。`);
  } catch (err) {
    vqFeedback(`入队筛选失败：${err.message || err}`, true);
    await refreshVerifyQueueStatus().catch(() => {});
  } finally {
    if (btn) btn.disabled = false;
    syncVerifyQueuePoller();
  }
}

async function openVerifyQueueDialog(defaultScope = "") {
  vqFeedback("");
  const scopeEl = byId("vq-enqueue-scope");
  if (scopeEl) {
    if (defaultScope) scopeEl.value = defaultScope;
    else if (state.selected.size > 0) scopeEl.value = "selected";
    else scopeEl.value = "needs_verification_filtered";
  }
  if (!verifyQueueDialog.open) verifyQueueDialog.showModal();
  await refreshVerifyQueueStatus().catch((err) => vqFeedback(String(err.message || err), true));
  syncVerifyQueuePoller();
}

byId("verify-queue-button")?.addEventListener("click", () => {
  openVerifyQueueDialog().catch(() => {});
});
byId("sel-queue-enqueue")?.addEventListener("click", async () => {
  const ids = state.accounts.filter((a) => state.selected.has(a.id)).map((a) => a.id);
  await openVerifyQueueDialog("selected");
  await enqueueAccountsIntoVerifyQueue(ids);
});
byId("vq-close")?.addEventListener("click", () => verifyQueueDialog.close());
byId("vq-done")?.addEventListener("click", () => verifyQueueDialog.close());
verifyQueueDialog?.addEventListener("close", syncVerifyQueuePoller);

byId("vq-enqueue-btn")?.addEventListener("click", async () => {
  const ids = resolveVerifyQueueEnqueueIds(byId("vq-enqueue-scope")?.value);
  await enqueueAccountsIntoVerifyQueue(ids);
});
byId("vq-start-btn")?.addEventListener("click", async () => {
  try {
    const concurrency = Math.max(1, Math.min(3, Number(byId("vq-concurrency")?.value) || 1));
    const snap = await invoke("queue_start", { concurrency });
    renderVerifyQueue(snap);
    syncVerifyQueuePoller();
    vqFeedback(snap.counts?.pending > 0 || snap.running
      ? `已手动启动验证队列（并发度 ${snap.concurrency || concurrency}）。`
      : "当前没有待执行的 pending 账号。");
  } catch (err) {
    vqFeedback(String(err.message || err), true);
  }
});
byId("vq-pause-btn")?.addEventListener("click", async () => {
  try {
    const snap = await invoke("queue_pause");
    renderVerifyQueue(snap);
    syncVerifyQueuePoller();
    vqFeedback("已暂停队列：当前账号收尾后不会拉起下一个账号，点「继续开始」可恢复。");
  } catch (err) {
    vqFeedback(String(err.message || err), true);
  }
});
byId("vq-clear-btn")?.addEventListener("click", async () => {
  try {
    const snap = await invoke("queue_status", { clearCompleted: true });
    renderVerifyQueue(snap);
    syncVerifyQueuePoller();
    vqFeedback("已清空所有已完成 / 失败 / 已跳过记录。");
  } catch (err) {
    vqFeedback(String(err.message || err), true);
  }
});

// 数据位置弹窗
byId("storage").addEventListener("click", () => {
  byId("storage-path").value = state.dataDirectory;
  byId("storage-dialog").showModal();
  byId("storage-path").select();
});
byId("copy-storage-path").addEventListener("click", () => copyText(state.dataDirectory, "数据目录路径"));
byId("open-data-dir-btn").addEventListener("click", async () => {
  try {
    await invoke("open_data_dir");
  } catch (error) {
    message(String(error.message || error), true);
  }
});

// 账号详情弹窗：解锁修改邮箱 & 行内 RT 显示/核验归属
byId("unlock-form-email")?.addEventListener("click", () => {
  const emailInput = form.elements.email;
  const btn = byId("unlock-form-email");
  const hint = byId("form-email-hint");
  if (!emailInput) return;
  const nowEditable = emailInput.readOnly;
  emailInput.readOnly = !nowEditable;
  if (btn) btn.textContent = nowEditable ? "锁定邮箱" : "修改邮箱";
  if (hint) hint.hidden = !nowEditable;
  if (nowEditable) {
    emailInput.focus();
    emailInput.select();
  }
});
byId("toggle-form-rt-vis")?.addEventListener("click", () => {
  toggleSecretInput("secret-rt-input", "toggle-form-rt-vis");
});
byId("verify-form-rt-btn")?.addEventListener("click", async () => {
  const rtInput = byId("secret-rt-input");
  const stEl = byId("form-rt-verify-status");
  const btn = byId("verify-form-rt-btn");
  const token = String(rtInput?.value || "").trim();
  if (!token) {
    if (stEl) {
      stEl.hidden = false;
      stEl.textContent = "请先粘贴要核验的 refresh_token (1//...)。";
      stEl.className = "cell-secondary is-err";
    }
    return;
  }
  btn.disabled = true;
  if (stEl) {
    stEl.hidden = false;
    stEl.textContent = "正在联网核验 RT 真实归属邮箱…";
    stEl.className = "cell-secondary";
  }
  try {
    const res = await invoke("rt_verify_token", {
      accountId: state.editing?.id || "",
      email: form.elements.email.value.trim(),
      refreshToken: token,
      clientLabel: "antigravity",
    });
    if (res.matched) {
      stEl.textContent = `✓ 核验通过！RT 真实归属：${res.realEmail}`;
      stEl.className = "cell-secondary is-ok";
    } else {
      stEl.textContent = `⚠ 串号警告：该 RT 实际属于 ${res.realEmail}（与当前表单邮箱 ${res.targetEmail} 不一致）！`;
      stEl.className = "cell-secondary is-err";
    }
  } catch (err) {
    stEl.textContent = `✕ 核验失败：${err.message || err}`;
    stEl.className = "cell-secondary is-err";
  } finally {
    btn.disabled = false;
  }
});

form.addEventListener("submit", saveAccount);

// ---------------------------------------------------------------- P0/P1/P2 交互体验升级（下拉菜单 / 右键菜单 / 行内快改 / 紧凑列控 / 命令面板 / 回收站）

function syncVisibleRowCheckboxes() {
  for (const tr of document.querySelectorAll("#account-list tr[data-account-id]")) {
    const id = tr.dataset.accountId;
    const isSel = state.selected.has(id);
    tr.classList.toggle("is-selected", isSel);
    const cb = tr.querySelector('td.check-cell input[type="checkbox"]');
    if (cb) cb.checked = isSel;
  }
}

// 1) 行内双击快速编辑备注
function startInlineNoteEdit(anchorEl, account) {
  if (!anchorEl || !anchorEl.parentNode) return;
  const parent = anchorEl.parentNode;
  if (parent.querySelector(".inline-note-editor")) return;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "inline-note-editor";
  input.value = account.notes || "";
  input.placeholder = "输入备注后按 Enter 保存，Esc 取消…";
  input.setAttribute("aria-label", "编辑备注 " + account.email);
  anchorEl.hidden = true;
  parent.append(input);
  input.focus();
  input.select();

  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const nextVal = input.value.trim();
    input.remove();
    anchorEl.hidden = false;
    if (!save || nextVal === String(account.notes || "").trim()) return;
    try {
      await invoke("quick_update_account", { accountId: account.id, notes: nextVal });
      await loadWorkspace();
      message(nextVal ? `✓ 已更新 ${account.email} 备注。` : `✓ 已清空 ${account.email} 备注。`);
    } catch (err) {
      message("保存备注失败：" + String(err.message || err), true);
    }
  };

  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    else if (e.key === "Escape") { e.preventDefault(); finish(false); }
  });
  input.addEventListener("blur", () => finish(true));
}

// 2) 顶栏、筛选、视图与底部悬浮 Dock 下拉/上浮菜单
function closeAllDropdowns() {
  for (const wrap of document.querySelectorAll(".dropdown-wrap")) {
    const trigger = wrap.querySelector(".dropdown-trigger");
    const menu = wrap.querySelector(".dropdown-menu");
    if (menu) menu.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }
}

for (const wrap of document.querySelectorAll(".dropdown-wrap")) {
  const trigger = wrap.querySelector(".dropdown-trigger");
  const menu = wrap.querySelector(".dropdown-menu");
  if (!trigger || !menu) continue;
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const wasHidden = menu.hidden;
    closeAllDropdowns();
    closeRowContextMenu();
    menu.hidden = !wasHidden;
    trigger.setAttribute("aria-expanded", wasHidden ? "true" : "false");
  });
  const keepOpen = menu.classList.contains("filter-popover")
    || menu.classList.contains("view-opts-popover")
    || menu.classList.contains("theme-popover");
  if (keepOpen) {
    menu.addEventListener("click", (e) => e.stopPropagation());
  } else {
    menu.addEventListener("click", () => closeAllDropdowns());
  }
}

// 3) 表格行右键快捷菜单
function closeRowContextMenu() {
  const menu = byId("row-context-menu");
  if (menu) {
    menu.hidden = true;
    menu.replaceChildren();
  }
}

function openRowContextMenu(clientX, clientY, account) {
  closeAllDropdowns();
  const menu = byId("row-context-menu");
  if (!menu || !account) return;
  menu.replaceChildren();

  const running = state.running.has(account.id);
  const sec = state.secretsMap.get(account.id);
  const hasRt = rtPanel.hasToken(account.id);
  const tags = Array.isArray(account.tags) ? account.tags : [];

  const head = node("div", account.email, "ctx-head");
  menu.append(head);

  const addItem = (label, onClick, { danger = false, disabled = false, active = false } = {}) => {
    const btn = node("button", label, "ctx-item" + (danger ? " is-danger" : "") + (active ? " is-active" : ""));
    btn.type = "button";
    btn.role = "menuitem";
    btn.disabled = disabled;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeRowContextMenu();
      onClick();
    });
    menu.append(btn);
  };
  const addSep = () => menu.append(node("div", "", "ctx-sep"));

  addItem(running ? "关闭该账号浏览器" : "打开独立浏览器", () => (running ? closeAccount(account) : openAccount(account)));
  addItem("弹出置顶小浮窗", () => openFloatingFor(account.id));
  if (!state.minimalMode) {
    addItem("验证反重力 (Cloud Console)", () => verifyAntigravity(account));
  }
  addItem(
    sec?.hasPassword ? "后台自动登录浏览器（不改 RT）" : "后台自动登录浏览器（需先存密码）",
    () => openAutoLoginDialog([account.id], account.email),
    { disabled: !sec?.hasPassword },
  );
  if (!rtPanel.isAuthorized(account.id)) {
    addItem("网页授权拿 RT", () => rtPanel.quickAuth(account, state.autoFloating, state.autoFill));
  }
  const isDefaultChromeAcc = Boolean(state.defaultChrome?.active && state.defaultChrome.activeAccountId === account.id);
  addItem(
    isDefaultChromeAcc ? "恢复原默认 Chrome 数据" : "设为默认 Chrome 数据",
    () => (isDefaultChromeAcc ? restoreDefaultChrome(true) : activateDefaultChromeFor(account)),
    { active: isDefaultChromeAcc },
  );
  if (!state.minimalMode) {
    addItem("仅切号 Antigravity（不启动）", () => runAntigravitySwitchDirect(account, "auto", true, { launch: false }));
    addItem(
      state.antigravityEnv?.supportsHotSwitch ? "无感热切 Antigravity（不关主窗口）" : "切号并启动 Antigravity",
      () => runAntigravitySwitchDirect(account, "auto", true, { launch: true }),
    );
    addItem("切号策略 / 独立多开…", () => openAntigravitySwitchDialog(account));
    if (state.antigravityEnv?.supportsMultiInstance && hasRt) {
      addItem("独立多开 Antigravity 实例", () => runAntigravitySwitchDirect(account, "multi_instance", true, { launch: true }));
    }
  }
  addSep();
  addItem("复制邮箱", () => copyText(account.email, "邮箱 " + account.email));
  if (sec?.hasPassword) addItem("复制登录密码", () => copyRowPassword(account, null));
  if (sec?.hasTotp) addItem("复制实时 2FA 动态码", () => copyRowTotp(account, null));
  if (hasRt) addItem("复制完整 RT 令牌", () => copyRowRt(account, null));
  addItem("复制全套凭据", () => copyRowBundle(account, hasRt, null));
  addSep();
  addItem("快速编辑备注…", async () => {
    const next = await appPrompt("备注内容（留空清除）：", account.notes || "", { title: `编辑备注 · ${account.email}` });
    if (next === null) return;
    try {
      await invoke("quick_update_account", { accountId: account.id, notes: next.trim() });
      await loadWorkspace();
      message("备注已更新。");
    } catch (err) {
      message(String(err.message || err), true);
    }
  });
  addItem("移入自定义分组…", () => openCustomGroupDialog({ mode: "assign", accountIds: [account.id] }));
  addItem(tags.includes("人脸") ? "取消「人脸」标记" : "标记「人脸」", () => toggleQuickTag(account, "人脸"), { active: tags.includes("人脸") });
  addItem(tags.includes("无法降级") ? "取消「仅扫码」标记" : "标记「仅扫码」", () => toggleQuickTag(account, "无法降级"), { active: tags.includes("无法降级") });
  addItem(tags.includes("缺生日") ? "取消「缺生日」标记" : "标记「缺生日」", () => toggleQuickTag(account, "缺生日"), { active: tags.includes("缺生日") });
  addSep();
  if (hasRt) addItem("一键测 RT / 查额度", () => testAccountRt(account));
  addItem("后台读资料（地区 / 付款 / 年龄）", () => probeProfileInfo(account));
  addItem("探测 Google 家庭组", () => probeFamilyGroupForAccount(account));
  if (account.paymentProfileStatus !== "no_profile") {
    addItem("自动关闭付款资料…", () => closeAccountPaymentProfileFromRow(account), { danger: true });
  }
  addItem("编辑完整详情", () => editAccount(account));
  addItem("删除该账号…", () => {
    state.editing = account;
    openDeleteConfirm();
  }, { danger: true });

  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  const maxX = Math.max(8, window.innerWidth - rect.width - 10);
  const maxY = Math.max(8, window.innerHeight - rect.height - 10);
  menu.style.left = `${Math.min(clientX, maxX)}px`;
  menu.style.top = `${Math.min(clientY, maxY)}px`;
}

async function closeAccountPaymentProfileFromRow(account) {
  if (!account) return;
  if (state.running.has(account.id)) {
    message(`${account.email} 的独立浏览器正在运行，请先关闭窗口后再自动关闭付款资料。`, true);
    return;
  }
  const ok = window.confirm(
    `确认永久关闭 ${account.email} 的 Google Payments 付款资料吗？\n\n`
    + "关闭操作不可撤销（如有 Google Play 免费试用将立即失效；若存在活跃订阅或未结余额，Google 会自动阻止关闭）。",
  );
  if (!ok) return;
  message(`正在屏外自动重验并关闭 ${account.email} 的付款资料（约 15–30 秒）…`);
  try {
    const res = await invoke("close_payment_profile", { accountId: account.id });
    await loadWorkspace();
    if (res.ok) {
      message(`✓ ${account.email}：${res.message || "已关闭付款资料"}`);
    } else {
      message(`${account.email} 关闭付款资料未完成：${res.message || res.status}`, true);
    }
  } catch (err) {
    message(`${account.email} 关闭付款资料失败：` + String(err.message || err), true);
  }
}

async function toggleQuickTag(account, tag) {
  try {
    const res = await invoke("account_toggle_tag", { accountId: account.id, tag });
    await loadWorkspace();
    message(res.active ? `已为 ${account.email} 添加「${tag}」标记。` : `已取消 ${account.email} 的「${tag}」标记。`);
  } catch (err) {
    message(String(err.message || err), true);
  }
}

document.addEventListener("click", () => {
  closeAllDropdowns();
  closeRowContextMenu();
});
byId("table-scroll")?.addEventListener("scroll", closeRowContextMenu, { passive: true });

// 4) 紧凑 / 舒适行距切换 + 列显示控制
function applyDensityUi() {
  const sheet = document.querySelector(".sheet");
  const btn = byId("density-toggle-btn");
  const isCompact = state.density === "compact";
  if (sheet) sheet.classList.toggle("is-compact-rows", isCompact);
  if (btn) {
    btn.classList.toggle("is-active", isCompact);
    btn.textContent = isCompact ? "舒适视图" : "紧凑视图";
  }
}

byId("density-toggle-btn")?.addEventListener("click", () => {
  state.density = state.density === "compact" ? "comfortable" : "compact";
  try { localStorage.setItem("caw.density", state.density); } catch { /* ignore */ }
  applyDensityUi();
});

function applyHiddenColumnsUi() {
  const sheet = document.querySelector(".sheet");
  if (!sheet) return;
  for (const key of ["proxy", "browser", "quota"]) {
    const hidden = state.hiddenCols.has(key);
    sheet.classList.toggle(`hide-col-${key}`, hidden);
    const cb = document.querySelector(`#column-toggle-menu input[data-col-key="${key}"]`);
    if (cb) cb.checked = !hidden;
  }
}

for (const cb of document.querySelectorAll("#column-toggle-menu input[data-col-key]")) {
  cb.addEventListener("change", () => {
    const key = cb.dataset.colKey;
    if (!key) return;
    if (cb.checked) state.hiddenCols.delete(key);
    else state.hiddenCols.add(key);
    try { localStorage.setItem("caw.hiddenCols", JSON.stringify([...state.hiddenCols])); } catch { /* ignore */ }
    applyHiddenColumnsUi();
  });
}

// 5) 表头点击排序同步
function syncSortHeaderIndicators() {
  for (const btn of document.querySelectorAll(".th-sort-btn")) {
    const col = btn.dataset.sortCol;
    const arrow = btn.querySelector(".th-sort-arrow");
    if (!arrow) continue;
    let label = "";
    if (col === "account") {
      if (state.sort === "email_asc") label = "A→Z";
      else if (state.sort === "imported_desc") label = "↓新";
      else if (state.sort === "imported_asc") label = "↑旧";
    } else if (col === "browser") {
      if (state.sort === "recent_open") label = "↓近";
      else if (state.sort === "stale_first") label = "↑久";
    } else if (col === "quota") {
      if (state.sort === "quota_high") label = "↓高";
      else if (state.sort === "quota_low") label = "↑低";
      else if (state.sort === "expiry_soon") label = "到期";
    }
    arrow.textContent = label;
    btn.classList.toggle("is-sorted", Boolean(label));
  }
}

for (const btn of document.querySelectorAll(".th-sort-btn")) {
  btn.addEventListener("click", () => {
    const col = btn.dataset.sortCol;
    const cycles = {
      account: ["email_asc", "imported_desc", "imported_asc"],
      browser: ["recent_open", "stale_first"],
      quota: ["quota_high", "quota_low", "expiry_soon"],
    };
    const list = cycles[col];
    if (!list) return;
    const idx = list.indexOf(state.sort);
    state.sort = list[(idx + 1) % list.length];
    state.page = 1;
    byId("sort-select").value = state.sort;
    try { localStorage.setItem("caw.sort", state.sort); } catch { /* ignore */ }
    syncSortHeaderIndicators();
    render();
  });
}

// 6) 后台批量任务胶囊按钮绑定
for (const minBtn of document.querySelectorAll(".bg-min-btn[data-bg-task]")) {
  minBtn.addEventListener("click", () => bgTaskManager.minimize(minBtn.dataset.bgTask));
}
byId("bg-capsule-expand")?.addEventListener("click", () => bgTaskManager.expand());
byId("bg-capsule-stop")?.addEventListener("click", () => bgTaskManager.stopMinimized());

// 7) 主题化确认 / 输入弹层事件
const appPromptDialog = byId("app-prompt-dialog");
function closeAppPrompt(result) {
  if (appPromptDialog?.open) appPromptDialog.close();
  if (appPromptResolver) {
    const fn = appPromptResolver;
    appPromptResolver = null;
    fn(result);
  }
}
byId("app-prompt-form")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const isInput = appPromptDialog?.dataset.mode === "input";
  closeAppPrompt(isInput ? byId("app-prompt-input").value : true);
});
byId("app-prompt-cancel")?.addEventListener("click", () => {
  closeAppPrompt(appPromptDialog?.dataset.mode === "input" ? null : false);
});
byId("app-prompt-close")?.addEventListener("click", () => {
  closeAppPrompt(appPromptDialog?.dataset.mode === "input" ? null : false);
});
appPromptDialog?.addEventListener("cancel", (e) => {
  e.preventDefault();
  closeAppPrompt(appPromptDialog?.dataset.mode === "input" ? null : false);
});

// 8) 回收站 / 撤销恢复逻辑
const trashDialog = byId("trash-dialog");
async function refreshTrashCount() {
  try {
    const res = await invoke("trash_list");
    const items = Array.isArray(res?.items) ? res.items : [];
    state.trashCount = items.length;
    const quickBtn = byId("trash-quick-btn");
    if (quickBtn) {
      quickBtn.hidden = items.length === 0;
      quickBtn.textContent = `回收站 (${items.length})`;
    }
    return items;
  } catch {
    return [];
  }
}

async function restoreTrashBatch(batchId, trashIds = []) {
  try {
    const res = await invoke("trash_restore", { batchId, trashIds });
    await loadWorkspace();
    await refreshTrashCount();
    if (trashDialog?.open) await renderTrashDialogList();
    if (res.restoredCount > 0) {
      message(`✓ 已成功恢复 ${res.restoredCount} 个账号${res.skippedCount ? `（跳过 ${res.skippedCount} 个同邮箱冲突）` : ""}。`);
    } else {
      message(`未能恢复账号${res.skipped?.[0]?.reason ? `：${res.skipped[0].reason}` : ""}。`, true);
    }
  } catch (err) {
    message("恢复失败：" + String(err.message || err), true);
  }
}

async function renderTrashDialogList() {
  const listEl = byId("trash-list");
  if (!listEl) return;
  const items = await refreshTrashCount();
  listEl.replaceChildren();
  byId("trash-clear-btn").disabled = items.length === 0;
  if (items.length === 0) {
    listEl.append(node("div", "回收站为空（删除账号后会自动在此保留 7 天可恢复快照）。", "trash-empty"));
    return;
  }
  for (const item of items) {
    const row = node("div", "", "trash-row");
    const info = node("div", "", "trash-info");
    const top = node("div", "", "trash-top");
    top.append(node("strong", item.email, "mono"));
    if (item.accountGroup) top.append(node("span", item.accountGroup, "chip chip-custom-group"));
    if (item.hadSecrets) top.append(node("span", "含密码/2FA", "chip chip-muted"));
    if (item.hadRt) top.append(node("span", "含 RT", "chip chip-ag-ok"));
    const dt = item.deletedAt ? localizedDate.format(new Date(item.deletedAt)) : "";
    info.append(top, node("div", `删除于 ${dt}${item.name ? ` · ${item.name}` : ""}`, "cell-secondary"));
    const restoreBtn = button("恢复", "mini-btn", () => restoreTrashBatch("", [item.trashId]));
    row.append(info, restoreBtn);
    listEl.append(row);
  }
}

async function openTrashDialog() {
  byId("trash-feedback").textContent = "";
  await renderTrashDialogList();
  if (!trashDialog.open) trashDialog.showModal();
}

byId("trash-bin-button")?.addEventListener("click", openTrashDialog);
byId("trash-quick-btn")?.addEventListener("click", openTrashDialog);
byId("trash-close")?.addEventListener("click", () => trashDialog.close());
byId("trash-done")?.addEventListener("click", () => trashDialog.close());
byId("trash-clear-btn")?.addEventListener("click", async () => {
  const ok = await appConfirm("确定彻底清空回收站快照吗？清空后将无法再撤销恢复。", {
    title: "清空回收站",
    confirmText: "清空",
    danger: true,
  });
  if (!ok) return;
  await invoke("trash_clear");
  await renderTrashDialogList();
  message("回收站已清空。");
});

// 9) 快速命令面板 (Ctrl+K)
const cmdDialog = byId("command-palette-dialog");
const cmdInput = byId("cmd-palette-input");
const cmdList = byId("cmd-palette-list");
let cmdEntries = [];
let cmdActiveIdx = 0;

function buildCommandPaletteEntries(queryText) {
  const q = String(queryText || "").trim().toLowerCase();
  const staticCommands = [
    { kind: "cmd", title: "新增账号", sub: "Ctrl+N · 添加新 Google 账号", keywords: "add new xinzeng 新增 账号", run: () => editAccount(null) },
    { kind: "cmd", title: "打开验证队列", sub: "串行 / 并发短信验证队列面板", keywords: "queue verify 队列 验证", run: () => openVerifyQueueDialog() },
    { kind: "cmd", title: "批量探测验证方式并分类", sub: "极速直连识别接码 / 人脸 / 仅扫码", keywords: "probe verify 探测 验证 分类", run: () => openProbeVerifyDialog() },
    { kind: "cmd", title: "批量自动补填生日", sub: "为「缺生日」账号自动填成年日期", keywords: "birthday 生日 补填", run: () => openBatchBirthdayDialog() },
    { kind: "cmd", title: "批量测 RT / 额度", sub: "检测反重力状态与实时额度", keywords: "rt quota 测 额度", run: () => rtPanel.openBatch({ mode: "check" }) },
    { kind: "cmd", title: "批量测地区 / 付款 / 家庭", sub: "屏外读取关联地区、付款资料与家庭组", keywords: "region payment family 地区 付款 家庭", run: () => openBatchProbeDialog() },
    { kind: "cmd", title: "批量自动关闭付款资料", sub: "自动过 2FA/密码重验并批量关闭 Google 付款资料", keywords: "close payment profile 关闭 付款资料 支付资料", run: () => openClosePaymentDialog() },
    { kind: "cmd", title: "后台自动授权", sub: "屏外自动登录 + 2FA 换取 RT", keywords: "oauth auth 授权 自动", run: () => openAutoOAuthDialog("", { mode: "oauth" }) },
    { kind: "cmd", title: "后台自动登录浏览器（自带 RT 号）", sub: "屏外自动登录 Google 留存浏览器登录态，不改动已有 RT", keywords: "auto login browser 自动登录 浏览器 rt", run: () => openAutoLoginDialog() },
    { kind: "cmd", title: "打开 5sim 接码助手", sub: "配置 5sim API Key / 国家 / 运营商", keywords: "5sim sms 接码", run: () => openFiveSimDialog() },
    { kind: "cmd", title: "代理池管理", sub: "导入、测速与分配独立代理节点", keywords: "proxy 代理 代理池", run: () => openProxyPoolDialog() },
    { kind: "cmd", title: "全局设置与托盘 / 主题", sub: "默认启动页、防关联、系统托盘与主题色", keywords: "settings tray theme 设置 托盘 主题", run: () => openSettingsDialog() },
    { kind: "cmd", title: "最近删除 / 撤销恢复", sub: "查看 7 天内已删账号并一键还原", keywords: "trash undo restore 回收站 撤销 恢复", run: () => openTrashDialog() },
    { kind: "cmd", title: state.density === "compact" ? "切换为舒适视图" : "切换为紧凑视图", sub: "调节列表行高与每屏可见条数", keywords: "density compact 紧凑 舒适 密度", run: () => byId("density-toggle-btn")?.click() },
  ];

  const matchedCmds = q
    ? staticCommands.filter((c) => `${c.title} ${c.sub} ${c.keywords}`.toLowerCase().includes(q))
    : staticCommands.slice(0, 6);

  const matchedAccounts = state.accounts
    .filter((a) => {
      if (!q) return true;
      const hay = `${a.email} ${a.name || ""} ${a.accountGroup || ""} ${(a.tags || []).join(" ")} ${a.notes || ""}`.toLowerCase();
      return hay.includes(q);
    })
    .slice(0, q ? 12 : 6)
    .map((acc) => ({
      kind: "account",
      account: acc,
      title: acc.email,
      sub: [
        acc.name,
        acc.accountGroup ? `分组:${acc.accountGroup}` : "",
        state.running.has(acc.id) ? "● 运行中" : "",
        acc.region || "",
        (acc.tags || []).join("/"),
      ].filter(Boolean).join(" · ") || "账号",
      run: (ev) => {
        if (ev?.shiftKey) openFloatingFor(acc.id);
        else if (ev?.altKey) editAccount(acc);
        else openAccount(acc);
      },
    }));

  return q ? [...matchedAccounts, ...matchedCmds] : [...matchedAccounts, ...matchedCmds];
}

function renderCommandPaletteList() {
  if (!cmdList) return;
  cmdList.replaceChildren();
  if (cmdEntries.length === 0) {
    cmdList.append(node("div", "没有匹配的账号或命令。", "cmd-empty"));
    return;
  }
  if (cmdActiveIdx >= cmdEntries.length) cmdActiveIdx = 0;
  cmdEntries.forEach((entry, idx) => {
    const item = node("button", "", "cmd-item" + (idx === cmdActiveIdx ? " is-active" : ""));
    item.type = "button";
    item.role = "option";
    item.setAttribute("aria-selected", idx === cmdActiveIdx ? "true" : "false");
    const badge = node("span", entry.kind === "account" ? "账号" : "命令", "cmd-kind" + (entry.kind === "account" ? " is-acc" : ""));
    const body = node("div", "", "cmd-item-body");
    body.append(node("span", entry.title, "cmd-item-title" + (entry.kind === "account" ? " mono" : "")));
    body.append(node("span", entry.sub, "cmd-item-sub"));
    item.append(badge, body);
    item.addEventListener("mouseenter", () => {
      cmdActiveIdx = idx;
      for (const el of cmdList.children) el.classList.remove("is-active");
      item.classList.add("is-active");
    });
    item.addEventListener("click", (ev) => {
      cmdDialog.close();
      entry.run(ev);
    });
    cmdList.append(item);
  });
  cmdList.children[cmdActiveIdx]?.scrollIntoView({ block: "nearest" });
}

function openCommandPalette() {
  if (!cmdDialog) return;
  closeAllDropdowns();
  closeRowContextMenu();
  cmdInput.value = "";
  cmdActiveIdx = 0;
  cmdEntries = buildCommandPaletteEntries("");
  renderCommandPaletteList();
  if (!cmdDialog.open) cmdDialog.showModal();
  cmdInput.focus();
}

byId("cmd-palette-btn")?.addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openCommandPalette();
});
cmdInput?.addEventListener("input", () => {
  cmdActiveIdx = 0;
  cmdEntries = buildCommandPaletteEntries(cmdInput.value);
  renderCommandPaletteList();
});
cmdInput?.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (cmdEntries.length) {
      cmdActiveIdx = (cmdActiveIdx + 1) % cmdEntries.length;
      renderCommandPaletteList();
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (cmdEntries.length) {
      cmdActiveIdx = (cmdActiveIdx - 1 + cmdEntries.length) % cmdEntries.length;
      renderCommandPaletteList();
    }
  } else if (e.key === "Enter") {
    e.preventDefault();
    const hit = cmdEntries[cmdActiveIdx];
    if (hit) {
      cmdDialog.close();
      hit.run(e);
    }
  }
});

// 10) 点击弹窗外侧遮罩关闭（若为运行中的批量任务弹窗则自动收起至后台胶囊，不丢进度）
for (const dlg of document.querySelectorAll("dialog")) {
  dlg.addEventListener("click", (e) => {
    if (e.target !== dlg) return;
    if (dlg === appPromptDialog) {
      closeAppPrompt(appPromptDialog.dataset.mode === "input" ? null : false);
      return;
    }
    const runningTaskId = bgTaskManager.isDialogRunning(dlg);
    if (runningTaskId) {
      bgTaskManager.minimize(runningTaskId);
      return;
    }
    dlg.close();
  });
}

// 11) 全局键盘快捷键：Ctrl+K 命令面板 / Ctrl+F 搜索 / Ctrl+N 新增 / Esc 清理
document.addEventListener("keydown", (event) => {
  const openModal = document.querySelector("dialog[open]");
  const tag = String(event.target?.tagName || "").toLowerCase();
  const inInput = tag === "input" || tag === "textarea" || tag === "select" || event.target?.isContentEditable;

  if (event.ctrlKey && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (cmdDialog?.open) cmdDialog.close();
    else if (!openModal) openCommandPalette();
    return;
  }
  if (!openModal && !inInput && event.key === "/" && !event.ctrlKey && !event.altKey && !event.metaKey) {
    event.preventDefault();
    openCommandPalette();
    return;
  }
  if (event.ctrlKey && event.key.toLowerCase() === "f" && !openModal) {
    event.preventDefault();
    const s = byId("search");
    s.focus();
    s.select();
    return;
  }
  if (event.ctrlKey && event.key.toLowerCase() === "n" && !openModal) {
    event.preventDefault();
    editAccount(null);
    return;
  }
  if (event.ctrlKey && event.key === "\\" && !openModal) {
    event.preventDefault();
    toggleSidebarCollapsed();
    return;
  }
  if (event.key === "Escape" && !openModal) {
    const anyMenuOpen = !byId("row-context-menu")?.hidden || [...document.querySelectorAll(".dropdown-menu")].some((m) => !m.hidden);
    if (anyMenuOpen) {
      closeAllDropdowns();
      closeRowContextMenu();
      return;
    }
    if (state.inspectedAccountId) {
      closeInspector();
      return;
    }
    if (state.query) {
      state.query = "";
      state.page = 1;
      byId("search").value = "";
      render();
      return;
    }
    if (state.selected.size > 0) {
      state.selected.clear();
      render();
    }
  }
});

// 12) macOS 风格账号快览小弹窗 (Quick Look Inspector)
function closeInspector() {
  state.inspectedAccountId = "";
  const backdrop = byId("account-inspector-backdrop");
  if (backdrop) backdrop.hidden = true;
  for (const tr of document.querySelectorAll("#account-list tr.is-inspected")) {
    tr.classList.remove("is-inspected");
  }
}

function openInspector(accountId) {
  if (!accountId) {
    closeInspector();
    return;
  }
  state.inspectedAccountId = accountId;
  for (const tr of document.querySelectorAll("#account-list tr[data-account-id]")) {
    tr.classList.toggle("is-inspected", tr.dataset.accountId === accountId);
  }
  renderInspector();
}

function renderInspector() {
  const backdrop = byId("account-inspector-backdrop");
  const body = byId("inspector-body");
  if (!backdrop || !body) return;
  const account = state.accounts.find((a) => a.id === state.inspectedAccountId);
  if (!account) {
    closeInspector();
    return;
  }
  const sec = state.secretsMap.get(account.id);
  const rtSum = rtPanel.getSummary(account.id);
  const running = state.running.has(account.id);
  const hasRt = rtPanel.hasToken(account.id);
  const poolEntry = findPoolEntry(account.proxyId);
  const unified = computeUnifiedStatus(account, rtSum, isBasicGeminiOnly(account));

  const dotEl = byId("insp-dot");
  if (dotEl) {
    dotEl.className = "mac-title-dot " + unified.cls;
  }
  if (byId("insp-title")) byId("insp-title").textContent = account.name || account.email;
  if (byId("insp-sub")) {
    byId("insp-sub").textContent = account.name ? account.email : (rtSum?.tierLabel || "");
  }
  const statusPillEl = byId("insp-status-pill");
  if (statusPillEl) {
    statusPillEl.className = "mac-title-status " + unified.cls;
    statusPillEl.textContent = unified.label;
  }

  body.replaceChildren();

  // 1. 高频快捷操作区（macOS 拼色胶囊网格）
  const actGrid = node("div", "", "insp-actions-grid");
  const engineReady = isEngineReady(account.browserEngine);
  const openBtn = button(running ? "关闭浏览器" : "打开浏览器", "insp-act" + (running ? " is-danger" : " is-primary"), () => (running ? closeAccount(account) : openAccount(account)));
  openBtn.disabled = !running && !engineReady;
  actGrid.append(openBtn);

  const floatBtn = button("弹出小浮窗", "insp-act", () => openFloatingFor(account.id));
  actGrid.append(floatBtn);

  if (!state.minimalMode) {
    actGrid.append(button("切号 AG", "insp-act is-info", () => openAntigravitySwitchDialog(account)));
    const verBtn = button("验证反重力", "insp-act is-violet", () => verifyAntigravity(account));
    verBtn.disabled = !engineReady;
    actGrid.append(verBtn);
    const rtTestBtn = button(state.checkingRt.has(account.id) ? "检测中…" : "测 RT 额度", "insp-act is-emerald", () => (hasRt ? testAccountRt(account) : rtPanel.open(account)));
    rtTestBtn.disabled = state.checkingRt.has(account.id);
    actGrid.append(rtTestBtn);
  }
  const editFullBtn = button("编辑详情", "insp-act", () => {
    closeInspector();
    editAccount(account);
  });
  actGrid.append(editFullBtn);
  body.append(actGrid);

  // 2. macOS 分组白卡 — 快捷凭据
  const credSec = node("section", "", "mac-group-sec");
  credSec.append(node("div", "快捷凭据", "mac-group-label"));
  const credGrid = node("div", "", "insp-cred-grid");
  const addCred = (label, sub, onClick, disabled = false) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "insp-cred-btn";
    b.disabled = disabled;
    b.append(node("span", label), node("span", sub, "insp-cred-sub"));
    b.addEventListener("click", () => onClick(b));
    credGrid.append(b);
  };
  addCred("复制邮箱", "Email", () => copyText(account.email, "邮箱 " + account.email));
  addCred("复制密码", sec?.hasPassword ? "已存" : "未存", (btn) => copyRowPassword(account, btn), !sec?.hasPassword);
  addCred("复制 2FA", sec?.hasTotp ? `${remainingSeconds(sec.totpPeriod || 30)}s` : "未存", (btn) => copyRowTotp(account, btn), !sec?.hasTotp);
  addCred("复制 RT", hasRt ? "已存" : "未存", (btn) => copyRowRt(account, btn), !hasRt);
  addCred("复制全套", "不含 RT", (btn) => copyRowBundle(account, false, btn));
  addCred("全套 + RT", hasRt ? "含 RT" : "无 RT", (btn) => copyRowBundle(account, true, btn), !hasRt);
  credSec.append(credGrid);
  body.append(credSec);

  // 3. macOS 分组白卡 — 状态与资产属性
  const infoSec = node("section", "", "mac-group-sec");
  const infoHead = node("div", "", "mac-group-head");
  infoHead.append(node("span", "状态与属性", "mac-group-label"));
  const probeTools = node("div", "", "mac-group-tools");
  const pBtn = button(state.probingProfile.has(account.id) ? "读取中…" : "读资料", "text-button", () => probeProfileInfo(account));
  pBtn.disabled = state.probingProfile.has(account.id) || !engineReady;
  const fBtn = button(state.probingFamily.has(account.id) ? "探测中…" : "查家庭", "text-button", () => probeFamilyGroupForAccount(account));
  fBtn.disabled = state.probingFamily.has(account.id) || !engineReady;
  const cBtn = button(state.probingCredits.has(account.id) ? "测积分中…" : "测积分", "text-button", () => probeCreditsForAccount(account));
  cBtn.disabled = state.probingCredits.has(account.id) || !engineReady;
  probeTools.append(pBtn, fBtn, cBtn);
  infoHead.append(probeTools);
  infoSec.append(infoHead);

  const kvCard = node("div", "", "mac-inset-card");
  const addKv = (k, v, pillCls = "") => {
    const rowEl = node("div", "", "mac-kv-row");
    rowEl.append(node("span", k, "insp-k"));
    if (pillCls) {
      rowEl.append(node("span", v || "—", pillCls));
    } else {
      rowEl.append(node("span", v || "—", "insp-v"));
    }
    kvCard.append(rowEl);
  };
  addKv("当前状态", unified.label, "mac-title-status " + unified.cls);
  const tierVal = rtSum?.tierLabel || account.subscription || "普通账号";
  const tierPillCls = /ultra/i.test(tierVal) ? "tier-badge is-ultra" : (/\bpro\b/i.test(tierVal) ? "tier-badge is-pro" : "");
  addKv("订阅等级", tierVal, tierPillCls);
  addKv("关联地区（反重力）", account.region || "未检测");
  addKv("账号分组", account.accountGroup || "未分组");
  const payText = account.paymentProfileStatus === "has_profile"
    ? `有付款资料${account.paymentCountry ? ` (${account.paymentCountry})` : " (国家待查)"}`
    : (account.paymentProfileStatus === "no_profile" ? "无付款资料（万能白卡 · 可进任意家庭组）" : "未检测");
  addKv("付款资料（家庭组）", payText);
  const famSlotInfo = Number.isInteger(account.familyRemainingSlots) && account.familyRemainingSlots >= 0
    ? ` · 剩 ${account.familyRemainingSlots} 位`
    : "";
  addKv("家庭组", account.familyGroupName || account.familyGroupId ? `${account.familyRole === "manager" ? "母号" : "子号"} · ${account.familyGroupName || account.familyGroupId}${famSlotInfo}` : "未入组");
  const hasFlowVal = hasCreditValue(account.flowCredits);
  const flowVal = hasFlowVal
    ? `${account.flowCredits}${account.flowTotalCredits > 0 ? ` / ${account.flowTotalCredits}` : ""} 积分${account.flowTier ? ` (${account.flowTier})` : ""}`
    : "未检测";
  addKv("Google Flow 积分", flowVal, hasFlowVal && Number(account.flowCredits) > 0 ? "credit-pill is-flow" : "");
  const hasColabVal = hasCreditValue(account.colabCcu);
  const colabVal = hasColabVal
    ? `${account.colabCcu} CCU · ${account.colabTier || "Free"}${(account.colabEligibleGpus || []).length ? ` (${account.colabEligibleGpus.join("/")})` : ""}`
    : "未检测";
  addKv("Google Colab 算力", colabVal, hasColabVal && Number(account.colabCcu) > 0 ? "credit-pill is-colab" : "");
  addKv("浏览器引擎", engineLabel(account.browserEngine));
  addKv("最近打开", account.lastOpenedAt ? localizedDate.format(new Date(account.lastOpenedAt)) : "从未打开");
  addKv("代理出口", account.networkMode === "proxy" ? `${poolEntry?.name || "独立代理"}${poolEntry?.host ? ` (${poolEntry.host})` : ""}` : (connection[account.networkMode] || "跟随系统"));
  if (account.recoveryEmail) addKv("辅助邮箱", account.recoveryEmail);
  infoSec.append(kvCard);
  body.append(infoSec);

  // 4. macOS 分组白卡 — 备注
  const noteSec = node("section", "", "mac-group-sec");
  const noteHead = node("div", "", "mac-group-head");
  noteHead.append(node("span", "备注", "mac-group-label"));
  noteHead.append(button("编辑备注", "text-button", async () => {
    const next = await appPrompt("备注内容（留空清除）：", account.notes || "", { title: `编辑备注 · ${account.email}` });
    if (next === null) return;
    await invoke("quick_update_account", { accountId: account.id, notes: next.trim() });
    await loadWorkspace();
    message("备注已更新。");
  }));
  noteSec.append(noteHead);
  noteSec.append(node("div", account.notes || "暂无备注", "insp-note-box"));
  body.append(noteSec);

  // 5. macOS 弹窗底栏
  const footBar = node("div", "", "mac-modal-footer");
  const footLeft = node("div", "", "mac-foot-left");
  const dcLabel = currentDefaultBrowserLabel();
  const isDc = Boolean(state.defaultChrome?.active && state.defaultChrome.activeAccountId === account.id);
  const dcBtn = button(isDc ? `恢复原默认 ${dcLabel}` : `设为默认 ${dcLabel}`, "insp-act", () => (isDc ? restoreDefaultChrome(true) : activateDefaultChromeFor(account)));
  const delBtn = button("删除账号", "insp-act is-danger", () => {
    closeInspector();
    state.editing = account;
    openDeleteConfirm();
  });
  footLeft.append(dcBtn, delBtn);
  const doneBtn = button("完成", "insp-act is-done", closeInspector);
  footBar.append(footLeft, doneBtn);
  body.append(footBar);

  backdrop.hidden = false;
}

byId("inspector-close")?.addEventListener("click", closeInspector);
byId("account-inspector-backdrop")?.addEventListener("click", (ev) => {
  if (ev.target === byId("account-inspector-backdrop")) closeInspector();
});
byId("inspector-float-tl")?.addEventListener("click", () => {
  if (state.inspectedAccountId) openFloatingFor(state.inspectedAccountId);
});
byId("inspector-edit-tl")?.addEventListener("click", () => {
  const account = state.accounts.find((a) => a.id === state.inspectedAccountId);
  if (account) {
    closeInspector();
    editAccount(account);
  }
});

applyDensityUi();
applyHiddenColumnsUi();
syncSortHeaderIndicators();

let _wsRefreshTimer = null;
if (window.accountWorkspace.onWorkspaceRefresh) {
  window.accountWorkspace.onWorkspaceRefresh(() => {
    if (_wsRefreshTimer) clearTimeout(_wsRefreshTimer);
    _wsRefreshTimer = setTimeout(() => {
      _wsRefreshTimer = null;
      loadWorkspace().catch(() => {});
      refreshRunning();
    }, 350);
  });
}
if (window.accountWorkspace.onOpenFiveSim) {
  window.accountWorkspace.onOpenFiveSim(() => {
    openFiveSimDialog().catch(() => {});
  });
}

loadWorkspace()
  .then(() => {
    refreshRunning();
    refreshTrashCount().catch(() => {});
    invoke("auto_quota_status").then((st) => {
      if (st) { Object.assign(autoQuotaUi, st); renderAutoQuotaUi(); }
    }).catch(() => {});
    refreshVerifyQueueStatus().catch(() => {});
    if (state.settings?.checkUpdatesEnabled !== false) {
      setTimeout(() => checkForAppUpdates(false).catch(() => {}), 3500);
    }
    setInterval(updateRowTotpCountdowns, 1000);
    setInterval(() => {
      if (document.hidden) return;
      refreshRunning();
      if (state.usage.localDate !== window.usagePanel.dayRange().date) {
        loadWorkspace().catch((error) => message(String(error), true));
      }
    }, 5000);
  })
  .catch((error) => message("无法加载账号工作台： " + String(error), true));

// ---------------------------------------------------------------- v0.11.0 交互控制器（OAuth导入测试 / 外部扩展 / 默认Chrome热切 / AG切号 / .cdeck备份 / 更新与双语）

function renderDefaultChromeBanner() {
  const banner = byId("default-chrome-banner");
  if (!banner) return;
  const dc = state.defaultChrome;
  const targetKind = state.settings?.defaultBrowserTarget || dc?.browserKind || "chrome";
  if (byId("dcb-target-browser")) byId("dcb-target-browser").value = targetKind;
  if (!dc || !dc.active) {
    banner.hidden = true;
    return;
  }
  const bLabel = dc.browserLabel || currentDefaultBrowserLabel();
  const sysDef = dc.systemDefaultBrowser || { isChrome: true, name: "", browserKind: "chrome" };
  const matchesSys = sysDef.browserKind ? sysDef.browserKind === (dc.browserKind || "chrome") : Boolean(sysDef.isChrome);
  const setDefBtn = byId("dcb-set-default-app");
  if (setDefBtn) setDefBtn.hidden = Boolean(matchesSys);
  byId("dcb-text").textContent = `★ 默认 ${bLabel} 已接管：${dc.activeEmail || dc.activeAccountId}`;
  byId("dcb-sub").textContent = !matchesSys && sysDef.name
    ? `⚠ 当前 Windows 系统默认浏览器是 ${sysDef.name}（非 ${bLabel}），外部链接仍会用 ${sysDef.name} 打开；可点「打开验证」或切换右侧热切目标。`
    : `原系统默认 ${bLabel} 数据已原子备份至 ${dc.originBackupPath || "兄弟目录"}，可点「打开验证」查看登录态或随时无损恢复。`;
  if (byId("dcb-open-verify")) byId("dcb-open-verify").textContent = `打开 ${bLabel} 验证`;
  if (byId("dcb-restore-writeback")) byId("dcb-restore-writeback").textContent = `写回并恢复原 ${bLabel}`;
  if (byId("dcb-restore-plain")) byId("dcb-restore-plain").textContent = `恢复原 ${bLabel}`;
  banner.hidden = false;
}

async function activateDefaultChromeFor(account) {
  if (!account) return;
  const browserKind = state.settings?.defaultBrowserTarget || "chrome";
  const bLabel = currentDefaultBrowserLabel(browserKind);
  if (state.running.has(account.id)) {
    message(`请先关闭 ${account.email} 的独立浏览器窗口后再设为默认 ${bLabel} 数据。`, true);
    return;
  }
  const hasPrev = Boolean(state.defaultChrome?.active && state.defaultChrome.activeAccountId !== account.id);
  const sysDef = state.defaultChrome?.systemDefaultBrowser;
  const matchesSys = sysDef?.browserKind ? sysDef.browserKind === browserKind : Boolean(sysDef?.isChrome);
  const defWarn = sysDef && !matchesSys && sysDef.name
    ? `\n⚠ 提示：你当前的 Windows 系统默认浏览器为「${sysDef.name}」（非 ${bLabel}），切换后可点顶部「打开 ${bLabel} 验证」或在全局设置里将热切目标改为对应浏览器。`
    : "";
  const ok = await appConfirm(
    `将 ${account.email} 的隔离登录态热切为系统默认 ${bLabel} 数据吗？\n\n`
    + (hasPrev
      ? `当前默认 ${bLabel} 为 ${state.defaultChrome.activeEmail}；原系统备份绝对保留不动。\n`
      : `首次切换会将原系统默认 ${bLabel} 数据原子重命名备份，绝不覆盖丢失。\n`)
    + `若系统默认 ${bLabel} 正在运行，将先安全关闭系统默认 ${bLabel}（不影响其他隔离账号窗口）。`
    + defWarn,
    { title: `设为系统默认 ${bLabel} 数据`, confirmText: "立即切换" },
  );
  if (!ok) return;
  try {
    message(`正在切换默认 ${bLabel} 为 ${account.email}…`);
    const res = await invoke("default_chrome_activate", {
      accountId: account.id,
      browserKind,
      writeBackPrevious: hasPrev,
      forceClose: true,
    });
    state.defaultChrome = res.status || state.defaultChrome;
    await loadWorkspace();
    message(`✓ 默认 ${bLabel} 已切换为 ${account.email}（同步 ${res.filesCopied || 0} 个登录态文件）`);
  } catch (err) {
    message(`切换默认 ${bLabel} 失败：` + String(err.message || err), true);
  }
}

async function restoreDefaultChrome(writeBackCurrent = false) {
  const dc = state.defaultChrome;
  const browserKind = dc?.browserKind || state.settings?.defaultBrowserTarget || "chrome";
  const bLabel = dc?.browserLabel || currentDefaultBrowserLabel(browserKind);
  if (!dc || !dc.active) {
    message(`当前未接管系统默认 ${bLabel}。`);
    return;
  }
  const ok = await appConfirm(
    `确定${writeBackCurrent ? "将当前浏览改动写回 " + dc.activeEmail + " 并" : ""}恢复原始系统默认 ${bLabel} 数据吗？\n\n`
    + `若系统默认 ${bLabel} 正在运行，将先自动关闭再原样移回原始 User Data 目录。`,
    { title: `恢复原默认 ${bLabel} 数据`, confirmText: writeBackCurrent ? "写回并恢复" : "立即恢复" },
  );
  if (!ok) return;
  try {
    message(`正在恢复原始系统默认 ${bLabel} 数据…`);
    const res = await invoke("default_chrome_restore", {
      browserKind,
      writeBackCurrent: Boolean(writeBackCurrent),
      forceClose: true,
    });
    state.defaultChrome = res.status || null;
    await loadWorkspace();
    message(`✓ 已 100% 无损恢复原始默认 Chrome 数据${res.wroteBackCurrent ? "（已回写账号改动）" : ""}。`);
  } catch (err) {
    message("恢复默认 Chrome 失败：" + String(err.message || err), true);
  }
}

byId("dcb-open-verify")?.addEventListener("click", async () => {
  try {
    await invoke("default_chrome_open_verify", { url: "https://myaccount.google.com/" });
    message("已使用系统默认 Chrome 打开 Google 账号页验证登录态。");
  } catch (err) {
    message(String(err.message || err), true);
  }
});
byId("dcb-set-default-app")?.addEventListener("click", async () => {
  try {
    await invoke("open_system_default_apps", {});
  } catch (err) {
    message(String(err.message || err), true);
  }
});
byId("dcb-restore-writeback")?.addEventListener("click", () => restoreDefaultChrome(true));
byId("dcb-restore-plain")?.addEventListener("click", () => restoreDefaultChrome(false));
byId("set-default-chrome-from-detail")?.addEventListener("click", () => {
  if (!state.editing) return;
  const isDc = Boolean(state.defaultChrome?.active && state.defaultChrome.activeAccountId === state.editing.id);
  if (isDc) restoreDefaultChrome(true);
  else activateDefaultChromeFor(state.editing);
});

// 顶栏「批量导入」一键直达 + 「+ 新增账号」弹窗顶部 Tab 切换
byId("quick-batch-import-btn")?.addEventListener("click", () => openCardsImportDialog());
byId("acc-mode-batch-btn")?.addEventListener("click", () => {
  accountDialog.close();
  openCardsImportDialog();
});

// 侧栏中/英一键切换
byId("quick-lang-toggle")?.addEventListener("click", async () => {
  const nextLang = state.uiLanguage === "en-US" ? "zh-CN" : "en-US";
  state.uiLanguage = nextLang;
  window.cdeckI18n?.setLanguage(nextLang);
  const btn = byId("quick-lang-toggle");
  if (btn) btn.textContent = nextLang === "en-US" ? "中文" : "EN";
  try {
    await invoke("settings_save", { uiLanguage: nextLang });
  } catch { /* ignore */ }
});

// OAuth 一键本机识别、口令复制/粘贴与傻瓜向导
async function runOAuthLocalAutoDetect({ pickDir = false, feedbackEl = null, buttonEl = null, closeWizardOnOk = false } = {}) {
  const fb = feedbackEl || byId("set-oauth-test-result");
  if (buttonEl) buttonEl.disabled = true;
  if (fb) {
    fb.hidden = false;
    fb.className = "cell-secondary";
    fb.textContent = "正在扫描本机 Antigravity 并向 Google 在线核验凭据（约 1 秒）…";
  }
  try {
    const res = await invoke("oauth_client_detect_local", { pickDir, autoSave: true });
    if (res?.canceled) {
      if (fb) fb.hidden = true;
      return false;
    }
    if (res?.availability) state.oauthLocalAvailability = res.availability;
    if (res?.ok) {
      state.oauthClient = res.summary || state.oauthClient;
      renderOAuthClientSettingsUi(state.oauthClient);
      if (fb) {
        fb.className = "cell-secondary is-ok";
        fb.textContent = res.message || "✓ 已自动识别并加密保存 OAuth 客户端凭据！";
      }
      message(res.message || "✓ OAuth 客户端已 1 秒自动配好！");
      if (closeWizardOnOk) {
        const retry = oauthWizardPendingRetry;
        oauthWizardPendingRetry = null;
        byId("oauth-wizard-dialog")?.close();
        if (typeof retry === "function") setTimeout(() => retry(), 80);
      }
      return true;
    }
    if (fb) {
      fb.className = "cell-secondary is-err";
      fb.textContent = "✕ " + (res?.message || "未找到可用的本机 OAuth 客户端");
    }
    return false;
  } catch (err) {
    if (fb) {
      fb.className = "cell-secondary is-err";
      fb.textContent = "✕ 自动识别失败：" + String(err.message || err);
    }
    return false;
  } finally {
    if (buttonEl) buttonEl.disabled = false;
  }
}

async function applyOAuthQuickPaste(rawText, { feedbackEl = null, clearInputEl = null, closeWizardOnOk = false } = {}) {
  const fb = feedbackEl || byId("set-oauth-test-result");
  const text = String(rawText || "").trim();
  if (!text) {
    if (fb) { fb.hidden = false; fb.className = "cell-secondary is-err"; fb.textContent = "请先粘贴 cdeck-oauth:// 配置口令、JSON 或 client_id/secret。"; }
    return false;
  }
  try {
    const res = await invoke("oauth_client_import_json", { text, autoSave: true });
    state.oauthClient = res.summary || state.oauthClient;
    renderOAuthClientSettingsUi(state.oauthClient);
    if (clearInputEl) clearInputEl.value = "";
    if (fb) {
      fb.hidden = false;
      fb.className = "cell-secondary is-ok";
      fb.textContent = `✓ 已识别并加密保存（来源：${res.parsed?.sourceType === "share_token" ? "配置口令" : (res.parsed?.sourceType || "粘贴文本")}）`;
    }
    message("✓ OAuth 配置已保存！");
    if (closeWizardOnOk) {
      const retry = oauthWizardPendingRetry;
      oauthWizardPendingRetry = null;
      byId("oauth-wizard-dialog")?.close();
      if (typeof retry === "function") setTimeout(() => retry(), 80);
    }
    return true;
  } catch (err) {
    if (fb) {
      fb.hidden = false;
      fb.className = "cell-secondary is-err";
      fb.textContent = "✕ " + String(err.message || err);
    }
    return false;
  }
}

byId("detect-oauth-local-btn")?.addEventListener("click", () => {
  runOAuthLocalAutoDetect({ pickDir: false, feedbackEl: byId("set-oauth-test-result"), buttonEl: byId("detect-oauth-local-btn") });
});
byId("detect-oauth-pick-btn")?.addEventListener("click", () => {
  runOAuthLocalAutoDetect({ pickDir: true, feedbackEl: byId("set-oauth-test-result"), buttonEl: byId("detect-oauth-pick-btn") });
});
byId("apply-oauth-quick-paste-btn")?.addEventListener("click", () => {
  const inp = byId("set-oauth-quick-paste");
  applyOAuthQuickPaste(inp?.value || "", { feedbackEl: byId("set-oauth-test-result"), clearInputEl: inp });
});
byId("copy-oauth-share-btn")?.addEventListener("click", async () => {
  const testEl = byId("set-oauth-test-result");
  try {
    const res = await invoke("oauth_client_export_share_token");
    await navigator.clipboard.writeText(res.token);
    if (testEl) {
      testEl.hidden = false;
      testEl.className = "cell-secondary is-ok";
      testEl.textContent = "✓ 已复制一行配置口令（cdeck-oauth://...），发给群友粘贴即可 1 秒配好（含你的 OAuth 客户端信息，请仅在内部分享）。";
    }
    message("✓ 已复制 OAuth 配置口令到剪贴板。");
  } catch (err) {
    if (testEl) {
      testEl.hidden = false;
      testEl.className = "cell-secondary is-err";
      testEl.textContent = "✕ " + String(err.message || err);
    }
  }
});

// 傻瓜向导弹窗按钮绑定
byId("ow-detect-btn")?.addEventListener("click", () => {
  runOAuthLocalAutoDetect({ pickDir: false, feedbackEl: byId("ow-feedback"), buttonEl: byId("ow-detect-btn"), closeWizardOnOk: true });
});
byId("ow-pick-dir-btn")?.addEventListener("click", () => {
  runOAuthLocalAutoDetect({ pickDir: true, feedbackEl: byId("ow-feedback"), buttonEl: byId("ow-pick-dir-btn"), closeWizardOnOk: true });
});
byId("ow-paste-apply-btn")?.addEventListener("click", () => {
  const inp = byId("ow-paste-input");
  applyOAuthQuickPaste(inp?.value || "", { feedbackEl: byId("ow-feedback"), clearInputEl: inp, closeWizardOnOk: true });
});
byId("ow-import-file-btn")?.addEventListener("click", async () => {
  const fb = byId("ow-feedback");
  try {
    const res = await invoke("oauth_client_import_json", { autoSave: true });
    if (res?.canceled) return;
    state.oauthClient = res.summary || state.oauthClient;
    renderOAuthClientSettingsUi(state.oauthClient);
    message("✓ OAuth 客户端 JSON 导入成功。");
    const retry = oauthWizardPendingRetry;
    oauthWizardPendingRetry = null;
    byId("oauth-wizard-dialog")?.close();
    if (typeof retry === "function") setTimeout(() => retry(), 80);
  } catch (err) {
    if (fb) { fb.hidden = false; fb.className = "cell-secondary is-err"; fb.textContent = "✕ " + String(err.message || err); }
  }
});
byId("ow-open-settings")?.addEventListener("click", () => {
  oauthWizardPendingRetry = null;
  byId("oauth-wizard-dialog")?.close();
  openSettingsDialog();
});
byId("ow-close")?.addEventListener("click", () => { oauthWizardPendingRetry = null; byId("oauth-wizard-dialog")?.close(); });
byId("ow-cancel")?.addEventListener("click", () => { oauthWizardPendingRetry = null; byId("oauth-wizard-dialog")?.close(); });

// OAuth JSON 导入与连通测试
byId("import-oauth-json-btn")?.addEventListener("click", async () => {
  const fb = byId("settings-feedback");
  const testEl = byId("set-oauth-test-result");
  try {
    const res = await invoke("oauth_client_import_json", { autoSave: true });
    if (res?.canceled) return;
    state.oauthClient = res.summary || state.oauthClient;
    renderOAuthClientSettingsUi(state.oauthClient);
    if (testEl) {
      testEl.hidden = false;
      testEl.className = "cell-secondary is-ok";
      testEl.textContent = `✓ 已解析并加密保存（来源：${res.parsed?.sourceType || "JSON"}）`;
    }
    if (fb) { fb.classList.remove("rt-error"); fb.textContent = "✓ 已导入并保存 OAuth 客户端凭据。"; }
    message("✓ OAuth 客户端 JSON 导入成功。");
  } catch (err) {
    if (testEl) {
      testEl.hidden = false;
      testEl.className = "cell-secondary is-err";
      testEl.textContent = "✕ " + String(err.message || err);
    }
  }
});

byId("test-oauth-client-btn")?.addEventListener("click", async () => {
  const btn = byId("test-oauth-client-btn");
  const testEl = byId("set-oauth-test-result");
  const cid = byId("set-oauth-client-id")?.value.trim() || "";
  const csec = byId("set-oauth-client-secret")?.value.trim() || "";
  if (btn) btn.disabled = true;
  if (testEl) {
    testEl.hidden = false;
    testEl.className = "cell-secondary";
    testEl.textContent = "正在连接 oauth2.googleapis.com 核验 OAuth 凭据…";
  }
  try {
    const res = await invoke("oauth_client_test", { clientId: cid, clientSecret: csec });
    if (testEl) {
      testEl.className = res.ok ? "cell-secondary is-ok" : "cell-secondary is-err";
      testEl.textContent = res.message || (res.ok ? "✓ 校验通过" : "✕ 校验失败");
    }
  } catch (err) {
    if (testEl) {
      testEl.className = "cell-secondary is-err";
      testEl.textContent = "✕ 测试异常：" + String(err.message || err);
    }
  } finally {
    if (btn) btn.disabled = false;
  }
});

// 外部扩展一键挂载器 UI
function renderExternalExtensionsUi(extInfo) {
  const stEl = byId("set-ext-status");
  const listEl = byId("set-ext-list");
  if (!stEl || !listEl) return;
  const data = extInfo || { active: null, items: [] };
  if (data.active) {
    stEl.textContent = `✓ 当前已挂载验证扩展：${data.active.name} v${data.active.version || "?"} (MV${data.active.manifestVersion}) · ${data.active.path}`;
    stEl.classList.remove("is-missing");
  } else {
    stEl.textContent = "未挂载外部验证扩展（普通 Chrome 多开/代理/自动填表完全不受影响；如需一键按需加载扩展，点下方挂载目录或 ZIP）。";
    stEl.classList.add("is-missing");
  }
  listEl.replaceChildren();
  for (const item of data.items || []) {
    const row = node("div", "", "ext-item-row" + (item.active ? " is-active" : ""));
    const info = node("div", "", "ext-item-info");
    info.append(
      node("span", `${item.active ? "● " : ""}${item.name} v${item.version || "?"}${item.managed ? "（工作台托管）" : "（外部路径）"}`, "ext-item-title"),
      node("span", item.path, "ext-item-path"),
    );
    const acts = node("div", "", "ext-item-acts");
    if (!item.active) {
      acts.append(button("设为生效", "mini-btn", async () => {
        state.extensions = await invoke("ext_select_active", { path: item.path });
        renderExternalExtensionsUi(state.extensions);
        message(`✓ 已切换生效扩展为 ${item.name}。`);
      }));
    }
    if (item.managed) {
      acts.append(button("移除", "mini-btn danger-mini", async () => {
        const res = await invoke("ext_remove", { path: item.path });
        state.extensions = res.extensions;
        renderExternalExtensionsUi(state.extensions);
        message(`✓ 已移除托管扩展 ${item.name}。`);
      }));
    }
    row.append(info, acts);
    listEl.append(row);
  }
}

byId("ext-install-dir-btn")?.addEventListener("click", async () => {
  try {
    const res = await invoke("ext_install_dir", {});
    if (res?.canceled) return;
    state.extensions = res.extensions;
    renderExternalExtensionsUi(state.extensions);
    message(`✓ 已挂载外部扩展：${res.installed?.name || ""} v${res.installed?.version || ""}`);
  } catch (err) {
    message("挂载扩展失败：" + String(err.message || err), true);
  }
});
byId("ext-install-zip-btn")?.addEventListener("click", async () => {
  try {
    const res = await invoke("ext_install_zip", {});
    if (res?.canceled) return;
    state.extensions = res.extensions;
    renderExternalExtensionsUi(state.extensions);
    message(`✓ 已从 ZIP 导入并挂载扩展：${res.installed?.name || ""} v${res.installed?.version || ""}`);
  } catch (err) {
    message("导入扩展 ZIP 失败：" + String(err.message || err), true);
  }
});
byId("ext-reset-auto-btn")?.addEventListener("click", async () => {
  try {
    state.extensions = await invoke("ext_select_active", { path: "" });
    renderExternalExtensionsUi(state.extensions);
    message("✓ 已恢复外部扩展自动检测。");
  } catch (err) {
    message(String(err.message || err), true);
  }
});

// Antigravity 安装状态展示与一键切号弹窗
function renderAntigravitySettingsStatus(env) {
  const el = byId("set-ag-status");
  if (!el) return;
  if (!env || env.mode === "not_installed") {
    el.textContent = "未自动检测到 Antigravity.exe（可手动选择路径）。";
  } else if (env.mode === "vscdb_1x") {
    el.textContent = `✓ 已检测到 Antigravity 1.x（支持 RT 静默直写切号 & 独立多开）${env.activeEmail ? ` · 当前：${env.activeEmail}` : ""}`;
  } else {
    const ver = env.exeVersion ? ` v${env.exeVersion}` : " 2.0+";
    const hot = env.supportsHotSwitch ? " · 支持无感热切" : "";
    el.textContent = `✓ 已检测到 Antigravity${ver}（系统凭据直写${hot}${env.supportsMultiInstance ? " · 支持独立多开" : ""}）${env.activeEmail ? ` · 当前：${env.activeEmail}` : ""}`;
  }
}

byId("pick-ag-exe-btn")?.addEventListener("click", async () => {
  try {
    const res = await invoke("antigravity_pick_exe", {});
    if (res?.canceled) return;
    if (byId("set-ag-exe-path")) byId("set-ag-exe-path").value = res.exePath || "";
    state.antigravityEnv = res.env || state.antigravityEnv;
    renderAntigravitySettingsStatus(state.antigravityEnv);
    message("✓ 已保存 Antigravity 可执行文件路径。");
  } catch (err) {
    message(String(err.message || err), true);
  }
});

const agSwitchDialog = byId("ag-switch-dialog");
let agSwitchTargetAccount = null;

async function openAntigravitySwitchDialog(account) {
  if (!account || !agSwitchDialog) return;
  agSwitchTargetAccount = account;
  byId("ag-switch-subtitle").textContent = `目标账号：${account.email}${rtPanel.hasToken(account.id) ? " · 已保存 RT" : " · 未存 RT（建议走默认 Chrome 联动）"}`;
  byId("ag-switch-feedback").textContent = "";
  byId("ag-switch-feedback").classList.remove("rt-error");
  try {
    state.antigravityEnv = await invoke("antigravity_detect", {});
  } catch { /* use cached */ }
  const env = state.antigravityEnv || {};
  const card = byId("ag-switch-env-card");
  if (env.mode === "system_credential_2x") {
    const verText = env.exeVersion ? `v${env.exeVersion}` : "2.0+";
    const hotText = env.running
      ? (env.supportsHotSwitch ? " · 运行中（支持无感热切，不关主窗口）" : " · 运行中")
      : " · 当前未运行";
    card.textContent = `✓ 检测到 Antigravity ${verText}（Windows 凭据管理器 gemini:antigravity）${hotText}${env.activeEmail ? ` · 当前激活：${env.activeEmail}` : ""}`;
    card.classList.remove("is-missing");
  } else if (env.mode === "vscdb_1x") {
    card.textContent = `✓ 检测到 Antigravity 1.x（state.vscdb 就绪）：支持刷最新 AT 后零登录直写切号与独立多开。${env.activeEmail ? `当前激活：${env.activeEmail}` : ""}`;
    card.classList.remove("is-missing");
  } else {
    card.textContent = "⚠ 未检测到本机 Antigravity 安装：可在「全局设置 → 5」指定 Antigravity.exe 路径，或先确保该账号已保存 RT。";
    card.classList.add("is-missing");
  }
  const runBtn = byId("ag-switch-run");
  if (runBtn) {
    runBtn.textContent = env.running && env.supportsHotSwitch ? "⚡ 无感热切" : "切换并启动";
  }
  let savedStrategy = "auto";
  try {
    const prev = localStorage.getItem("cdeck_ag_strategy");
    if (["auto", "hot_switch", "full_restart", "multi_instance", "default_chrome_launch"].includes(prev)) {
      savedStrategy = prev;
    }
  } catch { /* ignore */ }
  byId("ag-switch-strategy").value = savedStrategy;
  if (!agSwitchDialog.open) agSwitchDialog.showModal();
}

async function runAntigravitySwitchDirect(account, strategy = "auto", forceClose = true, { launch = true } = {}) {
  const isHotCandidate = launch && (strategy === "hot_switch" || (strategy === "auto" && state.antigravityEnv?.supportsHotSwitch));
  message(!launch
    ? `正在为 ${account.email} 写入 Antigravity 凭据（仅切换不启动）…`
    : (isHotCandidate
      ? `正在为 ${account.email} 执行无感热切（不关闭 Antigravity 主窗口）…`
      : `正在为 ${account.email} 切号并启动 Antigravity…`));
  try {
    const res = await invoke("antigravity_switch", {
      accountId: account.id,
      strategy,
      forceClose,
      launch,
    });
    state.antigravityEnv = res.env || state.antigravityEnv;
    await loadWorkspace();
    if (res.hotSwitched) {
      const lsCnt = Array.isArray(res.killedLanguageServerPids) ? res.killedLanguageServerPids.length : 1;
      message(`✓ 已为 ${account.email} 完成无感热切（重启 ${lsCnt} 个语言服务，主窗口保留，约 2 秒内自动重载新号）！`);
    } else if (!launch) {
      const onlyMap = {
        system_credential: "已写入 Windows 凭据管理器 + 回退文件 + app_storage（未启动，下次打开自动生效）",
        vscdb_inject: "已直写 state.vscdb 凭据（未启动，下次打开即生效）",
        full_restart: "已写入新账号凭据（未重启启动）",
        multi_instance: "已为该账号准备好独立多开目录凭据（未启动）",
        default_chrome_launch: "已切换默认 Chrome 数据（未启动 Antigravity）",
      };
      message(`✓ ${account.email} 仅切换完成：${onlyMap[res.strategy] || "凭据已同步"}！`);
    } else {
      const launchMap = {
        system_credential: "2.0 系统凭据切号并启动",
        full_restart: "完整重启切号并启动",
        vscdb_inject: "1.x 直写 state.vscdb 切号并启动",
        multi_instance: "独立多开实例启动",
        default_chrome_launch: "联动默认 Chrome 切号并启动",
        hot_switch: "切号并启动",
      };
      message(`✓ 已完成 ${account.email} 的 ${launchMap[res.strategy] || res.strategy}！`);
    }
    return res;
  } catch (err) {
    message((launch ? "切号失败：" : "仅切换失败：") + String(err.message || err), true);
    throw err;
  }
}

async function executeAgSwitchModal(launch) {
  if (!agSwitchTargetAccount) return;
  const fb = byId("ag-switch-feedback");
  const runBtn = byId("ag-switch-run");
  const onlyBtn = byId("ag-switch-only");
  const strategy = byId("ag-switch-strategy").value || "auto";
  const forceClose = byId("ag-switch-force-close").checked;
  try { localStorage.setItem("cdeck_ag_strategy", strategy); } catch { /* ignore */ }
  if (runBtn) runBtn.disabled = true;
  if (onlyBtn) onlyBtn.disabled = true;
  fb.classList.remove("rt-error");
  fb.textContent = launch ? "正在刷新凭据并执行切号启动…" : "正在刷新凭据并仅执行切号（不启动）…";
  try {
    await runAntigravitySwitchDirect(agSwitchTargetAccount, strategy, forceClose, { launch });
    agSwitchDialog.close();
  } catch (err) {
    fb.classList.add("rt-error");
    fb.textContent = String(err.message || err);
  } finally {
    if (runBtn) runBtn.disabled = false;
    if (onlyBtn) onlyBtn.disabled = false;
  }
}

byId("ag-switch-close")?.addEventListener("click", () => agSwitchDialog?.close());
byId("ag-switch-cancel")?.addEventListener("click", () => agSwitchDialog?.close());
byId("switch-ag-from-detail")?.addEventListener("click", () => {
  if (!state.editing) return;
  const target = state.editing;
  accountDialog.close();
  openAntigravitySwitchDialog(target);
});
byId("ag-switch-only")?.addEventListener("click", () => executeAgSwitchModal(false));
byId("ag-switch-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  await executeAgSwitchModal(true);
});

// 跨机加密备份 / 还原弹窗 (.cdeck)
const cdeckDialog = byId("cdeck-backup-dialog");
let cdeckTab = "export";

function setCdeckTab(tab) {
  cdeckTab = tab === "import" ? "import" : "export";
  byId("cdeck-tab-export")?.classList.toggle("is-active", cdeckTab === "export");
  byId("cdeck-tab-import")?.classList.toggle("is-active", cdeckTab === "import");
  if (byId("cdeck-pane-export")) byId("cdeck-pane-export").hidden = cdeckTab !== "export";
  if (byId("cdeck-pane-import")) byId("cdeck-pane-import").hidden = cdeckTab !== "import";
  if (byId("cdeck-submit")) {
    byId("cdeck-submit").textContent = cdeckTab === "export" ? "选择路径并导出 .cdeck" : "选择 .cdeck 文件并还原";
  }
  const fb = byId("cdeck-feedback");
  if (fb) { fb.textContent = ""; fb.classList.remove("rt-error"); }
}

function openCdeckBackupDialog(initialTab = "export") {
  if (!cdeckDialog) return;
  if (byId("cdeck-export-pass")) byId("cdeck-export-pass").value = "";
  if (byId("cdeck-export-pass2")) byId("cdeck-export-pass2").value = "";
  if (byId("cdeck-import-pass")) byId("cdeck-import-pass").value = "";
  setCdeckTab(initialTab);
  if (!cdeckDialog.open) cdeckDialog.showModal();
}

byId("open-cdeck-backup-btn")?.addEventListener("click", () => openCdeckBackupDialog("export"));
byId("cdeck-export-btn")?.addEventListener("click", () => { settingsDialog.close(); openCdeckBackupDialog("export"); });
byId("cdeck-import-btn")?.addEventListener("click", () => { settingsDialog.close(); openCdeckBackupDialog("import"); });
byId("cdeck-tab-export")?.addEventListener("click", () => setCdeckTab("export"));
byId("cdeck-tab-import")?.addEventListener("click", () => setCdeckTab("import"));
byId("cdeck-close")?.addEventListener("click", () => cdeckDialog?.close());
byId("cdeck-cancel")?.addEventListener("click", () => cdeckDialog?.close());
byId("cdeck-backup-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fb = byId("cdeck-feedback");
  const btn = byId("cdeck-submit");
  fb.classList.remove("rt-error");
  btn.disabled = true;
  try {
    if (cdeckTab === "export") {
      const p1 = byId("cdeck-export-pass").value;
      const p2 = byId("cdeck-export-pass2").value;
      if (p1.length < 6) throw new Error("加密口令至少需要 6 位字符。");
      if (p1 !== p2) throw new Error("两次输入的加密口令不一致。");
      fb.textContent = "正在加密打包整库数据…";
      const res = await invoke("cdeck_export_backup", { passphrase: p1 });
      if (res?.canceled) { fb.textContent = ""; return; }
      const c = res.counts || {};
      const msg = `✓ 导出成功（${c.accounts || 0} 账号 · ${c.secrets || 0} 凭据 · ${c.rt || 0} RT · ${c.proxies || 0} 代理）`;
      fb.textContent = msg;
      message(msg);
    } else {
      const p = byId("cdeck-import-pass").value;
      const mode = byId("cdeck-import-mode").value || "merge";
      if (!p) throw new Error("请输入备份解密口令。");
      if (mode === "replace") {
        const ok = await appConfirm("覆盖模式将用备份内容替换当前列表（清理不在备份中的旧账号）。确认继续吗？", {
          title: "确认覆盖还原",
          confirmText: "继续选择备份文件",
          danger: true,
        });
        if (!ok) return;
      }
      fb.textContent = "正在解密并重新以本机 DPAPI 加密入库…";
      const res = await invoke("cdeck_import_backup", { passphrase: p, mode });
      if (res?.canceled) { fb.textContent = ""; return; }
      await loadWorkspace();
      const s = res.stats || {};
      const msg = `✓ 还原完成：新增 ${s.accountsCreated || 0} / 更新 ${s.accountsUpdated || 0} 账号，恢复 ${s.secretsRestored || 0} 凭据、${s.rtRestored || 0} RT、${s.proxiesRestored || 0} 代理。`;
      fb.textContent = msg;
      message(msg);
    }
  } catch (err) {
    fb.classList.add("rt-error");
    fb.textContent = String(err.message || err);
  } finally {
    btn.disabled = false;
  }
});

// 轻量级 GitHub Release 更新检测
async function checkForAppUpdates(manual = false) {
  const stEl = byId("set-update-status");
  if (manual && stEl) stEl.textContent = "正在检查 GitHub Release…";
  try {
    const res = await invoke("check_github_update", { force: manual });
    state.latestRelease = res;
    if (res?.hasUpdate) {
      const dismissed = (() => { try { return localStorage.getItem("caw.dismissedUpdate"); } catch { return ""; } })();
      if (manual || dismissed !== res.latestVersion) {
        const banner = byId("update-banner");
        if (banner) {
          byId("update-banner-text").textContent = `发现新版本 v${res.latestVersion}（当前 v${res.currentVersion}）`;
          banner.hidden = false;
        }
      }
      if (stEl) stEl.textContent = `发现新版本 v${res.latestVersion}`;
    } else if (manual && stEl) {
      stEl.textContent = res?.ok ? `✓ 已是最新版本（v${res.currentVersion}）` : `检测失败：${res?.error || "网络异常"}`;
    }
  } catch (err) {
    if (manual && stEl) stEl.textContent = "检查失败：" + String(err.message || err);
  }
}

byId("check-update-now-btn")?.addEventListener("click", () => checkForAppUpdates(true));
byId("update-banner-open")?.addEventListener("click", () => {
  const url = state.latestRelease?.releaseUrl || "https://github.com/QingMU-9917/ChromeDeck/releases";
  invoke("open_external_url", { url }).catch(() => {});
});
byId("update-banner-dismiss")?.addEventListener("click", () => {
  const banner = byId("update-banner");
  if (banner) banner.hidden = true;
  if (state.latestRelease?.latestVersion) {
    try { localStorage.setItem("caw.dismissedUpdate", state.latestRelease.latestVersion); } catch { /* ignore */ }
  }
});

// ---------------------------------------------------------------- v0.12.0 Wave A：一键回收代理 / 查重导入勾选 / 批量名单筛选

// === A1: 一键按条件回收 / 解绑代理 ===
let reclaimProxyState = { candidates: [], selectedIds: new Set(), loading: false };

function populateReclaimGroupOptions() {
  const sel = byId("rp-custom-group");
  if (!sel) return;
  const prev = sel.value;
  const groups = new Set();
  for (const g of state.customGroups || []) {
    if (String(g || "").trim()) groups.add(String(g).trim());
  }
  for (const acc of state.accounts || []) {
    const g = String(acc.accountGroup || "").trim();
    if (g) groups.add(g);
  }
  const opts = [node("option", "不按分组额外回收")];
  opts[0].value = "";
  for (const g of [...groups].sort((a, b) => a.localeCompare(b, "zh-CN"))) {
    const opt = node("option", `分组：${g}`);
    opt.value = g;
    opts.push(opt);
  }
  const ungrp = node("option", "未分组账号");
  ungrp.value = "__ungrouped__";
  opts.push(ungrp);
  sel.replaceChildren(...opts);
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
}

function getReclaimFilterArgs() {
  const grp = byId("rp-custom-group")?.value || "";
  return {
    banned: Boolean(byId("rp-banned")?.checked),
    sold: Boolean(byId("rp-sold")?.checked),
    zeroWeekQuota: Boolean(byId("rp-zero-week")?.checked),
    weekThreshold: Number(byId("rp-week-threshold")?.value || 0.5),
    ignoreStaleReset: Boolean(byId("rp-ignore-stale")?.checked),
    ineligible: Boolean(byId("rp-ineligible")?.checked),
    qrOrFace: Boolean(byId("rp-qr-face")?.checked),
    customGroups: grp ? [grp] : [],
  };
}

function updateReclaimConfirmState() {
  const checkedN = reclaimProxyState.selectedIds.size;
  const totalN = reclaimProxyState.candidates.length;
  const btn = byId("rp-confirm");
  if (btn) {
    btn.disabled = reclaimProxyState.loading || checkedN === 0;
    btn.textContent = checkedN > 0 ? `确认回收 ${checkedN} 个代理槽位` : "确认回收代理";
  }
  const sum = byId("rp-preview-summary");
  if (sum && !reclaimProxyState.loading) {
    sum.textContent = totalN > 0
      ? `命中 ${totalN} 个已绑代理账号 · 已勾选 ${checkedN} 个待解绑`
      : "当前条件下没有需要解绑代理的账号";
  }
}

function renderReclaimCandidatesList() {
  const listEl = byId("rp-list");
  if (!listEl) return;
  listEl.replaceChildren();
  if (reclaimProxyState.candidates.length === 0) {
    listEl.append(node("div", "当前筛选条件下没有可回收的代理绑定。", "rp-empty"));
    updateReclaimConfirmState();
    return;
  }
  const frag = document.createDocumentFragment();
  for (const item of reclaimProxyState.candidates) {
    const row = node("div", "", "rp-row");
    const left = node("label", "", "rp-row-left");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = reclaimProxyState.selectedIds.has(item.id);
    cb.addEventListener("change", () => {
      if (cb.checked) reclaimProxyState.selectedIds.add(item.id);
      else reclaimProxyState.selectedIds.delete(item.id);
      updateReclaimConfirmState();
    });
    const emailEl = node("span", item.email, "rp-row-email");
    emailEl.title = item.email;
    left.append(cb, emailEl);
    if (item.proxyLabel) {
      const pEl = node("span", item.proxyLabel, "rp-row-proxy");
      pEl.title = item.proxyLabel;
      left.append(pEl);
    }
    const tagsWrap = node("div", "", "rp-row-tags");
    for (const r of item.reasons || []) {
      const tone = r === "已封号" ? "warning" : "neutral";
      tagsWrap.append(pill(r, tone));
    }
    row.append(left, tagsWrap);
    frag.append(row);
  }
  listEl.append(frag);
  updateReclaimConfirmState();
}

async function refreshReclaimProxyPreview() {
  const fb = byId("rp-feedback");
  reclaimProxyState.loading = true;
  if (byId("rp-preview-summary")) byId("rp-preview-summary").textContent = "正在扫描已绑代理与最新周额度…";
  updateReclaimConfirmState();
  try {
    const res = await invoke("proxy_pool_reclaim_preview", getReclaimFilterArgs());
    reclaimProxyState.candidates = res.candidates || [];
    reclaimProxyState.selectedIds = new Set(reclaimProxyState.candidates.map((c) => c.id));

    const setCnt = (id, val) => {
      const el = byId(id);
      if (!el) return;
      el.textContent = String(val || 0);
      el.classList.toggle("has-hits", (val || 0) > 0);
    };
    setCnt("rp-cnt-banned", res.counts?.banned);
    setCnt("rp-cnt-sold", res.counts?.sold);
    setCnt("rp-cnt-zero-week", res.counts?.zeroWeekQuota);
    setCnt("rp-cnt-ineligible", res.counts?.ineligible);
    setCnt("rp-cnt-qr-face", res.counts?.qrOrFace);

    const lb = res.loadBefore;
    if (fb && lb) {
      fb.classList.remove("rt-error");
      fb.textContent = `当前已绑 ${lb.boundTotal} 个号 · ${lb.totalProxies} 节点平均负载 ${lb.avgLoad}（≥5 号高载节点 ${lb.high} 个）`;
    }
  } catch (err) {
    reclaimProxyState.candidates = [];
    reclaimProxyState.selectedIds = new Set();
    if (fb) {
      fb.classList.add("rt-error");
      fb.textContent = String(err.message || err);
    }
  } finally {
    reclaimProxyState.loading = false;
    renderReclaimCandidatesList();
  }
}

function openReclaimProxyDialog() {
  if (!reclaimProxyDialog) return;
  closeAllDropdowns();
  populateReclaimGroupOptions();
  if (byId("rp-banned")) byId("rp-banned").checked = true;
  if (byId("rp-sold")) byId("rp-sold").checked = true;
  if (byId("rp-zero-week")) byId("rp-zero-week").checked = true;
  if (byId("rp-ineligible")) byId("rp-ineligible").checked = false;
  if (byId("rp-qr-face")) byId("rp-qr-face").checked = false;
  if (byId("rp-custom-group")) byId("rp-custom-group").value = "";
  if (byId("rp-week-threshold")) byId("rp-week-threshold").value = "0.5";
  if (byId("rp-ignore-stale")) byId("rp-ignore-stale").checked = true;
  if (byId("rp-fallback-mode")) byId("rp-fallback-mode").value = "system";
  if (!reclaimProxyDialog.open) reclaimProxyDialog.showModal();
  refreshReclaimProxyPreview();
}

byId("pool-reclaim-open")?.addEventListener("click", openReclaimProxyDialog);
byId("batch-reclaim-proxy-btn")?.addEventListener("click", openReclaimProxyDialog);
byId("rp-close")?.addEventListener("click", () => reclaimProxyDialog?.close());
byId("rp-cancel")?.addEventListener("click", () => reclaimProxyDialog?.close());
for (const cid of ["rp-banned", "rp-sold", "rp-zero-week", "rp-ineligible", "rp-qr-face", "rp-custom-group", "rp-week-threshold", "rp-ignore-stale"]) {
  byId(cid)?.addEventListener("change", refreshReclaimProxyPreview);
}
byId("rp-select-all")?.addEventListener("click", () => {
  reclaimProxyState.selectedIds = new Set(reclaimProxyState.candidates.map((c) => c.id));
  renderReclaimCandidatesList();
});
byId("rp-select-none")?.addEventListener("click", () => {
  reclaimProxyState.selectedIds.clear();
  renderReclaimCandidatesList();
});
byId("rp-confirm")?.addEventListener("click", async () => {
  const ids = [...reclaimProxyState.selectedIds];
  if (ids.length === 0) return;
  const btn = byId("rp-confirm");
  const fb = byId("rp-feedback");
  btn.disabled = true;
  if (fb) { fb.classList.remove("rt-error"); fb.textContent = `正在解绑 ${ids.length} 个账号代理…`; }
  try {
    const res = await invoke("proxy_pool_reclaim_apply", {
      accountIds: ids,
      fallbackMode: byId("rp-fallback-mode")?.value || "system",
    });
    reclaimProxyDialog.close();
    await loadWorkspace();
    if (proxyPoolDialog?.open) renderProxyPoolList();
    const note = `♻ 已回收 ${res.unbound} 个代理槽位（涉及 ${res.proxiesTouched} 个节点，平均负载 ${res.loadBefore.avgLoad} → ${res.loadAfter.avgLoad}，空闲节点 ${res.loadAfter.idle} 个）。`;
    message(note, { tone: "ok" });
  } catch (err) {
    if (fb) { fb.classList.add("rt-error"); fb.textContent = String(err.message || err); }
    btn.disabled = false;
  }
});

// === A2: 导入查重明细折叠 + 文件拖拽 + 一键勾选/筛选本次导入 ===
byId("cards-dedup-toggle")?.addEventListener("click", () => {
  const box = byId("cards-dedup-box");
  if (!box) return;
  box.hidden = !box.hidden;
  const cnt = lastCardsPreview?.duplicateCount || 0;
  byId("cards-dedup-toggle").textContent = box.hidden ? `查看重复 (${cnt})` : `收起重复 (${cnt})`;
});

(() => {
  const pasteEl = byId("cards-paste");
  if (!pasteEl) return;
  pasteEl.addEventListener("dragover", (e) => {
    e.preventDefault();
    pasteEl.classList.add("is-drag-over");
  });
  pasteEl.addEventListener("dragleave", () => pasteEl.classList.remove("is-drag-over"));
  pasteEl.addEventListener("drop", async (e) => {
    e.preventDefault();
    pasteEl.classList.remove("is-drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("文件超过 10 MB，请拆分后导入。");
      const contents = decodeCsv(await file.arrayBuffer());
      pasteEl.value = contents;
      updateCardsPreview();
      byId("import-feedback").textContent = `已拖入文件 ${file.name}，已自动触发库内查重，确认无误后点击「开始导入」。`;
      byId("import-feedback").classList.remove("rt-error");
    } catch (err) {
      byId("import-feedback").textContent = String(err.message || err);
      byId("import-feedback").classList.add("rt-error");
    }
  });
})();

function selectImportedIdsAndFocus(ids, labelText) {
  const validSet = new Set(state.accounts.map((a) => a.id));
  const cleanIds = (ids || []).filter((id) => validSet.has(id));
  if (cleanIds.length === 0) {
    message("未找到可勾选的账号。", true);
    return;
  }
  importDialog.close();
  clearFilters();
  state.selected = new Set(cleanIds);
  render();
  document.querySelector(".sheet")?.scrollIntoView({ behavior: "smooth", block: "start" });
  message(`☑ 已勾选${labelText}（${cleanIds.length} 个账号），可直接点上方批量条分配代理、测 RT 或后台登录。`, { tone: "ok" });
}

byId("cards-select-imported")?.addEventListener("click", () => {
  const ids = lastImportSummary?.allMatchedIds?.length
    ? lastImportSummary.allMatchedIds
    : lastImportedAccounts.map((a) => a.id);
  selectImportedIdsAndFocus(ids, "本次导入账号");
});

byId("cards-select-created")?.addEventListener("click", () => {
  selectImportedIdsAndFocus(lastImportSummary?.createdIds || [], "本次全新导入账号");
});

byId("cards-filter-imported")?.addEventListener("click", () => {
  const ids = lastImportSummary?.allMatchedIds?.length
    ? lastImportSummary.allMatchedIds
    : lastImportedAccounts.map((a) => a.id);
  if (ids.length === 0) return;
  importDialog.close();
  clearFilters();
  state.listFilter = {
    label: `📦 本次导入批次：共 ${ids.length} 个账号`,
    ids: new Set(ids),
    totalInput: ids.length,
    unmatchedEmails: [],
    rawText: "",
    sourceMode: "import",
  };
  render();
  message(`🔍 已切换到本次导入批次视图（${ids.length} 个账号）。`, { tone: "ok" });
});

// === A3: 批量名单 / 表格筛选与一键勾选已有账号 ===
let listFilterModalState = {
  tab: "matched",
  totalExtracted: 0,
  matchedIds: [],
  matchedAccounts: [],
  unmatchedEmails: [],
  sourceName: "",
  timer: null,
};

function renderListFilterBanner() {
  const banner = byId("list-filter-banner");
  const triggerBtn = byId("batch-list-filter-btn");
  const triggerBadge = byId("batch-list-filter-badge");
  const lf = state.listFilter;
  if (triggerBtn) triggerBtn.classList.toggle("is-active", Boolean(lf));
  if (triggerBadge) {
    triggerBadge.hidden = !lf;
    if (lf) triggerBadge.textContent = String(lf.ids?.size || 0);
  }
  if (!banner) return;
  if (!lf) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  const txtEl = byId("list-filter-banner-text");
  if (txtEl) txtEl.textContent = lf.label || `📋 批量名单筛选中：命中 ${lf.ids.size} 个账号`;
  const selBtn = byId("lf-banner-select");
  if (selBtn) selBtn.textContent = `☑ 全选命中 (${lf.ids.size})`;
  const copyUnBtn = byId("lf-banner-copy-unmatched");
  if (copyUnBtn) {
    const unN = lf.unmatchedEmails?.length || 0;
    copyUnBtn.hidden = unN === 0;
    copyUnBtn.textContent = `📋 复制未命中 (${unN})`;
  }
  const editBtn = byId("lf-banner-edit");
  if (editBtn) editBtn.hidden = lf.sourceMode === "import";
}

function renderListFilterPreview() {
  const st = listFilterModalState;
  const sumBar = byId("lf-summary-bar");
  const listEl = byId("lf-preview-list");
  const hasInput = st.totalExtracted > 0;
  if (sumBar) sumBar.hidden = !hasInput;
  if (listEl) listEl.hidden = !hasInput;

  if (byId("lf-pill-total")) byId("lf-pill-total").textContent = `提取 ${st.totalExtracted}`;
  if (byId("lf-pill-matched")) byId("lf-pill-matched").textContent = `工作台命中 ${st.matchedIds.length}`;
  if (byId("lf-pill-unmatched")) byId("lf-pill-unmatched").textContent = `未入库 ${st.unmatchedEmails.length}`;

  if (byId("lf-tab-matched")) {
    byId("lf-tab-matched").textContent = `已命中 (${st.matchedIds.length})`;
    byId("lf-tab-matched").classList.toggle("is-active", st.tab === "matched");
  }
  if (byId("lf-tab-unmatched")) {
    byId("lf-tab-unmatched").textContent = `未入库 (${st.unmatchedEmails.length})`;
    byId("lf-tab-unmatched").classList.toggle("is-active", st.tab === "unmatched");
  }
  if (byId("lf-copy-unmatched")) byId("lf-copy-unmatched").hidden = st.unmatchedEmails.length === 0;
  if (byId("lf-import-unmatched")) byId("lf-import-unmatched").hidden = st.unmatchedEmails.length === 0;

  const canAct = st.matchedIds.length > 0;
  for (const id of ["lf-only-filter", "lf-only-select", "lf-filter-and-select"]) {
    const b = byId(id);
    if (b) b.disabled = !canAct;
  }
  if (byId("lf-filter-and-select")) {
    byId("lf-filter-and-select").textContent = canAct
      ? `🔍 筛选并全选命中 (${st.matchedIds.length})`
      : "🔍 筛选并全选命中";
  }

  if (!listEl || !hasInput) return;
  listEl.replaceChildren();
  const frag = document.createDocumentFragment();
  if (st.tab === "matched") {
    if (st.matchedAccounts.length === 0) {
      listEl.append(node("div", "提取到的邮箱均未在当前工作台中找到。", "rp-empty"));
      return;
    }
    for (const acc of st.matchedAccounts.slice(0, 300)) {
      const row = node("div", "", "rp-row");
      const left = node("div", "", "rp-row-left");
      left.append(node("span", acc.email, "rp-row-email"));
      if (acc.proxyLabel) {
        const p = node("span", acc.proxyLabel, "rp-row-proxy");
        p.title = acc.proxyLabel;
        left.append(p);
      }
      const tags = node("div", "", "rp-row-tags");
      if (acc.accountGroup) tags.append(pill(acc.accountGroup, "neutral"));
      if (acc.antigravityState && antigravity[acc.antigravityState]) {
        const [lbl, tone] = antigravity[acc.antigravityState];
        tags.append(pill(lbl, tone));
      }
      row.append(left, tags);
      frag.append(row);
    }
    if (st.matchedAccounts.length > 300) {
      frag.append(node("div", `… 仅预览前 300 条，应用后将作用于全部 ${st.matchedAccounts.length} 个命中账号`, "rp-empty"));
    }
  } else {
    if (st.unmatchedEmails.length === 0) {
      listEl.append(node("div", "🎉 名单中的全部邮箱均已在工作台命中！", "rp-empty"));
      return;
    }
    for (const email of st.unmatchedEmails.slice(0, 300)) {
      const row = node("div", "", "rp-row");
      row.append(node("span", email, "rp-row-email"), pill("未入库", "warning"));
      frag.append(row);
    }
    if (st.unmatchedEmails.length > 300) {
      frag.append(node("div", `… 共 ${st.unmatchedEmails.length} 条未入库邮箱`, "rp-empty"));
    }
  }
  listEl.append(frag);
}

function applyListMatchResult(res, sourceName = "") {
  listFilterModalState.totalExtracted = res?.totalExtracted || 0;
  listFilterModalState.matchedIds = res?.matchedIds || [];
  listFilterModalState.matchedAccounts = res?.matchedAccounts || [];
  listFilterModalState.unmatchedEmails = res?.unmatchedEmails || [];
  listFilterModalState.sourceName = sourceName;
  if (listFilterModalState.matchedIds.length === 0 && listFilterModalState.unmatchedEmails.length > 0) {
    listFilterModalState.tab = "unmatched";
  } else {
    listFilterModalState.tab = "matched";
  }
  const fb = byId("lf-feedback");
  if (fb) {
    fb.classList.remove("rt-error");
    fb.textContent = listFilterModalState.totalExtracted > 0
      ? `已提取 ${listFilterModalState.totalExtracted} 个唯一邮箱，工作台命中 ${listFilterModalState.matchedIds.length} 个`
      : "";
  }
  renderListFilterPreview();
}

async function runListFilterMatchFromInput() {
  const text = byId("lf-input")?.value || "";
  if (!text.trim()) {
    applyListMatchResult({ totalExtracted: 0, matchedIds: [], matchedAccounts: [], unmatchedEmails: [] }, "");
    return;
  }
  try {
    const res = await invoke("match_account_list", { text });
    applyListMatchResult(res, listFilterModalState.sourceName);
  } catch (err) {
    const fb = byId("lf-feedback");
    if (fb) { fb.classList.add("rt-error"); fb.textContent = String(err.message || err); }
  }
}

function openListFilterDialog(initialText = null) {
  if (!listFilterDialog) return;
  const inputEl = byId("lf-input");
  const hintEl = byId("lf-source-hint");
  if (initialText != null) {
    if (inputEl) inputEl.value = initialText;
    if (hintEl) hintEl.textContent = "已从剪贴板自动识别多邮箱名单，实时对照工作台：";
    listFilterModalState.sourceName = "";
  } else if (state.listFilter?.sourceMode === "list" && state.listFilter.rawText && inputEl && !inputEl.value.trim()) {
    inputEl.value = state.listFilter.rawText;
  }
  if (!listFilterDialog.open) listFilterDialog.showModal();
  inputEl?.focus();
  if (inputEl?.value.trim()) runListFilterMatchFromInput();
  else renderListFilterPreview();
}

function commitListFilterAction({ doFilter, doSelect }) {
  const st = listFilterModalState;
  if (st.matchedIds.length === 0) return;
  const append = Boolean(byId("lf-append-selection")?.checked);
  if (doFilter) {
    // 清除可能遮挡命中账号的旧视图、搜索词与筛选下拉框
    clearFilters();
    const src = st.sourceName ? `（${st.sourceName}）` : "";
    state.listFilter = {
      label: `📋 批量名单筛选中${src}：命中 ${st.matchedIds.length} / ${st.totalExtracted} 个账号`,
      ids: new Set(st.matchedIds),
      totalInput: st.totalExtracted,
      unmatchedEmails: [...st.unmatchedEmails],
      rawText: byId("lf-input")?.value || "",
      sourceMode: "list",
    };
  }
  if (doSelect) {
    if (append) {
      for (const id of st.matchedIds) state.selected.add(id);
    } else {
      state.selected = new Set(st.matchedIds);
    }
  }
  listFilterDialog.close();
  render();
  const actMsg = doFilter && doSelect
    ? `🔍 已筛选并全选 ${st.matchedIds.length} 个命中账号`
    : (doFilter ? `🔍 已筛选显示 ${st.matchedIds.length} 个命中账号` : `☑ 已勾选 ${st.matchedIds.length} 个命中账号`);
  const unMsg = st.unmatchedEmails.length > 0 ? `（另有 ${st.unmatchedEmails.length} 个未入库）` : "";
  message(`${actMsg}${unMsg}。`, { tone: "ok" });
}

byId("batch-list-filter-btn")?.addEventListener("click", () => openListFilterDialog());
byId("lf-close")?.addEventListener("click", () => listFilterDialog?.close());
byId("lf-cancel")?.addEventListener("click", () => listFilterDialog?.close());
byId("lf-clear-input")?.addEventListener("click", () => {
  if (byId("lf-input")) byId("lf-input").value = "";
  if (byId("lf-source-hint")) byId("lf-source-hint").textContent = "粘贴邮箱名单或拖入 Excel / CSV / TXT 文件";
  listFilterModalState.sourceName = "";
  applyListMatchResult({ totalExtracted: 0, matchedIds: [], matchedAccounts: [], unmatchedEmails: [] }, "");
  byId("lf-input")?.focus();
});
byId("lf-input")?.addEventListener("input", () => {
  if (listFilterModalState.timer) clearTimeout(listFilterModalState.timer);
  listFilterModalState.timer = setTimeout(runListFilterMatchFromInput, 180);
});
byId("lf-tab-matched")?.addEventListener("click", () => {
  listFilterModalState.tab = "matched";
  renderListFilterPreview();
});
byId("lf-tab-unmatched")?.addEventListener("click", () => {
  listFilterModalState.tab = "unmatched";
  renderListFilterPreview();
});
byId("lf-copy-unmatched")?.addEventListener("click", () => {
  if (listFilterModalState.unmatchedEmails.length === 0) return;
  copyText(listFilterModalState.unmatchedEmails.join("\n"), `${listFilterModalState.unmatchedEmails.length} 个未入库邮箱`);
});
byId("lf-import-unmatched")?.addEventListener("click", () => {
  if (listFilterModalState.unmatchedEmails.length === 0) return;
  const text = listFilterModalState.unmatchedEmails.join("\n");
  listFilterDialog.close();
  openImportDialog("cards");
  byId("cards-paste").value = text;
  updateCardsPreview();
});
byId("lf-only-filter")?.addEventListener("click", () => commitListFilterAction({ doFilter: true, doSelect: false }));
byId("lf-only-select")?.addEventListener("click", () => commitListFilterAction({ doFilter: false, doSelect: true }));
byId("lf-filter-and-select")?.addEventListener("click", () => commitListFilterAction({ doFilter: true, doSelect: true }));

byId("lf-pick-file")?.addEventListener("click", async () => {
  const fb = byId("lf-feedback");
  try {
    const res = await invoke("extract_emails_from_file", {});
    if (res?.canceled) return;
    if (byId("lf-input")) byId("lf-input").value = (res.emails || []).join("\n");
    if (byId("lf-source-hint")) byId("lf-source-hint").textContent = `已解析文件：${res.fileName}（提取 ${res.totalExtracted} 个邮箱）`;
    applyListMatchResult(res, res.fileName || "");
  } catch (err) {
    if (fb) { fb.classList.add("rt-error"); fb.textContent = String(err.message || err); }
  }
});

// 拖入 .xlsx / .csv / .txt / .json 到批量名单筛选框
(() => {
  const box = byId("lf-input");
  if (!box) return;
  box.addEventListener("dragover", (e) => {
    e.preventDefault();
    box.classList.add("is-drag-over");
  });
  box.addEventListener("dragleave", () => box.classList.remove("is-drag-over"));
  box.addEventListener("drop", async (e) => {
    e.preventDefault();
    box.classList.remove("is-drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const fb = byId("lf-feedback");
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("文件超过 20 MB，请拆分后再筛选。");
      const arrBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrBuf);
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const base64 = btoa(binary);
      const res = await invoke("extract_emails_from_file", { base64, fileName: file.name });
      box.value = (res.emails || []).join("\n");
      if (byId("lf-source-hint")) byId("lf-source-hint").textContent = `已拖入文件：${file.name}（提取 ${res.totalExtracted} 个邮箱）`;
      applyListMatchResult(res, file.name);
    } catch (err) {
      if (fb) { fb.classList.add("rt-error"); fb.textContent = String(err.message || err); }
    }
  });
})();

// 顶部普通搜索框智能识别：粘贴 ≥2 个邮箱或多行含邮箱文本时，自动唤起批量名单筛选
byId("search")?.addEventListener("paste", (event) => {
  const pasted = event.clipboardData?.getData("text/plain") || "";
  if (!pasted) return;
  const emailMatches = pasted.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
  const hasMultiple = emailMatches.length >= 2 || (emailMatches.length >= 1 && /\r|\n/.test(pasted.trim()));
  if (hasMultiple) {
    event.preventDefault();
    openListFilterDialog(pasted);
  }
});

// 顶部名单筛选状态条快捷动作
byId("lf-banner-select")?.addEventListener("click", () => {
  if (!state.listFilter?.ids?.size) return;
  const visibleIds = filteredAccounts().map((a) => a.id);
  state.selected = new Set(visibleIds);
  render();
  message(`☑ 已全选当前名单中显示的 ${visibleIds.length} 个账号。`, { tone: "ok" });
});
byId("lf-banner-copy-unmatched")?.addEventListener("click", () => {
  const list = state.listFilter?.unmatchedEmails || [];
  if (list.length === 0) return;
  copyText(list.join("\n"), `${list.length} 个未入库邮箱`);
});
byId("lf-banner-edit")?.addEventListener("click", () => openListFilterDialog());
byId("lf-banner-clear")?.addEventListener("click", () => {
  state.listFilter = null;
  state.page = 1;
  render();
  message("已退出批量名单筛选。");
});

// ============================================================================
// v0.13.0 — 全屏家庭组拼车工作台 · Flow / Colab 积分 · Wave B 多浏览器/平铺/故障转移
// ============================================================================

function isEngineReady(engine) {
  const eng = String(engine || "chrome").trim().toLowerCase();
  if (eng === "shardx") return Boolean(state.shardxRuntime?.available);
  if (eng === "edge") return Boolean(state.installedBrowsers?.edge?.installed);
  if (eng === "brave") return Boolean(state.installedBrowsers?.brave?.installed);
  return Boolean(state.installedBrowsers?.chrome?.installed ?? state.chromeAvailable);
}

function engineLabel(engine) {
  const eng = String(engine || "chrome").trim().toLowerCase();
  if (eng === "shardx") return "ShardX 指纹内核 158";
  if (eng === "edge") return "Microsoft Edge";
  if (eng === "brave") return "Brave 浏览器";
  return "独立 Chrome";
}

function currentDefaultBrowserLabel(kind = "") {
  const k = String(kind || state.settings?.defaultBrowserTarget || state.defaultChrome?.browserKind || "chrome").toLowerCase();
  if (k === "edge") return "Edge";
  if (k === "brave") return "Brave";
  return "Chrome";
}

// ---------- 1. 家庭组拼车与支付清理工作台（全屏 2-Pane，严格以 paymentProfileStatus + paymentCountry 为唯一依据）----------

const fwState = {
  motherTab: "available_ultra", // available_ultra | all_ultra | banned_ultra | all
  childTab: "direct",           // direct | needs_close | needs_probe | all | members
  motherSearch: "",
  motherCountry: "",
  motherGroup: "",
  childSearch: "",
  childGroup: "",
  selectedMotherId: "",
  selectedChildIds: new Set(),
  running: false,
  logs: [],
  progressPct: 0,
  progressText: "就绪",
};

function fwNormalizePayCountry(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const map = {
    "美国": "美国", "美國": "美国", "united states": "美国", "united states (us)": "美国", "usa": "美国", "us": "美国", "america": "美国",
    "日本": "日本", "japan": "日本", "japan (jp)": "日本", "jp": "日本",
    "新加坡": "新加坡", "singapore": "新加坡", "sg": "新加坡",
    "英国": "英国", "英國": "英国", "united kingdom": "英国", "united kingdom (gb)": "英国", "uk": "英国", "gb": "英国",
    "台湾": "台湾", "台灣": "台湾", "taiwan": "台湾", "tw": "台湾",
    "香港": "香港", "hong kong": "香港", "hk": "香港",
    "韩国": "韩国", "韓國": "韩国", "south korea": "韩国", "korea": "韩国", "kr": "韩国",
    "德国": "德国", "germany": "德国", "de": "德国",
    "法国": "法国", "france": "法国", "fr": "法国",
    "加拿大": "加拿大", "canada": "加拿大", "ca": "加拿大",
    "澳大利亚": "澳大利亚", "澳洲": "澳大利亚", "australia": "澳大利亚", "au": "澳大利亚",
    "印度": "印度", "india": "印度", "in": "印度",
    "土耳其": "土耳其", "turkey": "土耳其", "türkiye": "土耳其", "tr": "土耳其",
    "巴西": "巴西", "brazil": "巴西", "br": "巴西",
    "菲律宾": "菲律宾", "philippines": "菲律宾", "ph": "菲律宾",
    "印度尼西亚": "印度尼西亚", "indonesia": "印度尼西亚", "id": "印度尼西亚",
    "越南": "越南", "vietnam": "越南", "vn": "越南",
    "马来西亚": "马来西亚", "malaysia": "马来西亚", "my": "马来西亚",
    "泰国": "泰国", "thailand": "泰国", "th": "泰国",
    "荷兰": "荷兰", "netherlands": "荷兰", "nl": "荷兰",
  };
  const key = s.toLowerCase().replace(/\s+/g, " ");
  if (map[key]) return map[key];
  const m = key.match(/\(([a-z]{2})\)\s*$/);
  if (m && map[m[1]]) return map[m[1]];
  return s;
}

function fwMotherSortScore(acc) {
  let score = 0;
  const isMember = acc.familyRole === "member";
  if (isTierUltra(acc) && !isMember) {
    if (acc.antigravityState === "available") score += 450;
    else if (acc.antigravityState !== "restricted") score += 320;
    else score += 120;
  } else if (isTierUltra(acc)) {
    score += 40;
  }
  if (Number.isInteger(acc.familyRemainingSlots) && acc.familyRemainingSlots > 0) score += 100 + acc.familyRemainingSlots * 10;
  else if (acc.familyRemainingSlots === 0) score -= 120;
  if (fwNormalizePayCountry(acc.paymentCountry)) score += 30;
  if (acc.familySharingEnabled === "yes") score += 20;
  return score;
}

function fwBuildWorkspaceClassification() {
  const all = state.accounts || [];
  const mothersAllUltra = all
    .filter((a) => isTierUltra(a) && a.familyRole !== "member")
    .sort((a, b) => fwMotherSortScore(b) - fwMotherSortScore(a));
  const mothersAvailableUltra = mothersAllUltra.filter((a) => a.antigravityState !== "restricted");
  const mothersBannedUltra = mothersAllUltra.filter((a) => a.antigravityState === "restricted");
  const mothersAll = [...all].sort((a, b) => fwMotherSortScore(b) - fwMotherSortScore(a));

  const poolMothers = fwState.motherTab === "available_ultra"
    ? mothersAvailableUltra
    : fwState.motherTab === "banned_ultra"
      ? mothersBannedUltra
      : fwState.motherTab === "all_ultra"
        ? mothersAllUltra
        : mothersAll;

  const motherQ = fwState.motherSearch.trim().toLowerCase();
  const filteredMothers = poolMothers.filter((a) => {
    if (fwState.motherCountry) {
      const pc = fwNormalizePayCountry(a.paymentCountry);
      if (fwState.motherCountry === "__none__" && pc) return false;
      if (fwState.motherCountry !== "__none__" && pc !== fwState.motherCountry) return false;
    }
    if (fwState.motherGroup) {
      const g = String(a.accountGroup || "").trim();
      if (fwState.motherGroup === "__ungrouped__" && g) return false;
      if (fwState.motherGroup !== "__ungrouped__" && g !== fwState.motherGroup) return false;
    }
    if (motherQ) {
      const hay = `${a.email} ${a.name || ""} ${a.accountGroup || ""} ${a.notes || ""}`.toLowerCase();
      if (!hay.includes(motherQ)) return false;
    }
    return true;
  });

  // 自动默认选中首个母号，减少一次点击
  if (!fwState.selectedMotherId || !all.some((a) => a.id === fwState.selectedMotherId)) {
    fwState.selectedMotherId = filteredMothers[0]?.id || mothersAvailableUltra[0]?.id || mothersAllUltra[0]?.id || "";
  }
  const mother = all.find((a) => a.id === fwState.selectedMotherId) || null;
  const motherPayCountry = mother ? fwNormalizePayCountry(mother.paymentCountry) : "";

  const direct = [];
  const needsClose = [];
  const needsProbe = [];
  const allSelectable = [];
  const members = [];

  for (const a of all) {
    if (mother && a.id === mother.id) continue;
    if (mother && mother.familyGroupId && a.familyGroupId && a.familyGroupId === mother.familyGroupId) {
      members.push(a);
      continue;
    }
    allSelectable.push(a);
    // 候选普号排除付费非成员号与已封禁号（全部自选页仍可手动点选）
    if (isTierUltra(a) || isTierPro(a) || a.familyRole === "manager" || a.familyRole === "member") continue;
    if (a.antigravityState === "restricted") continue;

    const payStatus = a.paymentProfileStatus || "unknown";
    const payCountry = fwNormalizePayCountry(a.paymentCountry);
    if (payStatus === "no_profile") {
      direct.push({ account: a, matchType: "universal" });
    } else if (payStatus === "has_profile") {
      if (motherPayCountry && payCountry && payCountry === motherPayCountry) {
        direct.push({ account: a, matchType: "same_country" });
      } else {
        needsClose.push({ account: a, matchType: "needs_close" });
      }
    } else {
      needsProbe.push({ account: a, matchType: "needs_probe" });
    }
  }

  // 直接上车排序：无支付资料万能白卡优先，其次同支付国，其次反重力可用号优先
  direct.sort((x, y) => {
    if (x.matchType !== y.matchType) return x.matchType === "universal" ? -1 : 1;
    const ax = x.account.antigravityState === "available" ? 1 : 0;
    const ay = y.account.antigravityState === "available" ? 1 : 0;
    if (ax !== ay) return ay - ax;
    return x.account.email.localeCompare(y.account.email);
  });

  // 统计 KPI
  const knownFreeSlots = mothersAllUltra.reduce((sum, a) => {
    if (Number.isInteger(a.familyRemainingSlots) && a.familyRemainingSlots > 0) return sum + a.familyRemainingSlots;
    return sum;
  }, 0);
  const allFamilyMembers = all.filter((a) => a.familyRole === "member");
  const membersWithUltra = allFamilyMembers.filter((a) => isTierUltra(a)).length;
  const pendingPayCount = all.filter((a) => !a.paymentProfileStatus || a.paymentProfileStatus === "unknown" || (a.paymentProfileStatus === "has_profile" && !fwNormalizePayCountry(a.paymentCountry))).length;

  return {
    mothersAvailableUltra,
    mothersBannedUltra,
    mothersAllUltra,
    mothersAll,
    filteredMothers,
    mother,
    motherPayCountry,
    direct,
    needsClose,
    needsProbe,
    allSelectable,
    members,
    kpi: {
      availableUltraCount: mothersAvailableUltra.length,
      revitalizableCount: mothersBannedUltra.length,
      allUltraCount: mothersAllUltra.length,
      knownFreeSlots,
      directCount: direct.length,
      universalCount: direct.filter((x) => x.matchType === "universal").length,
      needsCloseCount: needsClose.length,
      needsProbeCount: needsProbe.length,
      membersCount: allFamilyMembers.length,
      membersWithUltra,
      pendingPayCount,
    },
  };
}

function fwAppendLog(text, level = "info") {
  const ts = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  fwState.logs.push({ ts, text, level });
  if (fwState.logs.length > 200) fwState.logs.shift();
  const panel = byId("fw-log-panel");
  const list = byId("fw-log-list");
  if (panel) panel.hidden = false;
  if (list) {
    const line = node("div", `[${ts}] ${text}`, `fw-log-line is-${level}`);
    list.append(line);
    list.scrollTop = list.scrollHeight;
  }
}

function fwUpdateProgress(pct, text) {
  fwState.progressPct = Math.max(0, Math.min(100, Number(pct) || 0));
  if (text) fwState.progressText = text;
  if (byId("fw-progress-bar")) byId("fw-progress-bar").style.width = fwState.progressPct + "%";
  if (byId("fw-progress-text")) byId("fw-progress-text").textContent = fwState.progressText;
}

function fwEffectiveSlotCap(mother) {
  if (!mother) return 5;
  if (Number.isInteger(mother.familyRemainingSlots) && mother.familyRemainingSlots >= 0) {
    return Math.min(5, mother.familyRemainingSlots);
  }
  return 5;
}

function fwParseExternalEmails() {
  const raw = String(byId("fw-external-emails")?.value || "").trim();
  if (!raw) return [];
  return [...new Set(raw.split(/[\s,，;；]+/).map((s) => s.trim().toLowerCase()).filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)))];
}

function renderFamilyWorkbench() {
  const view = byId("family-workbench-view");
  if (!view || view.hidden) return;
  const cls = fwBuildWorkspaceClassification();
  const { mother, kpi } = cls;

  // 1. 顶部 4 Bento KPI 卡
  if (byId("fw-kpi-mothers")) byId("fw-kpi-mothers").textContent = String(kpi.availableUltraCount);
  if (byId("fw-kpi-mothers-sub")) byId("fw-kpi-mothers-sub").textContent = `全部母号 ${kpi.allUltraCount} · 被封 ${kpi.revitalizableCount} · 已知空位 ${kpi.knownFreeSlots}`;
  if (byId("fw-kpi-ready-children")) byId("fw-kpi-ready-children").textContent = String(kpi.directCount + kpi.needsCloseCount);
  if (byId("fw-kpi-ready-sub")) byId("fw-kpi-ready-sub").textContent = `无资料万能 ${kpi.universalCount} · 需关支付 ${kpi.needsCloseCount} · 待查 ${kpi.needsProbeCount}`;
  if (byId("fw-kpi-members")) byId("fw-kpi-members").textContent = String(kpi.membersCount);
  if (byId("fw-kpi-members-sub")) byId("fw-kpi-members-sub").textContent = `已继承 Ultra ${kpi.membersWithUltra} · 待刷新 ${Math.max(0, kpi.membersCount - kpi.membersWithUltra)}`;
  if (byId("fw-kpi-pending-pay")) byId("fw-kpi-pending-pay").textContent = String(kpi.pendingPayCount);

  // 2. 母号 Tab 计数 & 下拉选项
  if (byId("fw-mtab-avail-cnt")) byId("fw-mtab-avail-cnt").textContent = String(cls.mothersAvailableUltra.length);
  if (byId("fw-mtab-banned-cnt")) byId("fw-mtab-banned-cnt").textContent = String(cls.mothersBannedUltra.length);
  if (byId("fw-mtab-ultra-cnt")) byId("fw-mtab-ultra-cnt").textContent = String(cls.mothersAllUltra.length);
  if (byId("fw-mtab-all-cnt")) byId("fw-mtab-all-cnt").textContent = String(cls.mothersAll.length);
  for (const btn of document.querySelectorAll("#fw-mother-tabs .fw-tab")) {
    btn.classList.toggle("is-active", btn.dataset.fwMtab === fwState.motherTab);
  }

  // 支付国家下拉
  const mcSel = byId("fw-mother-country");
  if (mcSel) {
    const cSet = new Set();
    for (const a of state.accounts) {
      const pc = fwNormalizePayCountry(a.paymentCountry);
      if (pc) cSet.add(pc);
    }
    const opts = [node("option", "全部支付国")];
    opts[0].value = "";
    for (const code of [...cSet].sort()) {
      const o = node("option", `支付: ${code}`);
      o.value = code;
      opts.push(o);
    }
    const noneOpt = node("option", "支付国待查");
    noneOpt.value = "__none__";
    opts.push(noneOpt);
    mcSel.replaceChildren(...opts);
    mcSel.value = fwState.motherCountry;
  }

  // 账号分组下拉（左母号 + 右子号）
  const populateGroupSel = (sel, val) => {
    if (!sel) return;
    const opts = [node("option", "全部分组")];
    opts[0].value = "";
    for (const g of state.customGroups || []) {
      const o = node("option", g);
      o.value = g;
      opts.push(o);
    }
    const ug = node("option", "未分组");
    ug.value = "__ungrouped__";
    opts.push(ug);
    sel.replaceChildren(...opts);
    sel.value = val;
  };
  populateGroupSel(byId("fw-mother-group"), fwState.motherGroup);
  populateGroupSel(byId("fw-child-group"), fwState.childGroup);

  // 3. 渲染左侧母号列表
  const mList = byId("fw-mother-list");
  if (mList) {
    if (cls.filteredMothers.length === 0) {
      const empty = node("div", "", "fw-empty");
      const emptyMsg = fwState.motherTab === "available_ultra"
        ? "暂无未封号的 Ultra 母号"
        : fwState.motherTab === "banned_ultra"
          ? "暂无反重力已封禁的 Ultra 母号"
          : "当前筛选条件下没有母号";
      empty.append(
        node("strong", emptyMsg),
        node("p", "可切换到「全部 Ultra」「被封 Ultra」或「全部账号」选择任意车头，也可先导入并探测 Ultra 订阅账号。"),
      );
      mList.replaceChildren(empty);
    } else {
      const frag = document.createDocumentFragment();
      for (const acc of cls.filteredMothers.slice(0, 200)) {
        const isSel = mother && acc.id === mother.id;
        const row = node("div", "", "fw-row" + (isSel ? " is-selected" : ""));
        const left = node("div", "", "fw-row-left");
        const main = node("div", "", "fw-row-main");
        const emailLine = node("div", "", "fw-row-email-line");
        emailLine.append(node("span", acc.email, "fw-row-email"));
        main.append(emailLine);

        const badges = node("div", "", "fw-row-badges");
        if (isTierUltra(acc)) badges.append(node("span", "AI Ultra", "fw-pill is-violet"));
        else if (isTierPro(acc)) badges.append(node("span", "AI Pro", "fw-pill is-info"));
        if (acc.antigravityState === "available") badges.append(node("span", "反重力可用", "fw-pill is-ok"));
        else if (acc.antigravityState === "restricted") badges.append(node("span", "反重力已封", "fw-pill is-err"));
        else if (acc.antigravityState === "needs_verification") badges.append(node("span", "待验证", "fw-pill is-warn"));
        if (acc.familyRole === "member") badges.append(node("span", "家庭子号", "fw-pill"));
        const pc = fwNormalizePayCountry(acc.paymentCountry);
        if (pc) badges.append(node("span", `支付国: ${pc}`, "fw-pill is-info"));
        else if (acc.paymentProfileStatus === "no_profile") badges.append(node("span", "无支付资料", "fw-pill"));
        else badges.append(node("span", "支付国待查", "fw-pill is-warn"));

        if (Number.isInteger(acc.familyRemainingSlots) && acc.familyRemainingSlots >= 0) {
          badges.append(node("span", acc.familyRemainingSlots > 0 ? `剩 ${acc.familyRemainingSlots} 空位` : "已满员", acc.familyRemainingSlots > 0 ? "fw-pill is-ok" : "fw-pill is-err"));
        } else {
          badges.append(node("span", "空位待查", "fw-pill"));
        }
        if (acc.familySharingEnabled === "yes") badges.append(node("span", "共享已开", "fw-pill is-ok"));
        else if (acc.familySharingEnabled === "no") badges.append(node("span", "共享未开", "fw-pill is-warn"));
        if (acc.accountGroup) badges.append(node("span", acc.accountGroup, "fw-pill"));

        main.append(badges);
        left.append(main);
        row.append(left);
        row.addEventListener("click", () => {
          if (fwState.selectedMotherId !== acc.id) {
            fwState.selectedMotherId = acc.id;
            fwState.selectedChildIds.clear();
            renderFamilyWorkbench();
          }
        });
        frag.append(row);
      }
      mList.replaceChildren(frag);
    }
  }

  // 母号底栏按钮
  if (byId("fw-setup-mother-btn")) byId("fw-setup-mother-btn").disabled = !mother || fwState.running;
  if (byId("fw-probe-mother-btn")) byId("fw-probe-mother-btn").disabled = !mother || fwState.running;
  if (byId("fw-open-mother-btn")) byId("fw-open-mother-btn").disabled = !mother;

  // 4. 右侧子号区标题与 Tab 计数
  if (byId("fw-ctab-direct-cnt")) byId("fw-ctab-direct-cnt").textContent = String(cls.direct.length);
  if (byId("fw-ctab-close-cnt")) byId("fw-ctab-close-cnt").textContent = String(cls.needsClose.length);
  if (byId("fw-ctab-probe-cnt")) byId("fw-ctab-probe-cnt").textContent = String(cls.needsProbe.length);
  if (byId("fw-ctab-all-cnt")) byId("fw-ctab-all-cnt").textContent = String(cls.allSelectable.length);
  const pendingInviteList = Array.isArray(mother?.familyPendingInvites) ? mother.familyPendingInvites : [];
  if (byId("fw-ctab-mem-cnt")) byId("fw-ctab-mem-cnt").textContent = String(cls.members.length + pendingInviteList.length);
  for (const btn of document.querySelectorAll("#fw-child-tabs .fw-tab")) {
    btn.classList.toggle("is-active", btn.dataset.fwCtab === fwState.childTab);
  }

  const cap = fwEffectiveSlotCap(mother);
  const extCount = fwParseExternalEmails().length;
  const totalSelected = fwState.selectedChildIds.size + extCount;
  if (byId("fw-slot-badge")) {
    byId("fw-slot-badge").textContent = `已选 ${totalSelected} / ${cap} 位`;
  }
  if (byId("fw-right-title")) {
    byId("fw-right-title").textContent = mother
      ? `车头：${mother.email}`
      : "选择子号 · 支付清理与全自动闭环";
  }
  if (byId("fw-right-sub")) {
    byId("fw-right-sub").textContent = mother
      ? `母号支付国：${cls.motherPayCountry || "待查"} · 无支付资料万能白卡可直接上车，已有异国支付资料的子号支持一键自动关闭`
      : "请先在左侧选择一个 Ultra 母号作为车头";
  }

  // 5. 渲染右侧子号列表
  const cList = byId("fw-child-list");
  if (cList) {
    if (!mother) {
      const empty = node("div", "", "fw-empty");
      empty.append(
        node("strong", "请先选择左侧母号"),
        node("p", "选定母号后，右侧将按 Google 支付资料状态自动区分为「可直接上车（无支付资料万能白卡 / 同支付国）」、「需关支付资料」与「待查支付资料」。"),
      );
      cList.replaceChildren(empty);
    } else if (fwState.childTab === "members") {
      if (cls.members.length === 0 && pendingInviteList.length === 0) {
        const empty = node("div", "", "fw-empty");
        empty.append(
          node("strong", "该母号暂无已知家庭成员或待确认邀请"),
          node("p", "可点左侧「查支付与家庭态」从 Google 实时同步家庭成员，或在「可直接上车」勾选子号拉人。"),
        );
        cList.replaceChildren(empty);
      } else {
        const frag = document.createDocumentFragment();
        for (const mem of cls.members) {
          const row = node("div", "", "fw-row");
          const left = node("div", "", "fw-row-left");
          const main = node("div", "", "fw-row-main");
          main.append(node("span", mem.email, "fw-row-email"));
          const badges = node("div", "", "fw-row-badges");
          badges.append(node("span", "已入组", "fw-pill is-ok"));
          badges.append(node("span", isTierUltra(mem) ? "已继承 AI Ultra" : (mem.subscription || "普通账号 · 待刷新"), isTierUltra(mem) ? "fw-pill is-violet" : "fw-pill is-warn"));
          if (mem.accountGroup) badges.append(node("span", mem.accountGroup, "fw-pill"));
          main.append(badges);
          left.append(main);
          const acts = node("div", "", "fw-row-actions");
          const refBtn = button("重刷套餐", "mini-btn", async (e) => {
            e.stopPropagation();
            refBtn.disabled = true;
            try {
              const r = await invoke("rt_check", { accountId: mem.id, livePing: false });
              await loadWorkspace();
              fwAppendLog(`${mem.email} 套餐刷新完成 → ${r?.tierLabel || r?.checkStatus || "已检测"}`, "ok");
            } catch (err) {
              fwAppendLog(`${mem.email} 套餐刷新失败：${String(err.message || err)}`, "err");
            } finally {
              refBtn.disabled = false;
            }
          });
          acts.append(refBtn);
          row.append(left, acts);
          frag.append(row);
        }
        for (const pendEmail of pendingInviteList) {
          const row = node("div", "", "fw-row");
          const main = node("div", "", "fw-row-main");
          main.append(node("span", pendEmail, "fw-row-email"));
          const badges = node("div", "", "fw-row-badges");
          badges.append(node("span", "邀请待接受", "fw-pill is-warn"));
          main.append(badges);
          row.append(main);
          frag.append(row);
        }
        cList.replaceChildren(frag);
      }
    } else {
      let pool = [];
      if (fwState.childTab === "direct") pool = cls.direct;
      else if (fwState.childTab === "needs_close") pool = cls.needsClose;
      else if (fwState.childTab === "needs_probe") pool = cls.needsProbe;
      else pool = cls.allSelectable.map((a) => ({ account: a, matchType: a.paymentProfileStatus === "no_profile" ? "universal" : (a.paymentProfileStatus === "has_profile" ? "needs_close" : "needs_probe") }));

      const cq = fwState.childSearch.trim().toLowerCase();
      const filtered = pool.filter(({ account: a }) => {
        if (fwState.childGroup) {
          const g = String(a.accountGroup || "").trim();
          if (fwState.childGroup === "__ungrouped__" && g) return false;
          if (fwState.childGroup !== "__ungrouped__" && g !== fwState.childGroup) return false;
        }
        if (cq) {
          const hay = `${a.email} ${a.name || ""} ${a.accountGroup || ""} ${a.notes || ""}`.toLowerCase();
          if (!hay.includes(cq)) return false;
        }
        return true;
      });

      if (filtered.length === 0) {
        const empty = node("div", "", "fw-empty");
        empty.append(
          node("strong", "当前分类下暂无符合条件的子号"),
          node("p", fwState.childTab === "direct"
            ? "若普通子号尚未查支付资料，请点「待查支付资料」→「批查本页支付」，或切到「需关支付资料」自动关闭支付资料转万能白卡。"
            : "可切换其他子号分类标签，或调整上方搜索与分组筛选。"),
        );
        cList.replaceChildren(empty);
      } else {
        const frag = document.createDocumentFragment();
        for (const { account: acc, matchType } of filtered.slice(0, 200)) {
          const checked = fwState.selectedChildIds.has(acc.id);
          const row = node("div", "", "fw-row" + (checked ? " is-selected" : ""));
          const left = node("div", "", "fw-row-left");
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = checked;
          const togglePick = () => {
            if (fwState.selectedChildIds.has(acc.id)) {
              fwState.selectedChildIds.delete(acc.id);
            } else {
              fwState.selectedChildIds.add(acc.id);
            }
            renderFamilyWorkbench();
          };
          cb.addEventListener("click", (e) => e.stopPropagation());
          cb.addEventListener("change", togglePick);

          const main = node("div", "", "fw-row-main");
          main.append(node("span", acc.email, "fw-row-email"));
          const badges = node("div", "", "fw-row-badges");
          if (matchType === "universal") {
            badges.append(node("span", "无支付资料 · 万能直进", "fw-pill is-ok"));
          } else if (matchType === "same_country") {
            badges.append(node("span", `同支付国 (${fwNormalizePayCountry(acc.paymentCountry)}) · 直进`, "fw-pill is-ok"));
          } else if (acc.paymentProfileStatus === "has_profile") {
            const pc = fwNormalizePayCountry(acc.paymentCountry);
            badges.append(node("span", `需关支付资料${pc ? ` (${pc})` : ""}`, "fw-pill is-warn"));
          } else {
            badges.append(node("span", "支付资料待查", "fw-pill"));
          }
          if (acc.antigravityState === "available") badges.append(node("span", "反重力可用", "fw-pill is-info"));
          else if (acc.antigravityState === "needs_verification") badges.append(node("span", "待验证", "fw-pill"));
          if (acc.accountGroup) badges.append(node("span", acc.accountGroup, "fw-pill"));
          main.append(badges);
          left.append(cb, main);

          const acts = node("div", "", "fw-row-actions");
          if (acc.paymentProfileStatus === "has_profile" && !isTierUltra(acc) && !isTierPro(acc)) {
            const closePayBtn = button("关支付资料", "mini-btn", async (e) => {
              e.stopPropagation();
              if (fwState.running) return;
              await fwRunClosePayments([acc.id]);
            });
            closePayBtn.disabled = fwState.running;
            closePayBtn.title = "立即后台过重验并关闭该子号的 Google 支付资料，转为无支付资料万能白卡";
            acts.append(closePayBtn);
          }
          row.append(left, acts);
          row.addEventListener("click", togglePick);
          frag.append(row);
        }
        cList.replaceChildren(frag);
      }
    }
  }

  // 按钮可用态
  if (byId("fw-autofill-slots-btn")) byId("fw-autofill-slots-btn").disabled = !mother || fwState.running || cap === 0;
  if (byId("fw-close-selected-pay-btn")) byId("fw-close-selected-pay-btn").disabled = fwState.running || fwState.selectedChildIds.size === 0;
  if (byId("fw-run-loop-btn")) byId("fw-run-loop-btn").disabled = !mother || fwState.running || totalSelected === 0;
  if (byId("fw-stop-btn")) byId("fw-stop-btn").hidden = !fwState.running;
  if (byId("fw-probe-tab-btn")) byId("fw-probe-tab-btn").disabled = fwState.running;
}

async function fwRunClosePayments(accountIds) {
  if (!accountIds || accountIds.length === 0 || fwState.running) return;
  fwState.running = true;
  renderFamilyWorkbench();
  fwUpdateProgress(5, `准备关闭 ${accountIds.length} 个子号支付资料…`);
  fwAppendLog(`开始关闭 ${accountIds.length} 个子号支付资料（母号及付费号受硬保护跳过）`, "stage");
  try {
    await invoke("carpool_close_child_payments", {
      accountIds,
      motherId: fwState.selectedMotherId,
      concurrency: Number(byId("fw-concurrency")?.value || 2),
      autoLogin: true,
    });
    await loadWorkspace();
  } catch (err) {
    fwAppendLog("关闭支付资料异常：" + String(err.message || err), "err");
    message("关闭子号支付资料失败：" + String(err.message || err), true);
  } finally {
    fwState.running = false;
    renderFamilyWorkbench();
  }
}

async function fwRunProbePayments(accountIds) {
  if (!accountIds || accountIds.length === 0 || fwState.running) return;
  fwState.running = true;
  renderFamilyWorkbench();
  fwUpdateProgress(5, `准备探测 ${accountIds.length} 个账号支付资料与家庭态…`);
  fwAppendLog(`开始批量探测 ${accountIds.length} 个账号支付资料与家庭态…`, "stage");
  try {
    await invoke("carpool_probe_payments", {
      accountIds,
      concurrency: Number(byId("fw-concurrency")?.value || 2),
      autoLogin: true,
    });
    await loadWorkspace();
  } catch (err) {
    fwAppendLog("批量探测失败：" + String(err.message || err), "err");
    message("批量探测支付资料失败：" + String(err.message || err), true);
  } finally {
    fwState.running = false;
    renderFamilyWorkbench();
  }
}

// 绑定家庭组工作台交互事件
document.querySelectorAll("#fw-mother-tabs .fw-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    fwState.motherTab = btn.dataset.fwMtab || "available_ultra";
    fwState.selectedMotherId = "";
    fwState.selectedChildIds.clear();
    renderFamilyWorkbench();
  });
});
document.querySelectorAll("#fw-child-tabs .fw-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    fwState.childTab = btn.dataset.fwCtab || "direct";
    renderFamilyWorkbench();
  });
});
byId("fw-mother-search")?.addEventListener("input", (e) => { fwState.motherSearch = e.target.value || ""; renderFamilyWorkbench(); });
byId("fw-mother-country")?.addEventListener("change", (e) => { fwState.motherCountry = e.target.value || ""; renderFamilyWorkbench(); });
byId("fw-mother-group")?.addEventListener("change", (e) => { fwState.motherGroup = e.target.value || ""; renderFamilyWorkbench(); });
byId("fw-child-search")?.addEventListener("input", (e) => { fwState.childSearch = e.target.value || ""; renderFamilyWorkbench(); });
byId("fw-child-group")?.addEventListener("change", (e) => { fwState.childGroup = e.target.value || ""; renderFamilyWorkbench(); });
byId("fw-external-emails")?.addEventListener("input", () => renderFamilyWorkbench());
byId("fw-log-clear-btn")?.addEventListener("click", () => {
  fwState.logs = [];
  if (byId("fw-log-list")) byId("fw-log-list").replaceChildren();
});
byId("fw-log-hide-btn")?.addEventListener("click", () => {
  if (byId("fw-log-panel")) byId("fw-log-panel").hidden = true;
});

byId("fw-probe-all-pay-card")?.addEventListener("click", async () => {
  const targets = state.accounts
    .filter((a) => !a.paymentProfileStatus || a.paymentProfileStatus === "unknown" || (a.paymentProfileStatus === "has_profile" && !fwNormalizePayCountry(a.paymentCountry)))
    .slice(0, 30)
    .map((a) => a.id);
  if (targets.length === 0) {
    message("所有账号均已记录支付资料与国家信息。");
    return;
  }
  await fwRunProbePayments(targets);
});

byId("fw-probe-mother-btn")?.addEventListener("click", async () => {
  if (!fwState.selectedMotherId) return;
  await fwRunProbePayments([fwState.selectedMotherId]);
});

byId("fw-setup-mother-btn")?.addEventListener("click", async () => {
  if (!fwState.selectedMotherId || fwState.running) return;
  fwState.running = true;
  renderFamilyWorkbench();
  fwUpdateProgress(15, "母号正在建家并开启家庭共享…");
  try {
    await invoke("carpool_setup_mother", {
      motherId: fwState.selectedMotherId,
      autoLogin: true,
      fastHttp: byId("fw-opt-fast-http")?.checked !== false,
    });
    await loadWorkspace();
  } catch (err) {
    fwAppendLog("母号建家失败：" + String(err.message || err), "err");
    message("母号建家失败：" + String(err.message || err), true);
  } finally {
    fwState.running = false;
    renderFamilyWorkbench();
  }
});

byId("fw-open-mother-btn")?.addEventListener("click", () => {
  const mother = state.accounts.find((a) => a.id === fwState.selectedMotherId);
  if (mother) openAccount(mother);
});

byId("fw-probe-tab-btn")?.addEventListener("click", async () => {
  const cls = fwBuildWorkspaceClassification();
  const candidates = (fwState.childTab === "needs_probe" ? cls.needsProbe : [...cls.needsProbe, ...cls.needsClose])
    .slice(0, 20)
    .map((x) => x.account.id);
  if (candidates.length === 0) {
    message("当前无需探测支付资料的子号。");
    return;
  }
  await fwRunProbePayments(candidates);
});

byId("fw-autofill-slots-btn")?.addEventListener("click", () => {
  const cls = fwBuildWorkspaceClassification();
  const cap = fwEffectiveSlotCap(cls.mother);
  const autoClose = byId("fw-opt-close-pay")?.checked !== false;
  const extCount = fwParseExternalEmails().length;
  const need = Math.max(0, cap - extCount);
  const ordered = [
    ...cls.direct.map((x) => x.account.id),
    ...(autoClose ? cls.needsClose.map((x) => x.account.id) : []),
    ...(autoClose ? cls.needsProbe.map((x) => x.account.id) : []),
  ];
  fwState.selectedChildIds = new Set(ordered.slice(0, need));
  renderFamilyWorkbench();
  message(`已按「无支付资料万能白卡优先」自动选中 ${fwState.selectedChildIds.size} 个子号。`);
});

byId("fw-close-selected-pay-btn")?.addEventListener("click", async () => {
  const ids = [...fwState.selectedChildIds];
  if (ids.length === 0) return;
  await fwRunClosePayments(ids);
});

byId("fw-run-loop-btn")?.addEventListener("click", async () => {
  if (!fwState.selectedMotherId || fwState.running) return;
  const childIds = [...fwState.selectedChildIds];
  const externalEmails = fwParseExternalEmails();
  if (childIds.length === 0 && externalEmails.length === 0) {
    message("请先勾选子号或填写外部 Gmail 邮箱。", true);
    return;
  }
  fwState.running = true;
  renderFamilyWorkbench();
  fwUpdateProgress(8, "正在启动家庭组全自动闭环…");
  try {
    const res = await invoke("carpool_run_loop", {
      motherId: fwState.selectedMotherId,
      childIds,
      externalEmails,
      autoCloseChildPayments: byId("fw-opt-close-pay")?.checked !== false,
      autoSetupMother: byId("fw-opt-setup-mother")?.checked !== false,
      autoAcceptChildren: byId("fw-opt-accept")?.checked !== false,
      autoRefreshTier: byId("fw-opt-refresh")?.checked !== false,
      fastHttp: byId("fw-opt-fast-http")?.checked !== false,
      autoLogin: true,
      concurrency: Number(byId("fw-concurrency")?.value || 5),
      targetGroup: String(byId("fw-target-group")?.value || "").trim(),
    });
    if (res?.ok) {
      fwState.selectedChildIds.clear();
      if (byId("fw-external-emails")) byId("fw-external-emails").value = "";
    }
    await loadWorkspace();
  } catch (err) {
    fwAppendLog("全自动闭环异常：" + String(err.message || err), "err");
    message("全自动闭环执行失败：" + String(err.message || err), true);
  } finally {
    fwState.running = false;
    renderFamilyWorkbench();
  }
});

byId("fw-stop-btn")?.addEventListener("click", async () => {
  try {
    await invoke("carpool_stop");
    fwAppendLog("已请求停止任务，等待当前账号安全收尾…", "warn");
  } catch { /* ignore */ }
});

if (window.accountWorkspace.onCarpoolEvent) {
  window.accountWorkspace.onCarpoolEvent((ev) => {
    if (!ev) return;
    if (ev.type === "start") {
      fwUpdateProgress(5, ev.message || "任务启动…");
      fwAppendLog(ev.message || "任务启动", "stage");
    } else if (ev.type === "stage") {
      const pct = ev.stage === 1 ? 20 : ev.stage === 2 ? 48 : ev.stage === 3 ? 75 : 90;
      fwUpdateProgress(pct, ev.message || "");
      fwAppendLog(ev.message || "", "stage");
    } else if (ev.type === "progress") {
      const pct = ev.total > 0 ? Math.round((ev.done / ev.total) * 100) : 50;
      fwUpdateProgress(pct, `${ev.done}/${ev.total} · ${ev.message || ""}`);
      fwAppendLog(ev.message || "", ev.level || "info");
    } else if (ev.type === "log") {
      fwAppendLog(ev.message || "", ev.level || "info");
    } else if (ev.type === "done") {
      fwUpdateProgress(100, ev.message || "任务结束");
      fwAppendLog(ev.message || "任务结束", ev.cancelled ? "warn" : "ok");
    }
  });
}

// ---------- 2. Google Flow & Colab 积分单号 / 批量探测 ----------

async function probeCreditsForAccount(account) {
  if (!account || state.probingCredits.has(account.id)) return;
  state.probingCredits.add(account.id);
  renderInspector();
  try {
    message(`正在探测 ${account.email} 的 Flow 积分与 Colab 算力…`);
    const res = await invoke("credits_probe_account", {
      accountId: account.id,
      includeFlow: true,
      includeColab: true,
      autoLogin: true,
    });
    await loadWorkspace();
    const parts = [];
    if (res?.flow?.ok) parts.push(`Flow ${res.flow.remaining}${res.flow.total > 0 ? "/" + res.flow.total : ""}`);
    if (res?.colab?.ok) parts.push(`Colab ${res.colab.ccu} CCU (${res.colab.tier || "Free"})`);
    message(parts.length ? `✓ ${account.email}：${parts.join(" · ")}` : `${account.email} 探测完成（未读到积分，请确认已登录）`, parts.length === 0);
  } catch (err) {
    message(`测积分失败：${String(err.message || err)}`, true);
  } finally {
    state.probingCredits.delete(account.id);
    if (state.inspectedAccountId === account.id) renderInspector();
  }
}

const batchCreditsDialog = byId("batch-credits-dialog");
let batchCreditsRunning = false;

function resolveBatchCreditsScopeIds() {
  const scope = byId("bc-scope")?.value || "unchecked";
  if (scope === "selected") return [...state.selected];
  const filtered = filteredAccounts();
  if (scope === "unchecked") {
    return filtered.filter((a) => !(hasCreditValue(a.flowCredits) || hasCreditValue(a.colabCcu))).map((a) => a.id);
  }
  if (scope === "filtered") return filtered.map((a) => a.id);
  return state.accounts.map((a) => a.id);
}

function updateBatchCreditsSummary() {
  const ids = resolveBatchCreditsScopeIds();
  const el = byId("bc-scope-summary");
  if (el) el.textContent = `本次将探测 ${ids.length} 个账号（单浏览器会话同测 Flow 与 Colab，未登录可自动后台登录）。`;
  if (byId("bc-start-btn")) byId("bc-start-btn").disabled = batchCreditsRunning || ids.length === 0;
}

function openBatchCreditsDialog(defaultScope = "") {
  if (!batchCreditsDialog) return;
  closeAllDropdowns();
  const scopeSel = byId("bc-scope");
  if (scopeSel) {
    scopeSel.value = defaultScope || (state.selected.size > 0 ? "selected" : "unchecked");
  }
  if (byId("bc-feedback")) byId("bc-feedback").textContent = "";
  if (byId("bc-progress-wrap")) byId("bc-progress-wrap").hidden = !batchCreditsRunning;
  if (byId("bc-log") && !batchCreditsRunning) {
    byId("bc-log").hidden = true;
    byId("bc-log").replaceChildren();
  }
  updateBatchCreditsSummary();
  if (!batchCreditsDialog.open) batchCreditsDialog.showModal();
}

byId("batch-credits-button")?.addEventListener("click", () => openBatchCreditsDialog());
byId("sel-batch-credits")?.addEventListener("click", () => openBatchCreditsDialog("selected"));
byId("bc-scope")?.addEventListener("change", updateBatchCreditsSummary);
byId("bc-close")?.addEventListener("click", () => batchCreditsDialog?.close());
byId("bc-cancel-btn")?.addEventListener("click", () => batchCreditsDialog?.close());
byId("bc-stop-btn")?.addEventListener("click", async () => {
  try { await invoke("credits_probe_stop"); } catch { /* ignore */ }
});

byId("batch-credits-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (batchCreditsRunning) return;
  const ids = resolveBatchCreditsScopeIds();
  if (ids.length === 0) return;
  const includeFlow = byId("bc-inc-flow")?.checked !== false;
  const includeColab = byId("bc-inc-colab")?.checked !== false;
  if (!includeFlow && !includeColab) {
    if (byId("bc-feedback")) byId("bc-feedback").textContent = "请至少勾选 Flow 或 Colab 其中一项。";
    return;
  }
  batchCreditsRunning = true;
  if (byId("bc-start-btn")) byId("bc-start-btn").disabled = true;
  if (byId("bc-stop-btn")) byId("bc-stop-btn").hidden = false;
  if (byId("bc-progress-wrap")) byId("bc-progress-wrap").hidden = false;
  if (byId("bc-log")) { byId("bc-log").hidden = false; byId("bc-log").replaceChildren(); }
  try {
    const res = await invoke("credits_probe_batch", {
      accountIds: ids,
      includeFlow,
      includeColab,
      autoLogin: byId("bc-auto-login")?.checked !== false,
      concurrency: Number(byId("bc-concurrency")?.value || 2),
    });
    await loadWorkspace();
    if (byId("bc-feedback")) byId("bc-feedback").textContent = `探测完成：成功 ${res.okCount}，失败 ${res.failCount}`;
  } catch (err) {
    if (byId("bc-feedback")) byId("bc-feedback").textContent = "探测失败：" + String(err.message || err);
  } finally {
    batchCreditsRunning = false;
    if (byId("bc-stop-btn")) byId("bc-stop-btn").hidden = true;
    updateBatchCreditsSummary();
  }
});

if (window.accountWorkspace.onCreditsEvent) {
  window.accountWorkspace.onCreditsEvent((ev) => {
    if (!ev) return;
    if (byId("bc-progress-wrap")) byId("bc-progress-wrap").hidden = false;
    const pct = ev.total > 0 ? Math.round(((ev.done || 0) / ev.total) * 100) : 0;
    if (byId("bc-progress-bar")) byId("bc-progress-bar").style.width = pct + "%";
    if (byId("bc-progress-text")) byId("bc-progress-text").textContent = `${ev.done || 0}/${ev.total || 0} · ${ev.message || ""}`;
    const log = byId("bc-log");
    if (log && ev.message) {
      log.hidden = false;
      const line = node("div", ev.message, "ao-log-line" + (ev.ok === false ? " is-err" : (ev.ok ? " is-ok" : "")));
      log.append(line);
      log.scrollTop = log.scrollHeight;
    }
  });
}

byId("credits-filter")?.addEventListener("change", (e) => {
  state.creditsFilter = e.target.value || "";
  state.page = 1;
  render();
});

byId("toggle-credits-badges")?.addEventListener("change", async (e) => {
  state.showCreditsBadges = Boolean(e.target.checked);
  render();
  try { await invoke("settings_save", { showCreditsBadges: state.showCreditsBadges }); } catch { /* ignore */ }
});

const QUOTA_STYLE_META = [
  { id: "grid_2x2", label: "四条并排" },
  { id: "bars_4", label: "四行+倒计时" },
  { id: "rings", label: "双同心环" },
  { id: "blocks", label: "五段电量" },
];

function syncQuotaStyleUi() {
  const cur = QUOTA_STYLE_META.find((m) => m.id === state.quotaStyle) || QUOTA_STYLE_META[0];
  const cycleBtn = byId("quota-style-cycle-btn");
  if (cycleBtn) {
    cycleBtn.textContent = cur.label;
    cycleBtn.title = `当前样式：${cur.label}（点击循环切换：四条并排 / 四行+倒计时 / 双同心环 / 五段电量）`;
  }
  document.querySelectorAll("#quota-style-switcher [data-quota-style]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.quotaStyle === cur.id);
  });
}

async function setQuotaStyle(nextStyle) {
  if (!["grid_2x2", "bars_4", "rings", "blocks"].includes(nextStyle)) return;
  if (state.quotaStyle === nextStyle) return;
  state.quotaStyle = nextStyle;
  try { localStorage.setItem("caw.quotaStyle", nextStyle); } catch { /* ignore */ }
  syncQuotaStyleUi();
  render();
  try { await invoke("settings_save", { quotaStyle: nextStyle }); } catch { /* ignore */ }
}

document.querySelectorAll("#quota-style-switcher [data-quota-style]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setQuotaStyle(btn.dataset.quotaStyle);
  });
});

byId("quota-style-cycle-btn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const idx = QUOTA_STYLE_META.findIndex((m) => m.id === state.quotaStyle);
  const next = QUOTA_STYLE_META[(idx + 1) % QUOTA_STYLE_META.length];
  setQuotaStyle(next.id);
  message(`已切换额度图表样式：${next.label}`);
});

syncQuotaStyleUi();

// ---------- 3. Wave B：隔离窗口平铺、默认浏览器目标切换、代理一键故障转移 ----------

async function tileBrowserWindows(action = "tile") {
  closeAllDropdowns();
  try {
    const res = await invoke("windows_tile", { action, gap: 6 });
    if (!res?.ok) {
      message(res?.error || "窗口平铺操作失败。", true);
      return;
    }
    if (!res.count) {
      message("当前没有运行中的工作台独立浏览器窗口。");
      return;
    }
    const label = action === "front" ? "已全部置前" : action === "minimize" ? "已全部最小化" : "已完成智能网格平铺";
    message(`✓ ${label}（共 ${res.count} 个独立窗口）。`);
  } catch (err) {
    message("窗口操作失败：" + String(err.message || err), true);
  }
}

byId("kpi-tile-windows-btn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  tileBrowserWindows("tile");
});
byId("view-tile-windows-btn")?.addEventListener("click", () => tileBrowserWindows("tile"));
byId("view-front-windows-btn")?.addEventListener("click", () => tileBrowserWindows("front"));
byId("view-min-windows-btn")?.addEventListener("click", () => tileBrowserWindows("minimize"));

byId("dcb-target-browser")?.addEventListener("change", async (e) => {
  const nextKind = String(e.target.value || "chrome");
  try {
    await invoke("settings_save", { defaultBrowserTarget: nextKind });
    state.defaultChrome = await invoke("default_chrome_status", { browserKind: nextKind });
    if (state.settings) state.settings.defaultBrowserTarget = nextKind;
    renderDefaultChromeBanner();
    message(`已将默认浏览器热切目标切换为 ${currentDefaultBrowserLabel(nextKind)}。`);
  } catch (err) {
    message("切换目标浏览器失败：" + String(err.message || err), true);
  }
});

// 代理一键故障转移弹窗
const proxyFailoverDialog = byId("proxy-failover-dialog");
let lastFailoverPlan = null;

function openProxyFailoverDialog() {
  if (!proxyFailoverDialog) return;
  closeAllDropdowns();
  lastFailoverPlan = null;
  if (byId("pf-feedback")) byId("pf-feedback").textContent = "";
  if (byId("pf-summary-text")) byId("pf-summary-text").textContent = "点击「扫描」实时测试已绑定代理并生成替换预案";
  if (byId("pf-preview-wrap")) byId("pf-preview-wrap").hidden = true;
  if (byId("pf-preview-tbody")) byId("pf-preview-tbody").replaceChildren();
  if (byId("pf-apply-btn")) {
    byId("pf-apply-btn").disabled = true;
    byId("pf-apply-btn").textContent = "确认一键转移 (0)";
  }
  if (!proxyFailoverDialog.open) proxyFailoverDialog.showModal();
}

byId("batch-failover-proxy-btn")?.addEventListener("click", openProxyFailoverDialog);
byId("pool-failover-open")?.addEventListener("click", () => {
  if (proxyPoolDialog?.open) proxyPoolDialog.close();
  openProxyFailoverDialog();
});
byId("pf-close")?.addEventListener("click", () => proxyFailoverDialog?.close());
byId("pf-cancel-btn")?.addEventListener("click", () => proxyFailoverDialog?.close());

byId("pf-scan-btn")?.addEventListener("click", async () => {
  const btn = byId("pf-scan-btn");
  const fb = byId("pf-feedback");
  if (btn) { btn.disabled = true; btn.textContent = "正在检测代理并规划…"; }
  if (fb) fb.textContent = "";
  try {
    const plan = await invoke("proxy_failover_preview", {
      testLive: byId("pf-test-live")?.checked !== false,
      includeDead: true,
      includeAgyConflict: Boolean(byId("pf-inc-agy")?.checked),
      preferSameRegion: byId("pf-same-region")?.checked !== false,
      avoidAgyUsed: byId("pf-avoid-agy")?.checked !== false,
    });
    lastFailoverPlan = plan;
    if (byId("pf-summary-text")) {
      byId("pf-summary-text").textContent = `共检测 ${plan.totalBound} 个已绑代理账号：命中异常 ${plan.affectedCount} 个，可无感替换 ${plan.replaceableCount} 个${plan.unreplaceableCount > 0 ? `，无可用候选 ${plan.unreplaceableCount} 个` : ""}。`;
    }
    const tbody = byId("pf-preview-tbody");
    if (tbody) {
      tbody.replaceChildren();
      if (plan.items.length === 0) {
        const tr = document.createElement("tr");
        const td = node("td", "✓ 所有已绑定代理均健康可用，无需故障转移。");
        td.colSpan = 4;
        tr.append(td);
        tbody.append(tr);
      } else {
        for (const it of plan.items) {
          const tr = document.createElement("tr");
          tr.append(
            node("td", it.email),
            node("td", it.oldProxyLabel || it.oldHost || "—"),
            node("td", it.reason || "异常"),
            node("td", it.newProxyId ? `${it.newProxyLabel} (${it.newHost || it.newExitRegion || ""})${it.regionMatched ? " · 同国" : ""}` : "暂无可用健康节点"),
          );
          tbody.append(tr);
        }
      }
    }
    if (byId("pf-preview-wrap")) byId("pf-preview-wrap").hidden = false;
    if (byId("pf-apply-btn")) {
      byId("pf-apply-btn").disabled = plan.replaceableCount === 0;
      byId("pf-apply-btn").textContent = `确认一键转移 (${plan.replaceableCount})`;
    }
  } catch (err) {
    if (fb) fb.textContent = "扫描失败：" + String(err.message || err);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "扫描并生成故障转移预案"; }
  }
});

byId("proxy-failover-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!lastFailoverPlan) return;
  const replacements = (lastFailoverPlan.items || [])
    .filter((i) => i.newProxyId)
    .map((i) => ({ accountId: i.accountId, newProxyId: i.newProxyId }));
  if (replacements.length === 0) return;
  const applyBtn = byId("pf-apply-btn");
  if (applyBtn) applyBtn.disabled = true;
  try {
    const res = await invoke("proxy_failover_apply", { replacements });
    await loadWorkspace();
    proxyFailoverDialog?.close();
    message(`✓ 代理故障转移完成：已无缝切换 ${res.appliedCount} 个账号至健康节点。`);
  } catch (err) {
    if (byId("pf-feedback")) byId("pf-feedback").textContent = "执行转移失败：" + String(err.message || err);
    if (applyBtn) applyBtn.disabled = false;
  }
});

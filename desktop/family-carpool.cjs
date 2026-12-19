"use strict";

/**
 * ChromeDeck v0.13.0 — 家庭组拼车全自动编排引擎（desktop/family-carpool.cjs）
 *
 * 核心原则（严格解耦）：
 * 1. `region`（policies.google.com/terms 关联地区）仅决定 Antigravity 资格，与 Google 家庭组无关；
 * 2. `paymentProfileStatus` + `paymentCountry`（payments.google.com 付款资料 / 支付国家）唯一决定家庭组准入：
 *    - 子号 `paymentProfileStatus === "no_profile"`（无支付资料）= 万能直通白卡，可加入任意国家车头；
 *    - 子号 `paymentProfileStatus === "has_profile"` 且 `paymentCountry === 母号支付国家` = 同国直通；
 *    - 子号 `paymentProfileStatus === "has_profile"` 且异国/未知 = 在工作台内一键关闭支付资料转为 `no_profile` 后即可秒入组。
 * 3. 安全硬护栏：绝不允许在子号清理步骤中误关母号或含活跃 Ultra/Pro 付费订阅的账号支付资料。
 */

const profileProbe = require("./profile-probe.cjs");

const FAMILY_DETAILS_EN = "https://myaccount.google.com/family/details?hl=en";
const FAMILY_INVITE_EN = "https://myaccount.google.com/family/invitemembers?hl=en";
const FAMILIES_JOIN_EN = "https://families.google.com/?hl=en";
const ONE_SETTINGS_EN = "https://one.google.com/settings?hl=en";

const COUNTRY_ALIAS_MAP = new Map([
  ["us", "美国"], ["usa", "美国"], ["united states", "美国"], ["united states (us)", "美国"], ["america", "美国"], ["美国", "美国"], ["美國", "美国"],
  ["in", "印度"], ["india", "印度"], ["india (in)", "印度"], ["印度", "印度"],
  ["jp", "日本"], ["japan", "日本"], ["japan (jp)", "日本"], ["日本", "日本"],
  ["gb", "英国"], ["uk", "英国"], ["united kingdom", "英国"], ["united kingdom (gb)", "英国"], ["英国", "英国"], ["英國", "英国"],
  ["kr", "韩国"], ["south korea", "韩国"], ["korea", "韩国"], ["韩国", "韩国"], ["韓國", "韩国"],
  ["sg", "新加坡"], ["singapore", "新加坡"], ["新加坡", "新加坡"],
  ["tw", "台湾"], ["taiwan", "台湾"], ["台湾", "台湾"], ["台灣", "台湾"],
  ["hk", "香港"], ["hong kong", "香港"], ["香港", "香港"],
  ["ca", "加拿大"], ["canada", "加拿大"], ["加拿大", "加拿大"],
  ["au", "澳大利亚"], ["australia", "澳大利亚"], ["澳大利亚", "澳大利亚"], ["澳洲", "澳大利亚"],
  ["de", "德国"], ["germany", "德国"], ["德国", "德国"],
  ["fr", "法国"], ["france", "法国"], ["法国", "法国"],
  ["bd", "孟加拉国"], ["bangladesh", "孟加拉国"], ["孟加拉", "孟加拉国"], ["孟加拉国", "孟加拉国"],
  ["ph", "菲律宾"], ["philippines", "菲律宾"], ["菲律宾", "菲律宾"],
  ["tr", "土耳其"], ["turkey", "土耳其"], ["türkiye", "土耳其"], ["土耳其", "土耳其"],
  ["mx", "墨西哥"], ["mexico", "墨西哥"], ["墨西哥", "墨西哥"],
  ["ng", "尼日利亚"], ["nigeria", "尼日利亚"], ["尼日利亚", "尼日利亚"],
  ["pk", "巴基斯坦"], ["pakistan", "巴基斯坦"], ["巴基斯坦", "巴基斯坦"],
  ["th", "泰国"], ["thailand", "泰国"], ["泰国", "泰国"],
  ["it", "意大利"], ["italy", "意大利"], ["意大利", "意大利"],
  ["ro", "罗马尼亚"], ["romania", "罗马尼亚"], ["罗马尼亚", "罗马尼亚"],
  ["ae", "阿拉伯联合酋长国"], ["uae", "阿拉伯联合酋长国"], ["united arab emirates", "阿拉伯联合酋长国"], ["阿联酋", "阿拉伯联合酋长国"],
  ["cn", "中国"], ["china", "中国"], ["中国", "中国"],
  ["lv", "拉脱维亚"], ["latvia", "拉脱维亚"], ["拉脱维亚", "拉脱维亚"],
  ["pr", "波多黎各"], ["puerto rico", "波多黎各"], ["波多黎各", "波多黎各"],
  ["bj", "贝宁"], ["benin", "贝宁"], ["贝宁", "贝宁"],
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizePaymentCountry(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  const lower = clean.toLowerCase().replace(/\s+/g, " ");
  if (COUNTRY_ALIAS_MAP.has(lower)) return COUNTRY_ALIAS_MAP.get(lower);
  const parenCode = lower.match(/\(([a-z]{2})\)\s*$/);
  if (parenCode && COUNTRY_ALIAS_MAP.has(parenCode[1])) {
    return COUNTRY_ALIAS_MAP.get(parenCode[1]);
  }
  const stripped = lower.replace(/\s*\([a-z]{2}\)\s*$/, "").trim();
  if (COUNTRY_ALIAS_MAP.has(stripped)) return COUNTRY_ALIAS_MAP.get(stripped);
  return clean;
}

function isAccountUltra(acc) {
  return /ultra/i.test(String(acc?.subscription || ""));
}

function isAccountPro(acc) {
  return /\bpro\b/i.test(String(acc?.subscription || "")) && !isAccountUltra(acc);
}

/**
 * 安全硬护栏：判断账号是否持有付费订阅（Ultra/Pro），禁止被误关闭付款资料。
 */
function isPaymentCloseProtected(account, motherIdOrOpts = "") {
  if (!account) return { protected: true, reason: "账号不存在" };
  const motherId = typeof motherIdOrOpts === "object" && motherIdOrOpts !== null
    ? String(motherIdOrOpts.motherId || "")
    : String(motherIdOrOpts || "");
  if (motherId && account.id === motherId) {
    return { protected: true, reason: "当前选定母号禁止关闭支付资料" };
  }
  if (isAccountUltra(account) && account.familyRole !== "member") {
    return { protected: true, reason: "该号持有 Google AI Ultra 订阅，受安全锁保护禁止关闭支付资料" };
  }
  if (isAccountPro(account) && account.familyRole !== "member") {
    return { protected: true, reason: "该号持有 Google AI Pro 订阅，受安全锁保护禁止关闭支付资料" };
  }
  return { protected: false, reason: "" };
}

/**
 * 纯函数：解析 one.google.com/_/SubscriptionsManagementUi/data/batchexecute?rpcids=GI6Jdd 返回。
 * 实测样本：)]}'\n173\n[["wrb.fr","GI6Jdd","[[null,null,\"US\",null,null,\"30 TB\",null,\"0\",\"__UNKNOWN__\"]]",null,null,null,"generic"]]
 */
function parseOneSettingsGi6jdd(rawText) {
  const raw = String(rawText || "");
  if (!raw.includes("GI6Jdd")) return { ok: false, paymentCountry: "", storagePlan: "" };
  const cleaned = raw.replace(/^\)\]\}'\s*/, "");
  let payloadStr = "";
  for (const line of cleaned.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("[")) continue;
    try {
      const outer = JSON.parse(trimmed);
      if (Array.isArray(outer)) {
        for (const item of outer) {
          if (Array.isArray(item) && item[0] === "wrb.fr" && item[1] === "GI6Jdd" && typeof item[2] === "string") {
            payloadStr = item[2];
            break;
          }
        }
      }
    } catch { /* ignore non-json chunk */ }
    if (payloadStr) break;
  }
  if (!payloadStr) return { ok: false, paymentCountry: "", storagePlan: "" };
  try {
    const inner = JSON.parse(payloadStr);
    const row = Array.isArray(inner) && Array.isArray(inner[0]) ? inner[0] : inner;
    const rawCode = typeof row?.[2] === "string" ? row[2].trim() : "";
    const storagePlan = typeof row?.[5] === "string" ? row[5].trim() : "";
    return {
      ok: Boolean(rawCode || storagePlan),
      countryCode: rawCode,
      paymentCountry: normalizePaymentCountry(rawCode),
      storagePlan,
    };
  } catch {
    return { ok: false, paymentCountry: "", storagePlan: "" };
  }
}

/**
 * 纯函数：解析子号在 myaccount.google.com/family/details 或 families.google.com 看到的待处理邀请页状态。
 */
function parseFamilyAcceptPage({ url = "", text = "", buttons = [] } = {}) {
  const href = String(url || "");
  const body = String(text || "");
  const btns = Array.isArray(buttons) ? buttons : [];

  if (/accounts\.google\.com/i.test(href)) {
    return { state: "need_login", targetButton: null, reason: "需要登录 Google 账号" };
  }
  if (/you(?:'re| are) now in|welcome to the family|已加入家人群组|已加入家庭群組|leave family group|退出家人群组/i.test(body)
    && !/invited you to join|邀请你加入|邀請你加入|accept invitation|接受邀请/i.test(body)) {
    return { state: "joined", targetButton: null, reason: "已成功加入家庭组" };
  }
  if (/not in the same country|different country|不在同一个国家|不在同一個國家|12 months|12 个月内只能切换一次|already in a family|已经在另一个家人群组/i.test(body)) {
    return { state: "blocked", targetButton: null, reason: body.slice(0, 220) };
  }

  const acceptMatchers = [
    /^(accept invitation|join family|join family group|join|接受邀请|接受邀請|加入家人群组|加入家庭群組|加入)$/i,
    /^(get started|continue|next|confirm|开始使用|繼續|继续|下一步|确认|確認)$/i,
  ];
  for (const re of acceptMatchers) {
    const hit = btns.find((b) => !b.disabled && re.test(String(b.text || "").trim()));
    if (hit) {
      return { state: "action_available", targetButton: hit, reason: hit.text };
    }
  }
  if (/no invitations|create a family group|创建家人群组|建立家庭群組/i.test(body)) {
    return { state: "no_invite", targetButton: null, reason: "页面未检测到待确认的家庭组邀请" };
  }
  return { state: "loading", targetButton: null, reason: "" };
}

/**
 * 纯函数：计算家庭组拼车工作台的全量 4 格 KPI、母号列表与子号分层。
 * 严格使用 paymentProfileStatus + paymentCountry 判定准入，绝不混淆 terms `region`。
 */
function classifyCarpoolWorkspace(accounts = [], selectedMotherId = "", opts = {}) {
  const list = Array.isArray(accounts) ? accounts : [];
  const motherScope = opts.motherScope || "available_ultra"; // available_ultra | all_ultra | banned_ultra | all
  const motherCountryFilter = normalizePaymentCountry(opts.motherCountry || "");
  const motherGroupFilter = String(opts.motherGroup || "").trim();
  const motherQuery = String(opts.motherQuery || "").trim().toLowerCase();

  // 按 familyGroupId 统计库内已知家庭组成员数
  const groupMemberCounts = new Map();
  for (const a of list) {
    if (a.familyGroupId) {
      groupMemberCounts.set(a.familyGroupId, (groupMemberCounts.get(a.familyGroupId) || 0) + 1);
    }
  }

  // 统计全库可用未入组普号（按支付资料分类）
  let freeAvailTotal = 0;
  let freeUniversalNoProfile = 0;
  let freeHasProfile = 0;
  let freeUnknownPayment = 0;
  const freeByPayCountry = new Map();

  let ultraTotal = 0;
  let ultraBannedRevitalizable = 0;
  let ultraEstimatedSlots = 0;
  let familyMembersTotal = 0;
  let familyMembersInheritedUltra = 0;
  let familyMembersNeedsRefresh = 0;
  let paymentUnknownTargetCount = 0;

  for (const a of list) {
    const ultra = isAccountUltra(a);
    const pro = isAccountPro(a);
    const isFree = !ultra && !pro;
    const payStatus = a.paymentProfileStatus || "unknown";
    const payCountry = normalizePaymentCountry(a.paymentCountry || "");
    const knownGroupSize = a.familyGroupId ? (groupMemberCounts.get(a.familyGroupId) || 1) : 0;
    const estRemaining = a.familyRemainingSlots != null
      ? a.familyRemainingSlots
      : (a.familyRole === "manager" ? Math.max(0, 6 - knownGroupSize) : 5);

    if (ultra) {
      ultraTotal += 1;
      if (a.antigravityState === "restricted" && a.familyRole !== "member" && estRemaining > 0) {
        ultraBannedRevitalizable += 1;
        ultraEstimatedSlots += estRemaining;
      }
      if (payStatus === "unknown" && a.familyRole !== "member") {
        paymentUnknownTargetCount += 1;
      }
    }
    if (a.familyRole === "member") {
      familyMembersTotal += 1;
      if (ultra) familyMembersInheritedUltra += 1;
      else familyMembersNeedsRefresh += 1;
    }
    if (isFree && a.antigravityState === "available" && a.familyRole !== "member" && a.familyRole !== "manager") {
      freeAvailTotal += 1;
      if (payStatus === "no_profile") freeUniversalNoProfile += 1;
      else if (payStatus === "has_profile") {
        freeHasProfile += 1;
        if (payCountry) freeByPayCountry.set(payCountry, (freeByPayCountry.get(payCountry) || 0) + 1);
      } else {
        freeUnknownPayment += 1;
        paymentUnknownTargetCount += 1;
      }
    }
  }

  // 构建母号候选列表
  const paymentCountriesSet = new Set();
  const mothers = [];
  for (const a of list) {
    const ultra = isAccountUltra(a);
    if (motherScope === "available_ultra" && !(ultra && a.antigravityState !== "restricted" && a.familyRole !== "member")) continue;
    if (motherScope === "banned_ultra" && !(ultra && a.antigravityState === "restricted" && a.familyRole !== "member")) continue;
    if (motherScope === "all_ultra" && !(ultra && a.familyRole !== "member")) continue;

    const payCountry = normalizePaymentCountry(a.paymentCountry || "");
    if (payCountry) paymentCountriesSet.add(payCountry);
    if (motherCountryFilter && payCountry !== motherCountryFilter) continue;
    if (motherGroupFilter && (a.accountGroup || "") !== motherGroupFilter) continue;
    if (motherQuery) {
      const hay = `${a.email} ${a.name || ""} ${a.notes || ""} ${a.accountGroup || ""} ${payCountry}`.toLowerCase();
      if (!hay.includes(motherQuery)) continue;
    }

    const knownGroupSize = a.familyGroupId ? (groupMemberCounts.get(a.familyGroupId) || 1) : (a.familyRole === "manager" ? 1 : 0);
    const remainingSlots = a.familyRemainingSlots != null
      ? a.familyRemainingSlots
      : (a.familyRole === "manager" ? Math.max(0, 6 - knownGroupSize) : 5);
    const sameCountryFree = payCountry ? (freeByPayCountry.get(payCountry) || 0) : 0;
    const directMatchCount = freeUniversalNoProfile + sameCountryFree;

    mothers.push({
      account: a,
      paymentCountry: payCountry,
      remainingSlots,
      knownMemberCount: Math.max(0, knownGroupSize - (a.familyRole === "manager" ? 1 : 0)),
      pendingCount: Array.isArray(a.familyPendingInvites) ? a.familyPendingInvites.length : 0,
      sharingEnabled: a.familySharingEnabled || "unknown",
      hasFamily: Boolean(a.familyGroupId || a.familyRole === "manager"),
      directMatchCount,
    });
  }

  // 排序：有空位 > 未封号可用 Ultra 优先 > 可直接匹配子号数 > 已开共享 > 已查支付国家
  mothers.sort((x, y) => {
    const xOpen = x.remainingSlots > 0 ? 1 : 0;
    const yOpen = y.remainingSlots > 0 ? 1 : 0;
    if (xOpen !== yOpen) return yOpen - xOpen;
    const xAvail = x.account.antigravityState === "available" ? 2 : (x.account.antigravityState !== "restricted" ? 1 : 0);
    const yAvail = y.account.antigravityState === "available" ? 2 : (y.account.antigravityState !== "restricted" ? 1 : 0);
    if (xAvail !== yAvail) return yAvail - xAvail;
    if (x.directMatchCount !== y.directMatchCount) return y.directMatchCount - x.directMatchCount;
    const xShared = x.sharingEnabled === "yes" ? 1 : 0;
    const yShared = y.sharingEnabled === "yes" ? 1 : 0;
    if (xShared !== yShared) return yShared - xShared;
    if (x.remainingSlots !== y.remainingSlots) return y.remainingSlots - x.remainingSlots;
    const xPay = x.paymentCountry ? 1 : 0;
    const yPay = y.paymentCountry ? 1 : 0;
    if (xPay !== yPay) return yPay - xPay;
    return String(x.account.email).localeCompare(String(y.account.email));
  });

  const selectedMother = mothers.find((m) => m.account.id === selectedMotherId)
    || (selectedMotherId ? null : mothers[0])
    || null;
  const motherAcc = selectedMother?.account || list.find((a) => a.id === selectedMotherId) || null;
  const motherPayCountry = normalizePaymentCountry(motherAcc?.paymentCountry || "");

  // 右栏子号分层（严格按支付资料与支付国家判定！）
  const directReady = [];
  const needsClosePayment = [];
  const needsProbePayment = [];
  const allSelectable = [];
  const membersAndPending = [];

  if (motherAcc) {
    const pendingSet = new Set((motherAcc.familyPendingInvites || []).map((e) => String(e || "").toLowerCase()));
    const childQuery = String(opts.childQuery || "").trim().toLowerCase();
    const childGroupFilter = String(opts.childGroup || "").trim();

    for (const a of list) {
      if (a.id === motherAcc.id) continue;
      const inThisFamily = Boolean(motherAcc.familyGroupId && a.familyGroupId === motherAcc.familyGroupId);
      const isPending = pendingSet.has(String(a.email || "").toLowerCase());
      if (inThisFamily || isPending) {
        membersAndPending.push({
          account: a,
          status: inThisFamily ? (isAccountUltra(a) ? "inherited_ultra" : "joined_needs_refresh") : "pending_invite",
          paymentCountry: normalizePaymentCountry(a.paymentCountry || ""),
        });
        continue;
      }

      const ultra = isAccountUltra(a);
      const pro = isAccountPro(a);
      const isFree = !ultra && !pro;
      const payStatus = a.paymentProfileStatus || "unknown";
      const payCountry = normalizePaymentCountry(a.paymentCountry || "");
      const alreadyOtherFamily = Boolean(a.familyRole === "member" || a.familyRole === "manager");
      const protectedCheck = isPaymentCloseProtected(a, motherAcc.id);

      let entryReason = "";
      let category = "other";
      if (payStatus === "no_profile") {
        category = "direct_universal";
        entryReason = "无支付资料 · 万能直通";
      } else if (payStatus === "has_profile" && motherPayCountry && payCountry && payCountry === motherPayCountry) {
        category = "direct_same_country";
        entryReason = `同支付国家 (${payCountry}) · 可直通`;
      } else if (payStatus === "has_profile") {
        category = "needs_close";
        entryReason = payCountry
          ? `异国支付资料 (${payCountry}) · 需先关闭`
          : "已有支付资料（国家未明）· 需先关闭";
      } else {
        category = "needs_probe";
        entryReason = "支付资料待查";
      }

      const item = {
        account: a,
        payStatus,
        paymentCountry: payCountry,
        category,
        entryReason,
        alreadyOtherFamily,
        closeProtected: protectedCheck.protected,
        closeProtectedReason: protectedCheck.reason,
        isFreeAvailable: isFree && a.antigravityState === "available" && !alreadyOtherFamily,
      };

      // 搜索过滤应用到全部自选，常规 Tab 仅收「反重力可用且未入其他组的普号」
      const matchesChildSearch = (!childGroupFilter || (a.accountGroup || "") === childGroupFilter)
        && (!childQuery || `${a.email} ${a.name || ""} ${a.notes || ""} ${a.accountGroup || ""} ${payCountry}`.toLowerCase().includes(childQuery));

      if (matchesChildSearch && !alreadyOtherFamily) {
        allSelectable.push(item);
      }
      if (item.isFreeAvailable && matchesChildSearch) {
        if (category === "direct_universal" || category === "direct_same_country") {
          directReady.push(item);
        } else if (category === "needs_close") {
          needsClosePayment.push(item);
        } else {
          needsProbePayment.push(item);
        }
      }
    }

    // 把未入库的外部待确认邮箱也放进 membersAndPending
    const knownEmails = new Set(membersAndPending.map((m) => String(m.account?.email || "").toLowerCase()));
    for (const em of pendingSet) {
      if (!knownEmails.has(em)) {
        membersAndPending.push({ account: null, email: em, status: "pending_external", paymentCountry: "" });
      }
    }

    // directReady 优先把「无支付资料（万能直通）」置顶
    directReady.sort((a, b) => {
      if (a.category !== b.category) return a.category === "direct_universal" ? -1 : 1;
      return String(a.account.email).localeCompare(String(b.account.email));
    });
    allSelectable.sort((a, b) => {
      const rank = (x) => (x.isFreeAvailable && x.category === "direct_universal" ? 0
        : x.isFreeAvailable && x.category === "direct_same_country" ? 1
        : x.isFreeAvailable ? 2 : 3);
      const d = rank(a) - rank(b);
      return d !== 0 ? d : String(a.account.email).localeCompare(String(b.account.email));
    });
  }

  return {
    kpis: {
      ultraTotal,
      ultraBannedRevitalizable,
      ultraEstimatedSlots,
      freeAvailTotal,
      freeUniversalNoProfile,
      freeHasProfile,
      freeUnknownPayment,
      familyMembersTotal,
      familyMembersInheritedUltra,
      familyMembersNeedsRefresh,
      paymentUnknownTargetCount,
    },
    paymentCountries: [...paymentCountriesSet].sort((a, b) => a.localeCompare(b, "zh-CN")),
    mothers,
    selectedMother,
    directReady,
    needsClosePayment,
    needsProbePayment,
    allSelectable,
    membersAndPending,
  };
}

// ========================= 实机 CDP 动作编排 =========================

async function evalPageJson(pageWs, expr, timeoutMs = 8000) {
  const res = await profileProbe.cdpSend(pageWs, "Runtime.evaluate", {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
  }, timeoutMs);
  return res?.result?.value;
}

async function inspectInteractivePage(pageWs) {
  return evalPageJson(pageWs, `(() => {
    const btns = Array.from(document.querySelectorAll('button, a, [role="button"], [role="link"]'))
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 4 && r.height > 4 && e.offsetParent !== null;
      })
      .map((e) => {
        const r = e.getBoundingClientRect();
        return {
          tag: e.tagName,
          text: (e.innerText || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().slice(0, 100),
          href: e.getAttribute('href') || '',
          disabled: Boolean(e.disabled || e.getAttribute('aria-disabled') === 'true'),
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
        };
      });
    const inviteInput = (() => {
      const el = Array.from(document.querySelectorAll('input')).find((e) => {
        const r = e.getBoundingClientRect();
        const ph = (e.placeholder || '') + ' ' + (e.getAttribute('aria-label') || '');
        if (/search/i.test(ph)) return false;
        return r.width > 50 && r.height > 15 && r.top > 120 && e.offsetParent !== null;
      });
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })();
    const opts = Array.from(document.querySelectorAll('[role="option"], [role="listbox"] li, [data-email]'))
      .filter((e) => e.offsetParent !== null)
      .map((e) => {
        const r = e.getBoundingClientRect();
        return { text: (e.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 80), x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
    return {
      url: location.href,
      body: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1500),
      btns,
      inviteInput,
      opts,
    };
  })()`);
}

/**
 * 探测母号的真实支付国家（GI6Jdd + payments）与家庭组状态（建家态、空位数、共享态、待确认列表）。
 */
async function probeMotherStatus({ browser, profileDir, account, bridgeProxyUrl = "", chromePath = "", shardxBinaryPath = "", edgePath = "", bravePath = "", extraArgs = [], credentials = {} }) {
  const sess = await profileProbe.launchOffscreenProbeSession({
    browser, profileDir, account, bridgeProxyUrl, chromePath, shardxBinaryPath, edgePath, bravePath, extraArgs,
    startUrl: FAMILY_DETAILS_EN,
  });
  try {
    try { await profileProbe.cdpSend(sess.pageWs, "Emulation.setFocusEmulationEnabled", { enabled: true }, 4000); } catch {}
    let familyParsed = null;
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      try {
        const snap = await evalPageJson(sess.pageWs, `(() => ({
          href: location.href,
          ready: document.readyState === "complete",
          text: (document.body?.innerText || "").trim(),
          links: Array.from(document.querySelectorAll("a[href]")).map((a) => ({
            href: a.getAttribute("href") || "",
            text: (a.innerText || a.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim(),
          })),
        }))()`);
        if (!snap?.href) continue;
        if (/accounts\.google\.com/i.test(snap.href)) {
          return { ok: false, signedIn: false, status: "need_login", reason: "母号未登录（跳转 accounts.google.com）" };
        }
        if (/myaccount\.google\.com\/family/i.test(snap.href) && (snap.text.length > 80 || i >= 12)) {
          familyParsed = profileProbe.parseFamilyDetailsPage(snap);
          if (familyParsed.hasFamilyGroup || snap.ready) break;
        }
      } catch { /* retry */ }
    }

    // 顺手读取 one.google.com/settings 拿精确支付国家（GI6Jdd）+ 30TB 套餐，零重验！
    let paymentCountry = normalizePaymentCountry(account.paymentCountry || "");
    let storagePlan = "";
    let oneFamilySharing = familyParsed?.familySharingEnabled || "unknown";
    try {
      const ws = new WebSocket(sess.pageWs);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      let seq = 1;
      const pending = new Map();
      const giReqs = new Map();
      const giBodies = [];
      const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = seq++;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
      ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data || ""));
        if (msg.id && pending.has(msg.id)) {
          const { resolve, reject } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
          return;
        }
        if (msg.method === "Network.responseReceived" && /rpcids=GI6Jdd/i.test(msg.params?.response?.url || "")) {
          giReqs.set(msg.params.requestId, true);
        } else if (msg.method === "Network.loadingFinished" && giReqs.has(msg.params?.requestId)) {
          const rid = msg.params.requestId;
          giReqs.delete(rid);
          giBodies.push(send("Network.getResponseBody", { requestId: rid }).then((b) => String(b?.body || "")).catch(() => ""));
        }
      };
      await send("Network.enable");
      await send("Page.navigate", { url: ONE_SETTINGS_EN });
      await sleep(4200);
      const bodies = await Promise.all(giBodies);
      for (const b of bodies) {
        const g = parseOneSettingsGi6jdd(b);
        if (g.ok) {
          if (g.paymentCountry) paymentCountry = g.paymentCountry;
          if (g.storagePlan) storagePlan = g.storagePlan;
        }
      }
      ws.close();
    } catch { /* non-fatal */ }

    // 若 GI6Jdd 未拿到，尝试直接读 payments.google.com 详情
    let paymentProfileStatus = paymentCountry ? "has_profile" : (account.paymentProfileStatus || "unknown");
    if (!paymentCountry) {
      try {
        await sess.close();
        const det = await profileProbe.probePaymentProfileDetails({
          browser, profileDir, account, bridgeProxyUrl, chromePath, edgePath, bravePath, shardxBinaryPath, extraArgs, credentials,
        });
        if (det?.paymentProfileStatus) paymentProfileStatus = det.paymentProfileStatus;
        if (det?.country) paymentCountry = normalizePaymentCountry(det.country);
      } catch { /* non-fatal */ }
    }

    return {
      ok: true,
      signedIn: true,
      hasFamilyGroup: Boolean(familyParsed?.hasFamilyGroup),
      isManager: familyParsed?.isManager ?? null,
      familyGroupId: familyParsed?.familyGroupId || "",
      remainingSlots: familyParsed?.remainingSlots ?? (familyParsed?.hasFamilyGroup ? Math.max(0, 6 - (familyParsed.members?.length || 1)) : 5),
      familySharingEnabled: oneFamilySharing,
      sharedPlan: familyParsed?.sharedPlan || (storagePlan === "30 TB" ? "Google AI Ultra" : ""),
      storagePlan,
      members: familyParsed?.members || [],
      pendingInvites: familyParsed?.pendingInvites || [],
      paymentProfileStatus,
      paymentCountry,
    };
  } finally {
    try { await sess.close(); } catch {}
  }
}

/**
 * 母号一站式：建家 + 开启 Google One 家庭共享 + 可选单次批量发送 1–5 份子号邀请。
 */
async function setupMotherAndInvite({
  browser,
  profileDir,
  account,
  bridgeProxyUrl = "",
  chromePath = "",
  shardxBinaryPath = "",
  edgePath = "",
  bravePath = "",
  ensureSharing = true,
  invitees = [],
  onLog = null,
}) {
  const log = (msg) => { if (typeof onLog === "function") onLog(msg); };
  const cleanInvitees = [...new Set((invitees || []).map((e) => String(e || "").trim().toLowerCase()).filter((e) => e.includes("@")))].slice(0, 5);
  const sess = await profileProbe.launchOffscreenProbeSession({
    browser, profileDir, account, bridgeProxyUrl, chromePath, shardxBinaryPath, edgePath, bravePath,
    startUrl: FAMILY_DETAILS_EN,
  });

  try {
    try { await profileProbe.cdpSend(sess.pageWs, "Emulation.setFocusEmulationEnabled", { enabled: true }, 4000); } catch {}

    let page = null;
    for (let i = 0; i < 20; i++) {
      await sleep(550);
      try {
        page = await inspectInteractivePage(sess.pageWs);
        if (/accounts\.google\.com/i.test(page.url)) {
          return { ok: false, status: "need_login", reason: "母号未登录（跳转 accounts.google.com）" };
        }
        if (/myaccount\.google\.com\/family/i.test(page.url) && page.body.length > 80) break;
      } catch { /* retry */ }
    }
    if (!page) return { ok: false, status: "timeout", reason: "family/details 加载超时" };

    const hasGetStarted = page.btns.some((b) => b.y > 70 && /^get started$/i.test(b.text));
    const hasSendInvLink = page.btns.some((b) => b.y > 70 && /^send invitations?/i.test(b.text));
    const isMemberOnly = /leave family group/i.test(page.body) && !hasSendInvLink && !/family manager/i.test(page.body);
    if (isMemberOnly) {
      return { ok: false, status: "not_manager", reason: "该母号当前已是其他家庭组普通成员（非管理员）" };
    }

    let createdFamily = false;
    if (hasGetStarted) {
      log("检测到母号尚未建家，正在自动创建 Google 家庭组…");
      const b1 = page.btns.find((b) => b.y > 70 && /^get started$/i.test(b.text));
      await profileProbe.cdpClickAt(sess.pageWs, b1.x, b1.y);

      let setupBtn = null;
      for (let i = 0; i < 20; i++) {
        await sleep(500);
        try {
          page = await inspectInteractivePage(sess.pageWs);
          if (/accounts\.google\.com/i.test(page.url)) return { ok: false, status: "reauth_required", reason: "建家前触发身份重验" };
          setupBtn = page.btns.find((b) => b.y > 70 && /^set up a family group$/i.test(b.text));
          if (setupBtn) break;
        } catch {}
      }
      if (!setupBtn) return { ok: false, status: "create_failed", reason: `未找到 Set up a Family Group (${page?.url})` };
      await profileProbe.cdpClickAt(sess.pageWs, setupBtn.x, setupBtn.y);

      let confirmBtn = null;
      let setupReclicked = false;
      for (let i = 0; i < 24; i++) {
        await sleep(500);
        try {
          page = await inspectInteractivePage(sess.pageWs);
          if (/accounts\.google\.com/i.test(page.url)) return { ok: false, status: "reauth_required", reason: "确认建家时触发身份重验" };
          if (/can't create a family group|already in a family|not eligible|12 months/i.test(page.body)) {
            return { ok: false, status: "create_rejected", reason: "建家被拒：" + page.body.slice(0, 180) };
          }
          confirmBtn = page.btns.find((b) => b.y > 70 && !b.disabled && /^confirm$/i.test(b.text));
          if (confirmBtn) break;
          if (!setupReclicked && i === 10 && /\/family\/create\b/i.test(page.url)) {
            setupReclicked = true;
            const s2 = page.btns.find((b) => b.y > 70 && /^set up a family group$/i.test(b.text));
            if (s2) await profileProbe.cdpClickAt(sess.pageWs, s2.x, s2.y);
          }
        } catch {}
      }
      if (!confirmBtn) return { ok: false, status: "create_failed", reason: `未找到 Confirm 按钮 (${page?.url})` };
      await profileProbe.cdpClickAt(sess.pageWs, confirmBtn.x, confirmBtn.y);

      let reclicked = false;
      for (let i = 0; i < 34; i++) {
        await sleep(500);
        try {
          page = await inspectInteractivePage(sess.pageWs);
          if (/accounts\.google\.com/i.test(page.url)) return { ok: false, status: "reauth_required", reason: "Confirm 后要求重新验证" };
          if (/family\/invitemembers/i.test(page.url)) { createdFamily = true; break; }
          if (/can't create|unable to create|something went wrong|12 months/i.test(page.body)) {
            return { ok: false, status: "create_rejected", reason: "建家被拒：" + page.body.slice(0, 180) };
          }
          if (!reclicked && i === 12 && /createconfirmation/i.test(page.url)) {
            reclicked = true;
            const c2 = page.btns.find((b) => b.y > 70 && !b.disabled && /^confirm$/i.test(b.text));
            if (c2) await profileProbe.cdpClickAt(sess.pageWs, c2.x, c2.y);
          }
        } catch {}
      }
      if (!createdFamily) return { ok: false, status: "create_timeout", reason: "点击 Confirm 后未跳转到邀请页" };
      log("母号已成功创建 Google 家庭组。");
    }

    // 2. 开启 Google One 家庭共享（若尚未开启）
    let sharingEnabled = /sharing this plan with your family|sharing google one with your family/i.test(page.body) ? "yes" : "unknown";
    if (ensureSharing && sharingEnabled !== "yes") {
      log("正在检查并开启 Google One 家庭共享开关…");
      await profileProbe.cdpSend(sess.pageWs, "Page.navigate", { url: ONE_SETTINGS_EN }, 8000);
      await sleep(4200);
      const famHdr = await evalPageJson(sess.pageWs, `(() => {
        const el = Array.from(document.querySelectorAll('[role="button"]')).find((b) => /manage family settings|管理家人群组设置|管理家庭群組設定/i.test(b.innerText || ''));
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { controls: el.getAttribute('aria-controls') || '', expanded: el.getAttribute('aria-expanded') || '', x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      if (famHdr) {
        if (famHdr.expanded !== "true") {
          await profileProbe.cdpClickAt(sess.pageWs, famHdr.x, famHdr.y);
          await sleep(1400);
        }
        const sw = await evalPageJson(sess.pageWs, `((cid) => {
          const scope = (cid && document.getElementById(cid)) || document;
          const list = Array.from(scope.querySelectorAll('[role="switch"], input[type="checkbox"]')).map((el) => {
            const r = el.getBoundingClientRect();
            const ctx = (el.getAttribute('aria-label') || '') + ' ' + ((el.closest('[role="listitem"], section, li, div')?.parentElement?.innerText) || '');
            return {
              checked: el.getAttribute('aria-checked') === 'true' || Boolean(el.checked),
              ctx: ctx.replace(/\\s+/g, ' ').slice(0, 180),
              x: r.left + r.width / 2,
              y: r.top + r.height / 2,
              visible: r.width > 4 && r.height > 4,
            };
          });
          return list.find((s) => s.visible && /share google one|family|共享|家人|家庭/i.test(s.ctx)) || null;
        })(${JSON.stringify(famHdr.controls || "")})`);
        if (sw) {
          if (sw.checked) {
            sharingEnabled = "yes";
            log("Google One 家庭共享已处于开启状态。");
          } else {
            await profileProbe.cdpClickAt(sess.pageWs, sw.x, sw.y);
            await sleep(1200);
            // 若弹出二次确认弹窗（Share / Turn on / Confirm），自动点确认
            const confirmDlg = await evalPageJson(sess.pageWs, `(() => {
              const dlgs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).filter((d) => d.getBoundingClientRect().width > 0);
              for (const d of dlgs) {
                const b = Array.from(d.querySelectorAll('button, [role="button"]')).find((el) => /^(share|turn on|confirm|ok|开启|共享|确认)$/i.test((el.innerText || '').trim()));
                if (b) { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
              }
              return null;
            })()`);
            if (confirmDlg) {
              await profileProbe.cdpClickAt(sess.pageWs, confirmDlg.x, confirmDlg.y);
              await sleep(1400);
            }
            sharingEnabled = "yes";
            log("已开启 Google One 家庭共享。");
          }
        } else {
          log("未在 one.google.com/settings 找到独立共享开关（可能随建家自动生效或需母号持有活跃方案）。");
        }
      }
    }

    // 3. 若传入了子号列表，单次窗口批量发送 1–5 份邀请
    const invitedEmails = [];
    const skippedAlready = [];
    if (cleanInvitees.length > 0) {
      log(`正在向 ${cleanInvitees.length} 个子号批量发送家庭组邀请…`);
      if (!/family\/invitemembers/i.test(page.url)) {
        await profileProbe.cdpSend(sess.pageWs, "Page.navigate", { url: FAMILY_INVITE_EN }, 8000);
        await sleep(2200);
      }

      let inp = null;
      for (let i = 0; i < 30; i++) {
        await sleep(500);
        try {
          page = await inspectInteractivePage(sess.pageWs);
          if (/accounts\.google\.com/i.test(page.url)) return { ok: false, status: "reauth_required", reason: "邀请页要求重新验证" };
          if (page.inviteInput) { inp = page.inviteInput; break; }
          if (/no invitations left|0 left|family group is full/i.test(page.body)) {
            return { ok: false, status: "family_full", reason: "母号家庭组名额已满（0 空位）", sharingEnabled };
          }
        } catch {}
      }
      if (!inp) return { ok: false, status: "invite_input_missing", reason: `未找到邀请输入框 (${page?.url})`, sharingEnabled };

      await profileProbe.cdpClickAt(sess.pageWs, inp.x, inp.y);
      await sleep(250);
      for (const em of cleanInvitees) {
        if (page.body.toLowerCase().includes(em)) {
          skippedAlready.push(em);
          continue;
        }
        await profileProbe.cdpSend(sess.pageWs, "Input.insertText", { text: em }, 4000);
        await sleep(550);
        await profileProbe.cdpSend(sess.pageWs, "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }, 4000);
        await profileProbe.cdpSend(sess.pageWs, "Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }, 4000);
        await sleep(650);
        invitedEmails.push(em);
      }

      if (invitedEmails.length > 0) {
        await sleep(600);
        page = await inspectInteractivePage(sess.pageWs);
        let sendBtn = page.btns.find((b) => b.y > 70 && /^send$/i.test(b.text));
        if (sendBtn && sendBtn.disabled && page.opts.length > 0) {
          await profileProbe.cdpClickAt(sess.pageWs, page.opts[0].x, page.opts[0].y);
          await sleep(800);
          page = await inspectInteractivePage(sess.pageWs);
          sendBtn = page.btns.find((b) => b.y > 70 && /^send$/i.test(b.text));
        }
        if (!sendBtn || sendBtn.disabled) {
          return { ok: false, status: "send_disabled", reason: `Send 按钮未激活：${page.body.slice(0, 180)}`, sharingEnabled };
        }
        await profileProbe.cdpClickAt(sess.pageWs, sendBtn.x, sendBtn.y);

        let sentConfirmed = false;
        for (let i = 0; i < 24; i++) {
          await sleep(600);
          try {
            page = await inspectInteractivePage(sess.pageWs);
            if (/family\/invitationcomplete/i.test(page.url) || /invitation sent/i.test(page.body)) {
              sentConfirmed = true;
              break;
            }
            if (/already invited|already in your family/i.test(page.body)) {
              sentConfirmed = true;
              break;
            }
            if (/can't invite|couldn't send|not in the same country|something went wrong|limit/i.test(page.body)) {
              return { ok: false, status: "invite_rejected", reason: "发送邀请被拒：" + page.body.slice(0, 220), sharingEnabled };
            }
          } catch {}
        }
        if (!sentConfirmed) {
          return { ok: false, status: "invite_unconfirmed", reason: `发送邀请后未确认成功 (${page?.url})`, sharingEnabled };
        }
        log(`母号已向 ${invitedEmails.length} 个子号发出邀请（Invitation sent）。`);
      }
    }

    // 回读最新 family/details 提取准确的 familyGroupId 与 remainingSlots
    let familyId = account.familyGroupId || "";
    let remainingSlots = null;
    try {
      await profileProbe.cdpSend(sess.pageWs, "Page.navigate", { url: FAMILY_DETAILS_EN }, 8000);
      await sleep(2800);
      const snap = await evalPageJson(sess.pageWs, `(() => ({
        href: location.href,
        text: (document.body?.innerText || "").trim(),
        links: Array.from(document.querySelectorAll("a[href]")).map((a) => ({
          href: a.getAttribute("href") || "",
          text: (a.innerText || a.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim(),
        })),
      }))()`);
      if (snap?.href && /myaccount\.google\.com\/family/i.test(snap.href)) {
        const parsed = profileProbe.parseFamilyDetailsPage(snap);
        if (parsed.familyGroupId) familyId = parsed.familyGroupId;
        if (parsed.remainingSlots != null) remainingSlots = parsed.remainingSlots;
        if (parsed.familySharingEnabled === "yes") sharingEnabled = "yes";
      }
    } catch {}

    return {
      ok: true,
      status: cleanInvitees.length > 0 ? "invited" : "ready",
      createdFamily,
      familyGroupId: familyId,
      remainingSlots,
      sharingEnabled,
      invitedEmails,
      skippedAlready,
    };
  } finally {
    try { await sess.close(); } catch {}
  }
}

/**
 * 子号免翻邮件直达确认入组：访问 myaccount.google.com/family/details?hl=en（兜底 families.google.com）自动点 Accept / Join。
 */
async function acceptFamilyInviteForChild({
  browser,
  profileDir,
  account,
  bridgeProxyUrl = "",
  chromePath = "",
  shardxBinaryPath = "",
  edgePath = "",
  bravePath = "",
  onLog = null,
}) {
  const log = (msg) => { if (typeof onLog === "function") onLog(msg); };
  const sess = await profileProbe.launchOffscreenProbeSession({
    browser, profileDir, account, bridgeProxyUrl, chromePath, shardxBinaryPath, edgePath, bravePath,
    startUrl: FAMILY_DETAILS_EN,
  });

  try {
    try { await profileProbe.cdpSend(sess.pageWs, "Emulation.setFocusEmulationEnabled", { enabled: true }, 4000); } catch {}

    let triedFallback = false;
    let clicks = 0;
    for (let step = 0; step < 26; step++) {
      await sleep(750);
      let snap = null;
      try {
        snap = await inspectInteractivePage(sess.pageWs);
      } catch {
        continue;
      }
      const parsed = parseFamilyAcceptPage({ url: snap.url, text: snap.body, buttons: snap.btns });
      if (parsed.state === "need_login") {
        return { ok: false, status: "need_login", reason: "子号未登录 Google（需先补登录）" };
      }
      if (parsed.state === "joined") {
        log(`${account.email} 已确认加入家庭组。`);
        return { ok: true, status: "joined", reason: "子号已确认加入家庭组" };
      }
      if (parsed.state === "blocked") {
        return { ok: false, status: "blocked", reason: "入组受阻：" + parsed.reason };
      }
      if (parsed.state === "action_available" && parsed.targetButton && clicks < 6) {
        clicks += 1;
        log(`${account.email} 点击确认按钮「${parsed.targetButton.text}」…`);
        await profileProbe.cdpClickAt(sess.pageWs, parsed.targetButton.x, parsed.targetButton.y);
        await sleep(1100);
        continue;
      }
      if (parsed.state === "no_invite" && !triedFallback) {
        triedFallback = true;
        await profileProbe.cdpSend(sess.pageWs, "Page.navigate", { url: FAMILIES_JOIN_EN }, 8000);
        await sleep(1500);
        continue;
      }
      if (parsed.state === "no_invite" && triedFallback && step >= 8) {
        return { ok: false, status: "no_invite", reason: "子号页面未检测到待确认邀请（可能邀请尚未送达或已被接受）" };
      }
    }

    return { ok: false, status: "accept_timeout", reason: "子号确认入组超时，可稍后在「成员与待确认」重试" };
  } finally {
    try { await sess.close(); } catch {}
  }
}

module.exports = {
  FAMILY_DETAILS_EN,
  FAMILY_INVITE_EN,
  FAMILIES_JOIN_EN,
  ONE_SETTINGS_EN,
  normalizePaymentCountry,
  isAccountUltra,
  isAccountPro,
  isPaymentCloseProtected,
  parseOneSettingsGi6jdd,
  parseFamilyAcceptPage,
  classifyCarpoolWorkspace,
  probeMotherStatus,
  setupMotherAndInvite,
  acceptFamilyInviteForChild,
};

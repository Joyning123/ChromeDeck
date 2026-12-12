"use strict";

/**
 * ChromeDeck v0.12.0 Wave A 纯逻辑核心模块（零第三方依赖）：
 * 1. 按条件批量回收代理（evaluateProxyReclaim）
 * 2. 批量导入去重与库内查重分析（analyzeBatchCardsDedup）
 * 3. 多格式名单邮箱提取（纯文本 / CSV / JSON / .xlsx ZIP+XML 原生解析）与工作台比对
 */

const zlib = require("node:zlib");
const { canonicalEmailKey } = require("./store.cjs");

const EMAIL_EXTRACT_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function shortQuotaGroupName(rawName) {
  const s = String(rawName || "").trim();
  if (!s) return "模型";
  if (/^gemini\s+models?$/i.test(s)) return "Gemini";
  if (/claude/i.test(s) && /gpt/i.test(s)) return "Claude/GPT";
  return s.replace(/\s+Models?$/i, "");
}

function isAccountProxyBound(account) {
  if (!account || typeof account !== "object") return false;
  return account.networkMode === "proxy" || Boolean(String(account.proxyId || "").trim());
}

/**
 * 评估账号是否命中代理回收条件（支持多条件并集）
 * @param {Array<object>} accounts store.list() 账号数组
 * @param {Record<string, { quotas?: Array<object> }>} usageAccounts store.usageOverview().accounts
 * @param {object} options
 *   - banned: boolean (antigravityState === "restricted")
 *   - sold: boolean (accountGroup === "已出售")
 *   - zeroWeekQuota: boolean (任一有效模型组最新 weekPercent < weekThreshold)
 *   - weekThreshold: number (默认 0.5，即界面四舍五入显示 0%)
 *   - ignoreStaleReset: boolean (默认 true，跳过 weekReset 已过期等待刷新的陈旧记录)
 *   - ineligible: boolean (antigravityState === "ineligible")
 *   - qrOrFace: boolean (含「无法降级」「仅扫码」「人脸」标签)
 *   - customGroups: string[] (额外指定的分组名，支持 "__ungrouped__")
 *   - nowMs: number (可选，测试注入当前时间戳)
 */
function evaluateProxyReclaim(accounts, usageAccounts = {}, options = {}) {
  const list = Array.isArray(accounts) ? accounts : [];
  const usageMap = usageAccounts && typeof usageAccounts === "object" ? usageAccounts : {};
  const opts = {
    banned: Boolean(options.banned),
    sold: Boolean(options.sold),
    zeroWeekQuota: Boolean(options.zeroWeekQuota),
    weekThreshold: Number.isFinite(Number(options.weekThreshold)) && Number(options.weekThreshold) > 0
      ? Number(options.weekThreshold)
      : 0.5,
    ignoreStaleReset: options.ignoreStaleReset !== false,
    ineligible: Boolean(options.ineligible),
    qrOrFace: Boolean(options.qrOrFace),
    customGroups: Array.isArray(options.customGroups)
      ? options.customGroups.map((g) => String(g || "").trim()).filter(Boolean)
      : [],
    nowMs: Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now(),
  };
  const customGroupSet = new Set(opts.customGroups);

  const counts = {
    totalBound: 0,
    banned: 0,
    sold: 0,
    zeroWeekQuota: 0,
    ineligible: 0,
    qrOrFace: 0,
    customGroups: 0,
  };
  const candidates = [];

  for (const acc of list) {
    if (!isAccountProxyBound(acc)) continue;
    counts.totalBound += 1;

    const grp = String(acc.accountGroup || "").trim();
    const tags = Array.isArray(acc.tags) ? acc.tags : [];
    const isBanned = acc.antigravityState === "restricted";
    const isSold = grp === "已出售";
    const isIneligible = acc.antigravityState === "ineligible";
    const isQrOrFace = tags.includes("无法降级") || tags.includes("仅扫码") || tags.includes("人脸");

    // 检查最新周额度快照（绝不误伤未测额度账号；可忽略已过重置时间的陈旧记录）
    const quotas = Array.isArray(usageMap[acc.id]?.quotas) ? usageMap[acc.id].quotas : [];
    const zeroWeekHits = [];
    for (const q of quotas) {
      if (typeof q?.weekPercent !== "number" || Number.isNaN(q.weekPercent)) continue;
      if (opts.ignoreStaleReset && q.weekReset) {
        const resetMs = Date.parse(q.weekReset);
        if (!Number.isNaN(resetMs) && resetMs <= opts.nowMs) continue;
      }
      if (q.weekPercent < opts.weekThreshold) {
        zeroWeekHits.push({
          group: shortQuotaGroupName(q.group),
          weekPercent: q.weekPercent,
          weekReset: q.weekReset || "",
        });
      }
    }
    const isZeroWeek = zeroWeekHits.length > 0;
    const isCustomGroup = customGroupSet.size > 0 && (
      (grp && customGroupSet.has(grp)) || (!grp && customGroupSet.has("__ungrouped__"))
    );

    if (isBanned) counts.banned += 1;
    if (isSold) counts.sold += 1;
    if (isZeroWeek) counts.zeroWeekQuota += 1;
    if (isIneligible) counts.ineligible += 1;
    if (isQrOrFace) counts.qrOrFace += 1;
    if (isCustomGroup) counts.customGroups += 1;

    const reasons = [];
    if (opts.banned && isBanned) reasons.push("已封号");
    if (opts.sold && isSold) reasons.push("已出售");
    if (opts.zeroWeekQuota && isZeroWeek) {
      const desc = zeroWeekHits
        .map((h) => `${h.group} 周 ${Math.round(h.weekPercent)}%`)
        .join(" / ");
      reasons.push(desc || "无周额度");
    }
    if (opts.ineligible && isIneligible) reasons.push("资格不符");
    if (opts.qrOrFace && isQrOrFace) {
      const tagHit = tags.includes("人脸") ? "人脸" : "仅扫码";
      reasons.push(tagHit);
    }
    if (isCustomGroup) {
      reasons.push(grp ? `分组:${grp}` : "未分组");
    }

    if (reasons.length > 0) {
      candidates.push({
        id: acc.id,
        email: acc.email,
        accountGroup: grp,
        antigravityState: acc.antigravityState || "unknown",
        proxyId: acc.proxyId || "",
        proxyLabel: acc.proxyLabel || "",
        reasons,
      });
    }
  }

  return {
    candidates,
    totalMatched: candidates.length,
    counts,
    options: opts,
  };
}

/**
 * 计算代理池节点负载分布统计（用于回收前后效果对比）
 */
function summarizeProxyPoolLoad(accounts, poolItems = []) {
  const items = Array.isArray(poolItems) ? poolItems : [];
  const loadMap = new Map(items.map((p) => [p.id, 0]));
  let boundTotal = 0;
  for (const acc of Array.isArray(accounts) ? accounts : []) {
    if (isAccountProxyBound(acc)) boundTotal += 1;
    if (acc?.networkMode === "proxy" && acc.proxyId && loadMap.has(acc.proxyId)) {
      loadMap.set(acc.proxyId, loadMap.get(acc.proxyId) + 1);
    }
  }
  const vals = [...loadMap.values()];
  const totalProxies = vals.length;
  const sum = vals.reduce((s, v) => s + v, 0);
  return {
    totalProxies,
    boundTotal,
    idle: vals.filter((v) => v === 0).length,
    low: vals.filter((v) => v >= 1 && v <= 2).length,
    mid: vals.filter((v) => v >= 3 && v <= 4).length,
    high: vals.filter((v) => v >= 5).length,
    maxLoad: vals.length ? Math.max(...vals) : 0,
    avgLoad: totalProxies ? Math.round((sum / totalProxies) * 100) / 100 : 0,
  };
}

/**
 * 批量卡密导入去重与库内查重分析（按 canonicalEmailKey 识别 Gmail 点号变体 + 合并文本内部重复行）
 */
function analyzeBatchCardsDedup(rows, existingAccounts = []) {
  const inputRows = Array.isArray(rows) ? rows : [];
  const existingByEmail = new Map();
  const existingByCanon = new Map();
  for (const acc of Array.isArray(existingAccounts) ? existingAccounts : []) {
    if (!acc?.email) continue;
    existingByEmail.set(String(acc.email).trim().toLowerCase(), acc);
    existingByCanon.set(canonicalEmailKey(acc.email), acc);
  }

  // 1) 输入文本内部自去重（合并非空字段，保留首次出现顺序）
  const seenMap = new Map();
  const uniqueRows = [];
  let internalDupCount = 0;

  for (const row of inputRows) {
    if (!row?.email) continue;
    const key = canonicalEmailKey(row.email);
    const prev = seenMap.get(key);
    if (prev) {
      internalDupCount += 1;
      if (row.password) prev.password = row.password;
      if (row.totpSecret) {
        prev.totpSecret = row.totpSecret;
        prev.totpDigits = row.totpDigits || prev.totpDigits || 6;
        prev.totpPeriod = row.totpPeriod || prev.totpPeriod || 30;
        prev.totpAlgorithm = row.totpAlgorithm || prev.totpAlgorithm || "SHA1";
      }
      if (row.recoveryEmail) prev.recoveryEmail = row.recoveryEmail;
      if (row.refreshToken) prev.refreshToken = row.refreshToken;
    } else {
      const copy = { ...row };
      seenMap.set(key, copy);
      uniqueRows.push(copy);
    }
  }

  // 2) 与工作台已有账号比对查重
  const duplicates = [];
  const freshRows = [];
  const annotatedRows = [];

  for (const row of uniqueRows) {
    const lower = String(row.email).trim().toLowerCase();
    const existing = existingByEmail.get(lower) || existingByCanon.get(canonicalEmailKey(lower)) || null;
    if (existing) {
      duplicates.push({
        email: row.email,
        existingId: existing.id,
        existingEmail: existing.email,
        existingGroup: String(existing.accountGroup || "").trim(),
        existingState: existing.antigravityState || "unknown",
        authorization: existing.authorization || "unknown",
      });
      annotatedRows.push({ ...row, isDuplicate: true, existing });
    } else {
      freshRows.push(row);
      annotatedRows.push({ ...row, isDuplicate: false, existing: null });
    }
  }

  return {
    totalRaw: inputRows.length,
    totalUnique: uniqueRows.length,
    internalDupCount,
    freshCount: freshRows.length,
    duplicateCount: duplicates.length,
    uniqueRows,
    annotatedRows,
    duplicates,
  };
}

/**
 * 从任意文本中提取邮箱并按 canonicalEmailKey 去重（保留首次出现顺序）
 */
function extractEmailsFromText(rawText) {
  const text = String(rawText || "");
  const matches = text.match(EMAIL_EXTRACT_RE) || [];
  const seen = new Set();
  const emails = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?)'"\]]+$/, "").trim().toLowerCase();
    const at = cleaned.indexOf("@");
    if (at <= 0 || at >= cleaned.length - 1) continue;
    const domain = cleaned.slice(at + 1);
    if (!domain.includes(".") || domain.startsWith(".") || domain.endsWith(".")) continue;
    const key = canonicalEmailKey(cleaned);
    if (seen.has(key)) continue;
    seen.add(key);
    emails.push(cleaned);
  }
  return emails;
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

/**
 * 零依赖读取 ZIP 归档中的指定文本条目（支持 Store=0 与 Deflate=8，专用于解析 .xlsx 内 XML）
 */
function readZipXmlEntries(buffer, nameFilter) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error("文件不是有效的 ZIP / XLSX 归档。");
  }
  // 从尾部向前寻找 EOCD 签名 0x06054b50（注释最长 65535 字节）
  const searchStart = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= searchStart; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("未找到 XLSX/ZIP 目录尾标识，文件可能已损坏。");
  }

  const cdCount = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > buffer.length) {
    throw new Error("XLSX/ZIP 中央目录边界越界。");
  }

  const out = [];
  let ptr = cdOffset;
  for (let idx = 0; idx < cdCount && ptr + 46 <= buffer.length; idx += 1) {
    if (buffer.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(ptr + 10);
    const compSize = buffer.readUInt32LE(ptr + 20);
    const nameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = buffer.readUInt32LE(ptr + 42);
    const entryName = buffer.toString("utf8", ptr + 46, ptr + 46 + nameLen);
    ptr += 46 + nameLen + extraLen + commentLen;

    if (nameFilter && !nameFilter(entryName)) continue;
    if (localHeaderOffset + 30 > buffer.length) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const lNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buffer.length) continue;

    const slice = buffer.subarray(dataStart, dataEnd);
    let contentBuf;
    if (method === 0) {
      contentBuf = slice;
    } else if (method === 8) {
      try {
        contentBuf = zlib.inflateRawSync(slice);
      } catch {
        continue;
      }
    } else {
      continue;
    }
    out.push({ name: entryName, text: contentBuf.toString("utf8") });
  }
  return out;
}

/**
 * 零依赖从 .xlsx 二进制中提取所有工作表/共享字符串里的邮箱
 */
function extractEmailsFromXlsxBuffer(buffer) {
  const entries = readZipXmlEntries(buffer, (name) => {
    const lower = name.toLowerCase();
    return (
      lower === "xl/sharedstrings.xml" ||
      /^xl\/worksheets\/sheet\d+\.xml$/.test(lower) ||
      /^xl\/tables\/table\d+\.xml$/.test(lower)
    );
  });
  if (entries.length === 0) {
    throw new Error("未在 XLSX 文件中检测到工作表内容。");
  }
  const combinedChunks = [];
  for (const entry of entries) {
    // 剥离 XML 标签为空格（防止相邻单元格邮箱拼接），并解码实体
    const plain = decodeXmlEntities(entry.text.replace(/<[^>]+>/g, " "));
    combinedChunks.push(plain);
  }
  return extractEmailsFromText(combinedChunks.join("\n"));
}

function decodeTextBufferSmart(buffer) {
  if (!Buffer.isBuffer(buffer)) return String(buffer || "");
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString("utf16le");
  }
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString("utf8");
  }
  const utf8 = buffer.toString("utf8");
  if (!utf8.includes("\uFFFD")) return utf8;
  try {
    return new TextDecoder("gb18030", { fatal: false }).decode(buffer);
  } catch {
    return utf8;
  }
}

/**
 * 统一入口：根据文件后缀或魔数从 .xlsx / .csv / .txt / .json 提取邮箱列表
 */
function extractEmailsFromBuffer(buffer, fileName = "") {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || "");
  const lower = String(fileName || "").toLowerCase();
  const isZipMagic = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  if (lower.endsWith(".xlsx") || isZipMagic) {
    return extractEmailsFromXlsxBuffer(buf);
  }
  const text = decodeTextBufferSmart(buf);
  return extractEmailsFromText(text);
}

/**
 * 将提取出的邮箱列表与工作台已有账号进行规范化比对
 */
function matchEmailListAgainstAccounts(emails, existingAccounts = []) {
  const inputEmails = Array.isArray(emails) ? emails : extractEmailsFromText(emails);
  const byCanon = new Map();
  for (const acc of Array.isArray(existingAccounts) ? existingAccounts : []) {
    if (!acc?.email) continue;
    const key = canonicalEmailKey(acc.email);
    if (!byCanon.has(key)) byCanon.set(key, []);
    byCanon.get(key).push(acc);
  }

  const seenKeys = new Set();
  const matchedIdSet = new Set();
  const matchedAccounts = [];
  const unmatchedEmails = [];

  for (const rawEmail of inputEmails) {
    const email = String(rawEmail || "").trim().toLowerCase();
    if (!email) continue;
    const key = canonicalEmailKey(email);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const hits = byCanon.get(key);
    if (hits && hits.length > 0) {
      for (const acc of hits) {
        if (matchedIdSet.has(acc.id)) continue;
        matchedIdSet.add(acc.id);
        matchedAccounts.push({
          id: acc.id,
          email: acc.email,
          accountGroup: String(acc.accountGroup || "").trim(),
          antigravityState: acc.antigravityState || "unknown",
          proxyLabel: acc.proxyLabel || "",
          subscription: acc.subscription || "",
        });
      }
    } else {
      unmatchedEmails.push(email);
    }
  }

  return {
    totalExtracted: seenKeys.size,
    matchedCount: matchedAccounts.length,
    unmatchedCount: unmatchedEmails.length,
    matchedIds: matchedAccounts.map((a) => a.id),
    matchedAccounts,
    unmatchedEmails,
  };
}

module.exports = {
  evaluateProxyReclaim,
  summarizeProxyPoolLoad,
  analyzeBatchCardsDedup,
  extractEmailsFromText,
  extractEmailsFromXlsxBuffer,
  extractEmailsFromBuffer,
  matchEmailListAgainstAccounts,
};

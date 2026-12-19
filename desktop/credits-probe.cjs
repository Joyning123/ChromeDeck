"use strict";

/**
 * ChromeDeck v0.13.0 — Google Flow（flow.google.com）与 Google Colab 算力积分探测引擎（desktop/credits-probe.cjs）
 *
 * 2026-12 实机抓包验证过的现网接口（非过期博客旧接口）：
 * 1. Google Flow（已迁至 https://flow.google.com/ Angular 前端）：
 *    - 主通道：CDP Network 拦截 `flow.google.com/_/AiSandboxAngularFrontend/data/batchexecute?rpcids=nzlxg`
 *      实测负载：`[remainingCredits, tierCode, ..., totalCredits, [resetEpochSec, nanos]]`
 *    - 兜底通道：深层 Shadow DOM 文案扫描（兼容 Google 未来更换 rpcid）
 * 2. Google Colab：
 *    - 实测 HTTP 200 直通：`GET https://colab.research.google.com/tun/m/ccu-info?authuser=0`（同源 Cookie，不带 X-Colab-Tunnel）
 *      实测负载：`)]}'\n[currentBalance, consumptionRateHourly, assignmentsCount, eligibleGpus, ineligibleGpus, freeCcuQuotaInfo, eligibleTpus, ineligibleTpus]`
 */

const profileProbe = require("./profile-probe.cjs");

const FLOW_HOME_URL = "https://flow.google.com/?hl=en";
const COLAB_NOTEBOOK_URL = "https://colab.research.google.com/notebook";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 纯函数：解析 flow.google.com batchexecute rpcids=nzlxg 响应体。
 * 样本：)]}'\n145\n[["wrb.fr","nzlxg","[50,2,3,3,null,50,[1797515540,251895000]]",null,null,null,"generic"]]
 */
function parseFlowNzlxgResponse(rawText) {
  const raw = String(rawText || "");
  if (!raw.includes("nzlxg")) return { ok: false, remaining: null, total: null, resetAt: "", tier: "" };
  const cleaned = raw.replace(/^\)\]\}'\s*/, "");
  let payloadStr = "";
  for (const line of cleaned.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("[")) continue;
    try {
      const outer = JSON.parse(trimmed);
      if (Array.isArray(outer)) {
        for (const item of outer) {
          if (Array.isArray(item) && item[0] === "wrb.fr" && item[1] === "nzlxg" && typeof item[2] === "string") {
            payloadStr = item[2];
            break;
          }
        }
      }
    } catch { /* ignore */ }
    if (payloadStr) break;
  }
  if (!payloadStr) return { ok: false, remaining: null, total: null, resetAt: "", tier: "" };
  try {
    const arr = JSON.parse(payloadStr);
    if (!Array.isArray(arr)) return { ok: false, remaining: null, total: null, resetAt: "", tier: "" };
    const remaining = Number.isFinite(Number(arr[0])) ? Math.max(0, Math.floor(Number(arr[0]))) : null;
    const total = arr[5] != null && Number.isFinite(Number(arr[5])) ? Math.max(0, Math.floor(Number(arr[5]))) : null;
    let resetAt = "";
    if (Array.isArray(arr[6]) && Number.isFinite(Number(arr[6][0])) && Number(arr[6][0]) > 1700000000) {
      resetAt = new Date(Number(arr[6][0]) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
    }
    const maxCap = Math.max(remaining ?? 0, total ?? 0);
    let tier = "Free";
    if (maxCap >= 10000) tier = "AI Ultra";
    else if (maxCap >= 500) tier = "AI Pro";
    else if (Number(arr[1]) >= 4) tier = "AI Pro";
    return { ok: remaining !== null, remaining, total, resetAt, tier, tierCode: arr[1] ?? null };
  } catch {
    return { ok: false, remaining: null, total: null, resetAt: "", tier: "" };
  }
}

/**
 * 纯函数：当 Google 更换 rpcid 时的深层 DOM 文案兜底解析。
 */
function parseFlowDomFallback(deepText) {
  const raw = String(deepText || "").replace(/\s+/g, " ");
  const m = raw.match(/(\d[\d,]*)\s*(?:AI\s+)?(?:credits?|积分|點數)\b/i)
    || raw.match(/(?:credits?|积分|點數)\s*[:：]?\s*(\d[\d,]*)/i);
  if (!m) return { ok: false, remaining: null, total: null, resetAt: "", tier: "" };
  const val = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(val)) return { ok: false, remaining: null, total: null, resetAt: "", tier: "" };
  const tier = val >= 10000 ? "AI Ultra" : (val >= 500 ? "AI Pro" : "Free");
  return { ok: true, remaining: Math.floor(val), total: null, resetAt: "", tier };
}

/**
 * 纯函数：解析 Google Colab `/tun/m/ccu-info?authuser=0` 返回。
 * 实测样本：)]}'\n[0,0,0,["T4"],["H100","G4","A100","L4"],null,["V5E1"],["V6E1"]]
 */
function parseColabCcuResponse(rawText) {
  const raw = String(rawText || "").replace(/^\)\]\}'\s*/, "").trim();
  if (!raw) return { ok: false, ccu: null, tier: "", eligibleGpus: [], activeRuntimes: 0 };
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const ccu = Number.isFinite(Number(parsed[0])) ? Math.round(Math.max(0, Number(parsed[0])) * 100) / 100 : null;
      const consumptionRateHourly = Number.isFinite(Number(parsed[1])) ? Number(parsed[1]) : 0;
      const activeRuntimes = Number.isFinite(Number(parsed[2])) ? Math.max(0, Math.floor(Number(parsed[2]))) : 0;
      const eligibleGpus = Array.isArray(parsed[3]) ? parsed[3].map((g) => String(g).toUpperCase()) : [];
      const ineligibleGpus = Array.isArray(parsed[4]) ? parsed[4].map((g) => String(g).toUpperCase()) : [];
      const tier = deriveColabTier(ccu, eligibleGpus);
      return { ok: ccu !== null, ccu, consumptionRateHourly, activeRuntimes, eligibleGpus, ineligibleGpus, tier };
    }
    if (parsed && typeof parsed === "object" && parsed.currentBalance != null) {
      const ccu = Math.round(Math.max(0, Number(parsed.currentBalance)) * 100) / 100;
      const eligibleGpus = Array.isArray(parsed.eligibleGpus) ? parsed.eligibleGpus.map((g) => String(g).toUpperCase()) : [];
      return {
        ok: Number.isFinite(ccu),
        ccu: Number.isFinite(ccu) ? ccu : null,
        consumptionRateHourly: Number(parsed.consumptionRateHourly) || 0,
        activeRuntimes: Number(parsed.assignmentsCount) || 0,
        eligibleGpus,
        ineligibleGpus: Array.isArray(parsed.ineligibleGpus) ? parsed.ineligibleGpus.map((g) => String(g).toUpperCase()) : [],
        tier: deriveColabTier(ccu, eligibleGpus),
      };
    }
  } catch { /* ignore */ }
  return { ok: false, ccu: null, tier: "", eligibleGpus: [], activeRuntimes: 0 };
}

function deriveColabTier(ccu, eligibleGpus = []) {
  const gpus = new Set((eligibleGpus || []).map((g) => String(g).toUpperCase()));
  const bal = Number(ccu) || 0;
  if (bal >= 400 || (gpus.has("H100") && bal >= 100)) return "Pro+ / Ultra";
  if (bal > 0 || gpus.has("A100") || gpus.has("L4")) return "Pro / Paid";
  return "Free";
}

/**
 * 单次屏外会话同时探测 Google Flow 剩余积分与 Colab CCU 计算单元（约 5–7s/号）。
 */
async function probeFlowAndColab({
  browser,
  profileDir,
  account,
  bridgeProxyUrl = "",
  chromePath = "",
  shardxBinaryPath = "",
  edgePath = "",
  bravePath = "",
  probeFlow = true,
  probeColab = true,
}) {
  const sess = await profileProbe.launchOffscreenProbeSession({
    browser, profileDir, account, bridgeProxyUrl, chromePath, shardxBinaryPath, edgePath, bravePath,
    startUrl: "about:blank",
  });

  let ws = null;
  try {
    ws = new WebSocket(sess.pageWs);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("CDP 连接超时")), 8000);
      ws.onopen = () => { clearTimeout(t); resolve(); };
      ws.onerror = () => { clearTimeout(t); reject(new Error("CDP 连接失败")); };
    });

    let seq = 1;
    const pending = new Map();
    const rpcReqs = new Map();
    const flowBodies = [];

    const send = (method, params = {}, timeoutMs = 12000) => new Promise((resolve, reject) => {
      const id = seq++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP 超时 (${method})`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      ws.send(JSON.stringify({ id, method, params }));
    });

    const evalJs = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      return r?.result?.value;
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || ""));
        if (msg.id && pending.has(msg.id)) {
          const { resolve, reject } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
          return;
        }
        if (msg.method === "Network.responseReceived") {
          const url = msg.params?.response?.url || "";
          if (/flow\.google\.com\/.*batchexecute.*rpcids=nzlxg/i.test(url)) {
            rpcReqs.set(msg.params.requestId, url);
          }
        } else if (msg.method === "Network.loadingFinished" && rpcReqs.has(msg.params?.requestId)) {
          const rid = msg.params.requestId;
          rpcReqs.delete(rid);
          flowBodies.push(
            send("Network.getResponseBody", { requestId: rid }, 6000)
              .then((b) => String(b?.body || ""))
              .catch(() => ""),
          );
        }
      } catch { /* ignore */ }
    };

    await send("Network.enable");
    try { await send("Emulation.setFocusEmulationEnabled", { enabled: true }); } catch {}

    let signedIn = true;
    let flow = { ok: false, remaining: null, total: null, resetAt: "", tier: "", reason: "skipped" };
    let colab = { ok: false, ccu: null, tier: "", eligibleGpus: [], activeRuntimes: 0, reason: "skipped" };

    if (probeFlow) {
      await send("Page.navigate", { url: FLOW_HOME_URL });
      for (let i = 0; i < 16; i++) {
        await sleep(500);
        if (flowBodies.length > 0) {
          await sleep(450);
          break;
        }
        try {
          const href = await evalJs("location.href");
          if (/accounts\.google\.com/i.test(String(href || ""))) {
            signedIn = false;
            flow = { ok: false, remaining: null, total: null, resetAt: "", tier: "", reason: "need_login" };
            break;
          }
        } catch {}
      }

      if (signedIn) {
        const bodies = await Promise.all(flowBodies.splice(0));
        for (const body of bodies) {
          const parsed = parseFlowNzlxgResponse(body);
          if (parsed.ok) {
            flow = { ...parsed, source: "rpc:nzlxg", reason: "" };
            break;
          }
        }
        if (!flow.ok) {
          // 兜底扫深层 Shadow DOM 文案
          try {
            const deep = await evalJs(`(() => {
              function walk(root) {
                let out = "";
                if (!root) return "";
                const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
                let n;
                while ((n = tw.nextNode())) {
                  if (n.nodeType === 3) { const t = n.nodeValue.trim(); if (t) out += t + " "; }
                  else if (n.shadowRoot) out += walk(n.shadowRoot);
                }
                return out;
              }
              return walk(document.body).slice(0, 4000);
            })()`);
            const fb = parseFlowDomFallback(deep);
            if (fb.ok) flow = { ...fb, source: "dom_fallback", reason: "" };
            else flow = { ok: false, remaining: null, total: null, resetAt: "", tier: "", reason: "未捕获到 Flow 积分（可能地区受限或首次未初始化）" };
          } catch {
            flow = { ok: false, remaining: null, total: null, resetAt: "", tier: "", reason: "Flow 页面解析失败" };
          }
        }
      }
    }

    if (probeColab && signedIn) {
      await send("Page.navigate", { url: COLAB_NOTEBOOK_URL });
      let landed = false;
      for (let i = 0; i < 14; i++) {
        await sleep(450);
        try {
          const href = String(await evalJs("location.href") || "");
          if (/accounts\.google\.com/i.test(href)) {
            signedIn = false;
            colab = { ok: false, ccu: null, tier: "", eligibleGpus: [], activeRuntimes: 0, reason: "need_login" };
            break;
          }
          if (/colab\.research\.google\.com/i.test(href)) {
            landed = true;
            break;
          }
        } catch {}
      }
      if (landed && signedIn) {
        try {
          const resp = await evalJs(`(async () => {
            const r = await fetch("/tun/m/ccu-info?authuser=0", { credentials: "include" });
            return { status: r.status, text: await r.text() };
          })()`);
          if (resp?.status === 200) {
            const parsed = parseColabCcuResponse(resp.text);
            if (parsed.ok) colab = { ...parsed, source: "api:ccu-info", reason: "" };
            else colab = { ok: false, ccu: null, tier: "", eligibleGpus: [], activeRuntimes: 0, reason: "ccu-info 返回结构异常" };
          } else {
            colab = { ok: false, ccu: null, tier: "", eligibleGpus: [], activeRuntimes: 0, reason: `HTTP ${resp?.status || "err"}` };
          }
        } catch (err) {
          colab = { ok: false, ccu: null, tier: "", eligibleGpus: [], activeRuntimes: 0, reason: String(err?.message || err) };
        }
      }
    }

    return { ok: signedIn && (flow.ok || colab.ok), signedIn, flow, colab };
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { await sess.close(); } catch {}
  }
}

module.exports = {
  FLOW_HOME_URL,
  COLAB_NOTEBOOK_URL,
  parseFlowNzlxgResponse,
  parseFlowDomFallback,
  parseColabCcuResponse,
  deriveColabTier,
  probeFlowAndColab,
};

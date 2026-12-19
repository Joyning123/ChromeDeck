(() => {
  const clock = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });
  const numbers = new Intl.NumberFormat("zh-CN");
  const SVG_NS = "http://www.w3.org/2000/svg";

  function localMinute(date = new Date()) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function dayRange() {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return { date: localMinute(start).slice(0, 10), start: start.toISOString(), end: end.toISOString() };
  }

  function ensureSharedRingDefs() {
    if (typeof document === "undefined" || document.getElementById("cd-quota-svg-defs")) return;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.id = "cd-quota-svg-defs";
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;";
    svg.innerHTML = `
      <defs>
        <linearGradient id="cd-gem-ring-out" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#3b82f6" />
          <stop offset="48%" stop-color="#7c5cff" />
          <stop offset="100%" stop-color="#d946a8" />
        </linearGradient>
        <linearGradient id="cd-gem-ring-in" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#2563eb" />
          <stop offset="100%" stop-color="#6366f1" />
        </linearGradient>
        <linearGradient id="cd-cld-ring-out" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#f97316" />
          <stop offset="100%" stop-color="#d97706" />
        </linearGradient>
        <linearGradient id="cd-cld-ring-in" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ea580c" />
          <stop offset="100%" stop-color="#f59e0b" />
        </linearGradient>
      </defs>
    `;
    document.body.append(svg);
  }

  function init({ byId, node, pill, button, invoke, loadWorkspace, onQuickRefreshQuota, isQuotaRefreshing, hasRtToken, getQuotaStyle }) {
    ensureSharedRingDefs();
    const dialog = byId("usage-dialog");
    const form = byId("usage-form");
    const feedback = byId("usage-feedback");
    const save = byId("usage-save");
    const history = byId("usage-history");
    let item = null;
    let generation = 0;

    function shortGroupName(rawName) {
      const s = String(rawName || "").trim();
      if (!s) return "模型组";
      if (/^gemini\s+models?$/i.test(s)) return "Gemini";
      if (/claude/i.test(s) && /gpt/i.test(s)) return "Claude";
      return s.replace(/\s+Models?$/i, "");
    }

    function modelKind(rawName) {
      const s = String(rawName || "").toLowerCase();
      if (s.includes("gemini")) return "gemini";
      if (s.includes("claude")) return "claude";
      return "other";
    }

    function modelLabelNode(rawName, extraCls = "") {
      const kind = modelKind(rawName);
      const cls = [extraCls, kind === "gemini" ? "qt-model-gemini" : (kind === "claude" ? "qt-model-claude" : "")]
        .filter(Boolean)
        .join(" ");
      const el = node("span", shortGroupName(rawName), cls);
      el.title = rawName || "";
      return el;
    }

    function toneForPercent(amount, stale) {
      if (amount == null) return "is-empty";
      if (stale) return "is-stale";
      if (amount <= 0) return "is-zero";
      if (amount < 20) return "is-low";
      if (amount < 50) return "is-mid";
      return "is-high";
    }

    function formatShortReset(reset) {
      if (!reset) return "";
      const ms = Date.parse(reset) - Date.now();
      if (Number.isNaN(ms)) return "";
      if (ms <= 0) return "待刷";
      const mins = Math.round(ms / 60000);
      if (mins < 60) return `${mins}m`;
      const hrs = Math.floor(mins / 60);
      const remM = mins % 60;
      if (hrs < 24) return remM > 0 ? `${hrs}h${remM}m` : `${hrs}h`;
      const days = Math.floor(hrs / 24);
      const remH = hrs % 24;
      return remH > 0 ? `${days}d${remH}h` : `${days}d`;
    }

    function buildQuotaTooltip(quota, opts = {}) {
      const historical = Boolean(opts?.historical);
      const hasFive = quota.fivePercent != null;
      const hasWeek = quota.weekPercent != null;
      const fiveStale = Boolean(quota.fiveReset && new Date(quota.fiveReset) <= new Date());
      const weekStale = Boolean(quota.weekReset && new Date(quota.weekReset) <= new Date());
      const syncText = clock.format(new Date(quota.observedAt));
      const tipParts = [`${quota.group}`];
      if (hasFive) {
        const fHint = quota.fiveReset ? ` (${fiveStale ? "已过重置待刷" : "重置 " + formatShortReset(quota.fiveReset)})` : "";
        tipParts.push(`5h: ${Math.round(Number(quota.fivePercent))}%${fHint}`);
      }
      if (hasWeek) {
        const wHint = quota.weekReset ? ` (${weekStale ? "已过重置待刷" : "重置 " + formatShortReset(quota.weekReset)})` : "";
        tipParts.push(`周: ${Math.round(Number(quota.weekPercent))}%${wHint}`);
      }
      tipParts.push(historical ? `旧记录 · 原同步于 ${syncText}` : `同步于 ${syncText} · ${sourceLabel(quota)}`);
      return tipParts.join(" · ");
    }

    function buildCycleMiniTrack(tag, amount, reset, kind, singleSpan = false) {
      const stale = Boolean(reset && new Date(reset) <= new Date());
      const tone = toneForPercent(amount, stale);
      const wrap = node("div", "", `qt-pair-item is-${kind} ${tone}` + (singleSpan ? " is-span" : ""));
      wrap.append(node("span", tag, "qt-cycle-tag"));
      const track = node("span", "", "qt-track");
      const fill = node("span", "", "qt-fill");
      const pct = amount == null ? 0 : Math.max(0, Math.min(100, Number(amount) || 0));
      fill.style.width = pct + "%";
      track.append(fill);
      wrap.append(track);
      const pctText = amount == null ? "—" : `${Math.round(pct)}%`;
      wrap.append(node("span", pctText, "qt-pct"));
      if (singleSpan && reset && (stale || pct < 100)) {
        const rst = formatShortReset(reset);
        if (rst) wrap.append(node("span", rst, "qt-reset-mini" + (stale ? " is-stale" : "")));
      }
      return wrap;
    }

    // 方案 A（默认）：2×2 四条并排微进度条（4 根完全独立的进度条，依然保持紧凑 2 行高）
    function renderGrid2x2Row(quota, opts = {}) {
      const kind = modelKind(quota.group);
      const hasFive = quota.fivePercent != null;
      const hasWeek = quota.weekPercent != null;
      const row = node("div", "", `qt-2x2-row is-${kind}` + (opts.historical ? " is-historical" : ""));
      row.title = buildQuotaTooltip(quota, opts);
      row.append(modelLabelNode(quota.group, "qt-lbl"));
      if (hasFive && hasWeek) {
        row.append(
          buildCycleMiniTrack("5h", quota.fivePercent, quota.fiveReset, kind, false),
          buildCycleMiniTrack("周", quota.weekPercent, quota.weekReset, kind, false),
        );
      } else if (hasFive) {
        row.append(buildCycleMiniTrack("5h", quota.fivePercent, quota.fiveReset, kind, true));
      } else if (hasWeek) {
        row.append(buildCycleMiniTrack("周", quota.weekPercent, quota.weekReset, kind, true));
      } else {
        row.append(buildCycleMiniTrack("5h", null, null, kind, true));
      }
      return row;
    }

    // 方案 B：4 行独立长条 + 右侧常显重置倒计时
    function renderBars4Group(quota, opts = {}) {
      const kind = modelKind(quota.group);
      const hasFive = quota.fivePercent != null;
      const hasWeek = quota.weekPercent != null;
      const groupWrap = node("div", "", `qt-bars4-group is-${kind}` + (opts.historical ? " is-historical" : ""));
      groupWrap.title = buildQuotaTooltip(quota, opts);

      const cycles = [];
      if (hasFive) cycles.push({ tag: "5h", amount: quota.fivePercent, reset: quota.fiveReset });
      if (hasWeek) cycles.push({ tag: "周", amount: quota.weekPercent, reset: quota.weekReset });
      if (cycles.length === 0) cycles.push({ tag: "5h", amount: null, reset: null });

      cycles.forEach((cy, idx) => {
        const stale = Boolean(cy.reset && new Date(cy.reset) <= new Date());
        const tone = toneForPercent(cy.amount, stale);
        const line = node("div", "", `qt-b4-line is-${kind} ${tone}`);
        if (idx === 0) {
          line.append(modelLabelNode(quota.group, "qt-lbl"));
        } else {
          line.append(node("span", "", "qt-lbl"));
        }
        line.append(node("span", cy.tag, "qt-cycle-tag"));
        const track = node("span", "", "qt-track");
        const fill = node("span", "", "qt-fill");
        const pct = cy.amount == null ? 0 : Math.max(0, Math.min(100, Number(cy.amount) || 0));
        fill.style.width = pct + "%";
        track.append(fill);
        line.append(track);
        line.append(node("span", cy.amount == null ? "—" : `${Math.round(pct)}%`, "qt-pct"));
        const rst = cy.reset && (stale || pct < 100) ? formatShortReset(cy.reset) : "";
        line.append(node("span", rst || "—", "qt-b4-reset" + (stale ? " is-stale" : "")));
        groupWrap.append(line);
      });
      return groupWrap;
    }

    // 方案 C：双同心进度环（外环 = 周，内环 = 5h）
    function ringStrokeFor(kind, tone, isOuter) {
      if (tone === "is-zero" || tone === "is-low") return "var(--err-bar)";
      if (tone === "is-mid" || tone === "is-stale") return "var(--warn-bar)";
      if (kind === "gemini") return isOuter ? "url(#cd-gem-ring-out)" : "url(#cd-gem-ring-in)";
      if (kind === "claude") return isOuter ? "url(#cd-cld-ring-out)" : "url(#cd-cld-ring-in)";
      return "var(--ok-bar)";
    }

    function buildDualRingSvg(kind, weekPct, weekTone, fivePct, fiveTone) {
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 36 36");
      svg.setAttribute("width", "34");
      svg.setAttribute("height", "34");
      svg.setAttribute("class", "qt-ring-svg");
      svg.setAttribute("aria-hidden", "true");

      const addCircle = (r, sw, stroke, dashArray = "", dashOffset = "", opacity = "") => {
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", "18");
        c.setAttribute("cy", "18");
        c.setAttribute("r", String(r));
        c.setAttribute("fill", "none");
        c.setAttribute("stroke", stroke);
        c.setAttribute("stroke-width", String(sw));
        if (dashArray) {
          c.setAttribute("stroke-linecap", "round");
          c.setAttribute("stroke-dasharray", dashArray);
          c.setAttribute("stroke-dashoffset", dashOffset);
        }
        if (opacity) c.setAttribute("opacity", opacity);
        svg.append(c);
      };

      const rOut = 14;
      const rIn = 9.2;
      const cOut = 2 * Math.PI * rOut;
      const cIn = 2 * Math.PI * rIn;

      // Outer ring = Weekly
      addCircle(rOut, 3.2, weekTone === "is-zero" ? "var(--err-bg)" : "var(--track-bg)");
      if (weekPct != null && weekPct > 0) {
        const clamped = Math.max(0, Math.min(100, Number(weekPct) || 0));
        addCircle(
          rOut,
          3.2,
          ringStrokeFor(kind, weekTone, true),
          cOut.toFixed(1),
          (cOut * (1 - clamped / 100)).toFixed(1),
          weekTone === "is-stale" ? "0.55" : "",
        );
      }

      // Inner ring = 5h
      addCircle(rIn, 3.0, fiveTone === "is-zero" ? "var(--err-bg)" : "var(--track-bg)");
      if (fivePct != null && fivePct > 0) {
        const clamped = Math.max(0, Math.min(100, Number(fivePct) || 0));
        addCircle(
          rIn,
          3.0,
          ringStrokeFor(kind, fiveTone, false),
          cIn.toFixed(1),
          (cIn * (1 - clamped / 100)).toFixed(1),
          fiveTone === "is-stale" ? "0.55" : "",
        );
      }
      return svg;
    }

    function renderRingsCell(quotas, opts = {}) {
      const grid = node("div", "", "qt-rings-grid");
      quotas.slice(0, 2).forEach((q) => {
        const kind = modelKind(q.group);
        const fiveStale = Boolean(q.fiveReset && new Date(q.fiveReset) <= new Date());
        const weekStale = Boolean(q.weekReset && new Date(q.weekReset) <= new Date());
        const fiveTone = toneForPercent(q.fivePercent, fiveStale);
        const weekTone = toneForPercent(q.weekPercent, weekStale);

        const unit = node("div", "", `qt-ring-unit is-${kind}` + (opts.historical ? " is-historical" : ""));
        unit.title = buildQuotaTooltip(q, opts);
        unit.append(buildDualRingSvg(kind, q.weekPercent, weekTone, q.fivePercent, fiveTone));

        const info = node("div", "", "qt-ring-info");
        info.append(modelLabelNode(q.group, "qt-ring-name"));
        const nums = node("div", "", "qt-ring-nums");
        if (q.fivePercent != null) {
          const s5 = node("span", "", `qt-ring-kv ${fiveTone}`);
          s5.append(node("span", "5h", "qt-ring-k"), node("span", `${Math.round(Number(q.fivePercent))}%`, "qt-ring-v"));
          nums.append(s5);
        }
        if (q.weekPercent != null) {
          const sw = node("span", "", `qt-ring-kv ${weekTone}`);
          sw.append(node("span", "周", "qt-ring-k"), node("span", `${Math.round(Number(q.weekPercent))}%`, "qt-ring-v"));
          nums.append(sw);
        }
        info.append(nums);
        unit.append(info);
        grid.append(unit);
      });
      return grid;
    }

    // 方案 D：5 段式电量块矩阵（2×2，每格 20%，Gemini 呈现官方蓝→紫→粉渐变阶梯）
    function buildBlockMeter(tag, amount, reset, kind, singleSpan = false) {
      const stale = Boolean(reset && new Date(reset) <= new Date());
      const tone = toneForPercent(amount, stale);
      const wrap = node("div", "", `qt-pair-item qt-block-item is-${kind} ${tone}` + (singleSpan ? " is-span" : ""));
      wrap.append(node("span", tag, "qt-cycle-tag"));

      const pct = amount == null ? 0 : Math.max(0, Math.min(100, Number(amount) || 0));
      const roundedPct = Math.round(pct);
      const filled = amount == null || roundedPct <= 0 ? 0 : Math.max(1, Math.min(5, Math.round(pct / 20)));
      const segs = node("span", "", "qt-segs");
      for (let i = 0; i < 5; i += 1) {
        const on = i < filled;
        const seg = node("span", "", "qt-seg" + (on ? ` is-on seg-${i + 1}` : ""));
        segs.append(seg);
      }
      wrap.append(segs);
      wrap.append(node("span", amount == null ? "—" : `${Math.round(pct)}%`, "qt-pct"));
      if (singleSpan && reset && (stale || pct < 100)) {
        const rst = formatShortReset(reset);
        if (rst) wrap.append(node("span", rst, "qt-reset-mini" + (stale ? " is-stale" : "")));
      }
      return wrap;
    }

    function renderBlocksRow(quota, opts = {}) {
      const kind = modelKind(quota.group);
      const hasFive = quota.fivePercent != null;
      const hasWeek = quota.weekPercent != null;
      const row = node("div", "", `qt-2x2-row is-blocks is-${kind}` + (opts.historical ? " is-historical" : ""));
      row.title = buildQuotaTooltip(quota, opts);
      row.append(modelLabelNode(quota.group, "qt-lbl"));
      if (hasFive && hasWeek) {
        row.append(
          buildBlockMeter("5h", quota.fivePercent, quota.fiveReset, kind, false),
          buildBlockMeter("周", quota.weekPercent, quota.weekReset, kind, false),
        );
      } else if (hasFive) {
        row.append(buildBlockMeter("5h", quota.fivePercent, quota.fiveReset, kind, true));
      } else if (hasWeek) {
        row.append(buildBlockMeter("周", quota.weekPercent, quota.weekReset, kind, true));
      } else {
        row.append(buildBlockMeter("5h", null, null, kind, true));
      }
      return row;
    }

    function buildRefreshButton(account) {
      if (typeof onQuickRefreshQuota !== "function" || (hasRtToken && !hasRtToken(account.id))) return null;
      const spinning = Boolean(isQuotaRefreshing && isQuotaRefreshing(account.id));
      const refreshBtn = document.createElement("button");
      refreshBtn.type = "button";
      refreshBtn.className = "quota-refresh-btn is-compact" + (spinning ? " is-spinning" : "");
      refreshBtn.disabled = spinning;
      refreshBtn.title = spinning ? "正在探测最新额度…" : "一键轻量探测最新额度（0 Token）";
      refreshBtn.setAttribute("aria-label", "刷新额度 " + account.email);
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "12");
      svg.setAttribute("height", "12");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2.3");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("aria-hidden", "true");
      for (const d of [
        "M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",
        "M3 3v5h5",
        "M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16",
        "M16 16h5v5",
      ]) {
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", d);
        svg.append(p);
      }
      refreshBtn.append(svg);
      refreshBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        onQuickRefreshQuota(account);
      });
      return refreshBtn;
    }

    function quotaBarRow(label, amount, reset, showTime = false) {
      const stale = Boolean(reset && new Date(reset) <= new Date());
      const tone = toneForPercent(amount, stale);
      const row = node("div", "", `qbar-row ${tone}`);
      row.append(node("span", label, "qbar-lbl"));

      const track = node("div", "", "qbar-track");
      const fill = node("div", "", "qbar-fill");
      const pct = amount == null ? 0 : Math.max(0, Math.min(100, Number(amount) || 0));
      fill.style.width = pct + "%";
      track.append(fill);
      row.append(track);

      const pctText = amount == null ? "—" : `${Math.round(pct)}%`;
      row.append(node("span", pctText, "qbar-pct"));

      if (reset) {
        const fullDetail = (stale ? "已过重置时间（待刷新）：" : "重置时间：") + clock.format(new Date(reset));
        row.title = `${label} 剩余 ${pctText} · ${fullDetail}`;
        if (showTime) {
          row.append(node("span", fullDetail, "quota-reset"));
        } else if (stale || pct < 100) {
          const hint = formatShortReset(reset);
          if (hint) row.append(node("span", hint, "qbar-hint"));
        }
      } else {
        row.title = `${label} 剩余 ${pctText}`;
      }
      return row;
    }

    function sourceLabel(entry) {
      if (entry.source === "rt_sync") return "RT 同步";
      if (entry.source === "csv") return "CSV 导入";
      return "手填";
    }

    function quotaLine(quota, showTime = false) {
      const group = node("div", "", "quota-card");
      const head = node("div", "", "quota-card-head");
      const kind = modelKind(quota.group);
      const titleCls = ["quota-name", kind === "gemini" ? "qt-model-gemini" : (kind === "claude" ? "qt-model-claude" : "")]
        .filter(Boolean)
        .join(" ");
      const titleEl = node("span", showTime ? quota.group : shortGroupName(quota.group), titleCls);
      titleEl.title = quota.group;
      head.append(titleEl);
      group.append(head);

      const hasFive = quota.fivePercent != null;
      const hasWeek = quota.weekPercent != null;
      if (hasFive) group.append(quotaBarRow("5h", quota.fivePercent, quota.fiveReset, showTime));
      if (hasWeek) group.append(quotaBarRow("周", quota.weekPercent, quota.weekReset, showTime));
      if (!hasFive && !hasWeek) {
        group.append(quotaBarRow("5h", null, quota.fiveReset, showTime));
      }
      group.title = `${quota.group} · 采集于 ${clock.format(new Date(quota.observedAt))} · ${sourceLabel(quota)}`;
      return group;
    }

    function countText(value) {
      return value == null ? "—" : numbers.format(BigInt(value));
    }

    function renderCells(account, overview) {
      const quota = node("td");
      const usage = overview?.accounts[account.id];
      const quotas = usage?.quotas || [];
      if (quotas.length === 0) quota.append(node("span", "暂无数据", "cell-secondary no-data"));
      else {
        quotas.slice(0, 2).forEach((q) => quota.append(quotaLine(q)));
        if (quotas.length > 2) quota.append(node("span", "另 " + (quotas.length - 2) + " 组", "cell-secondary"));
      }
      const token = node("td");
      token.append(node("div", usage?.todayTokens == null ? "暂无数据" : countText(usage.todayTokens), "cell-primary"));
      const detail = button("用量", "text-button usage-link", () => open(account));
      detail.setAttribute("aria-label", "额度与用量 " + account.email);
      token.append(detail);
      return [quota, token];
    }

    function setKind() {
      const kind = form.elements.kind.value;
      for (const group of form.querySelectorAll("[data-kind]")) {
        group.hidden = group.dataset.kind !== kind;
        group.disabled = group.hidden;
      }
    }

    function initialFields(kind = "quota") {
      form.reset();
      form.elements.kind.value = kind;
      form.elements.observedAt.value = localMinute();
      form.elements.recordId.value = window.crypto.randomUUID();
      setKind();
    }

    function renderHistory(details) {
      history.replaceChildren();
      history.append(node("h3", "最近额度快照"));
      if (details.quotas.length === 0) history.append(node("p", "暂无额度快照", "cell-secondary"));
      for (const q of details.quotas) {
        const entry = node("div", "", "history-entry");
        entry.append(quotaLine(q, true));
        entry.append(node("span", clock.format(new Date(q.observedAt)) + " · " + sourceLabel(q), "cell-secondary"));
        history.append(entry);
      }
      history.append(node("h3", "最近 Token 记录"));
      if (details.tokens.length === 0) history.append(node("p", "暂无 Token 记录", "cell-secondary"));
      for (const token of details.tokens) {
        const entry = node("div", "", "history-entry");
        entry.append(node("div", countText(token.total) + " Token", "cell-primary"));
        const breakdown = [
          ["输入", token.input], ["输出", token.output], ["缓存", token.cached], ["推理", token.thinking],
        ].filter(([, value]) => value != null).map(([label, value]) => label + " " + countText(value)).join(" · ");
        if (breakdown) entry.append(node("span", breakdown, "cell-secondary"));
        entry.append(node("span", clock.format(new Date(token.observedAt)) + " · " +
          sourceLabel(token) + " · " + token.recordId, "cell-secondary"));
        history.append(entry);
      }
    }

    async function refreshHistory(account, instance) {
      const details = await invoke("usage_details", { id: account.id });
      if (generation === instance) renderHistory(details);
    }

    async function open(account) {
      item = account;
      const instance = ++generation;
      byId("usage-account").textContent = account.email;
      history.replaceChildren(node("p", "正在读取记录…", "cell-secondary"));
      feedback.textContent = "";
      initialFields();
      dialog.showModal();
      try {
        await refreshHistory(account, instance);
      } catch (error) {
        if (generation === instance) feedback.textContent = String(error);
      }
    }

    form.elements.kind.addEventListener("change", setKind);
    byId("usage-close").addEventListener("click", () => dialog.close());
    byId("usage-cancel").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { generation += 1; item = null; });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!item || save.disabled) return;
      const account = item;
      const instance = generation;
      const draft = Object.fromEntries(new FormData(form));
      draft.source = "manual";
      for (const field of ["observedAt", "fiveReset", "weekReset"]) {
        if (draft[field]) draft[field] = new Date(draft[field]).toISOString();
      }
      save.disabled = true;
      feedback.textContent = "";
      try {
        await invoke("save_usage", { id: account.id, draft });
        await loadWorkspace();
        await refreshHistory(account, instance);
        if (generation === instance) {
          initialFields(draft.kind);
          feedback.textContent = "已保存记录。";
        }
      } catch (error) {
        if (generation === instance) feedback.textContent = String(error);
      } finally {
        save.disabled = false;
      }
    });

    function renderCombinedCell(account, overview) {
      const styleMode = typeof getQuotaStyle === "function" ? (getQuotaStyle() || "grid_2x2") : "grid_2x2";
      const cell = node("td", "", `quota-td is-qstyle-${styleMode}`);
      const usage = overview?.accounts[account.id];
      const quotas = usage?.quotas || [];
      const refreshBtn = buildRefreshButton(account);

      const tools = node("span", "", "quota-head-tools");
      const detail = button("用量", "micro-link", (e) => {
        e.stopPropagation();
        open(account);
      });
      detail.setAttribute("aria-label", "额度与用量 " + account.email);
      tools.append(detail);
      if (refreshBtn) tools.append(refreshBtn);

      if (quotas.length === 0) {
        const emptyBox = node("div", "", "quota-empty-bar");
        emptyBox.append(node("span", "—", "quota-empty-dash"), tools);
        cell.append(emptyBox);
      } else {
        const historicalStates = {
          needs_verification: "待验证",
          restricted: "已封号/受限",
          ineligible: "资格/地区不符",
        };
        const stateText = historicalStates[account.antigravityState] || "";
        const isHistorical = Boolean(stateText);
        const latestSync = quotas[0]?.observedAt ? clock.format(new Date(quotas[0].observedAt)) : "未知时间";
        const historicalReason = isHistorical
          ? `当前账号处于「${stateText}」，以下为历史残留额度快照（原同步于 ${latestSync}），恢复可用后自动刷新`
          : "";
        const panel = node("div", "", `quota-panel is-qstyle-${styleMode}` + (isHistorical ? " is-historical" : ""));
        if (isHistorical) panel.title = historicalReason;
        const opts = { historical: isHistorical, historicalReason };

        if (styleMode === "rings") {
          panel.append(renderRingsCell(quotas, opts));
        } else if (styleMode === "bars_4") {
          const wrap = node("div", "", "qt-bars4-wrap");
          quotas.slice(0, 2).forEach((q) => wrap.append(renderBars4Group(q, opts)));
          panel.append(wrap);
        } else if (styleMode === "blocks") {
          const wrap = node("div", "", "qt-rows");
          quotas.slice(0, 2).forEach((q) => wrap.append(renderBlocksRow(q, opts)));
          panel.append(wrap);
        } else {
          const wrap = node("div", "", "qt-rows");
          quotas.slice(0, 2).forEach((q) => wrap.append(renderGrid2x2Row(q, opts)));
          panel.append(wrap);
        }

        const floatTools = node("div", "", "quota-float-tools");
        floatTools.append(tools);
        panel.append(floatTools);
        cell.append(panel);
      }

      const subMeta = [];
      if (account.subscriptionExpires) {
        const expired = overview?.localDate && account.subscriptionExpires < overview.localDate;
        subMeta.push((expired ? "已到期 " : "到期 ") + account.subscriptionExpires);
      }
      if (usage?.todayTokens != null) {
        subMeta.push("今日 " + countText(usage.todayTokens));
      }
      if (subMeta.length > 0) {
        cell.append(node("div", subMeta.join(" · "), "quota-sub-meta"));
      }
      return cell;
    }

    return { renderCells, renderCombinedCell };
  }

  window.usagePanel = { dayRange, init };
})();

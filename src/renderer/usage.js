(() => {
  const clock = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });
  const numbers = new Intl.NumberFormat("zh-CN");

  function localMinute(date = new Date()) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function dayRange() {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return { date: localMinute(start).slice(0, 10), start: start.toISOString(), end: end.toISOString() };
  }

  function init({ byId, node, pill, button, invoke, loadWorkspace, onQuickRefreshQuota, isQuotaRefreshing, hasRtToken }) {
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

    function toneForPercent(amount, stale) {
      if (amount == null) return "is-empty";
      if (stale) return "is-stale";
      if (amount <= 0) return "is-zero";
      if (amount < 20) return "is-low";
      if (amount < 60) return "is-mid";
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

    function quotaMiniBar(label, amount, reset) {
      const stale = Boolean(reset && new Date(reset) <= new Date());
      const tone = toneForPercent(amount, stale);
      const item = node("div", "", `qbar-mini ${tone}`);
      item.append(node("span", label, "qbar-lbl"));

      const track = node("div", "", "qbar-track");
      const fill = node("div", "", "qbar-fill");
      const pct = amount == null ? 0 : Math.max(0, Math.min(100, Number(amount) || 0));
      fill.style.width = pct + "%";
      track.append(fill);
      item.append(track);

      const pctText = amount == null ? "—" : `${Math.round(pct)}%`;
      item.append(node("span", pctText, "qbar-pct"));

      if (reset) {
        const fullDetail = (stale ? "已过重置时间（待刷新）：" : "重置时间：") + clock.format(new Date(reset));
        item.title = `${label} 剩余 ${pctText} · ${fullDetail}`;
      } else {
        item.title = `${label} 剩余 ${pctText}`;
      }
      return item;
    }

    function quotaCompactBlock(quota, _rightTools = null, opts = {}) {
      const historical = Boolean(opts?.historical);
      const fiveStale = Boolean(quota.fiveReset && new Date(quota.fiveReset) <= new Date());
      const weekStale = Boolean(quota.weekReset && new Date(quota.weekReset) <= new Date());
      const hasFive = quota.fivePercent != null;
      const hasWeek = quota.weekPercent != null;

      // 轨道优先反映受限桶（周额度优先，无周额度则用 5h 额度），让双行高度与前 3 列严丝合缝
      const barAmount = hasWeek && hasFive
        ? Math.min(Number(quota.fivePercent), Number(quota.weekPercent))
        : (hasWeek ? quota.weekPercent : quota.fivePercent);
      const barStale = hasWeek && !hasFive ? weekStale : (hasFive && !hasWeek ? fiveStale : (fiveStale && weekStale));
      const tone = toneForPercent(barAmount, barStale);
      const groupLower = String(quota.group || "").toLowerCase();
      const familyCls = groupLower.includes("claude")
        ? " is-claude"
        : (groupLower.includes("gemini") ? " is-gemini" : "");

      const line = node("div", "", `qt-line ${tone}${familyCls}` + (historical ? " is-historical" : ""));
      const syncText = clock.format(new Date(quota.observedAt));
      const tipParts = [`${quota.group}`];
      if (hasFive) {
        const fHint = quota.fiveReset ? ` (${fiveStale ? "待刷" : "重置 " + formatShortReset(quota.fiveReset)})` : "";
        tipParts.push(`5h: ${Math.round(Number(quota.fivePercent))}%${fHint}`);
      }
      if (hasWeek) {
        const wHint = quota.weekReset ? ` (${weekStale ? "待刷" : "重置 " + formatShortReset(quota.weekReset)})` : "";
        tipParts.push(`周: ${Math.round(Number(quota.weekPercent))}%${wHint}`);
      }
      tipParts.push(historical ? `旧记录 · 原同步于 ${syncText}` : `同步于 ${syncText} · ${sourceLabel(quota)}`);
      line.title = tipParts.join(" · ");

      const lbl = node("span", shortGroupName(quota.group), "qt-lbl");
      const track = node("span", "", "qt-track");
      const fill = node("span", "", "qt-fill");
      const pct = barAmount == null ? 0 : Math.max(0, Math.min(100, Number(barAmount) || 0));
      fill.style.width = pct + "%";
      track.append(fill);

      const primaryPctText = hasFive
        ? `${Math.round(Number(quota.fivePercent))}%`
        : (hasWeek ? `${Math.round(Number(quota.weekPercent))}%` : "—");
      const pctEl = node("span", primaryPctText, "qt-pct");

      let subText = "";
      if (hasWeek && hasFive) {
        subText = `周${Math.round(Number(quota.weekPercent))}%`;
      } else if (hasWeek && quota.weekReset && Number(quota.weekPercent) < 100) {
        subText = formatShortReset(quota.weekReset);
      } else if (hasFive && quota.fiveReset && Number(quota.fivePercent) < 100) {
        subText = formatShortReset(quota.fiveReset);
      } else if (historical) {
        subText = "旧记录";
      }
      const subEl = node("span", subText, "qt-sub" + (weekStale || fiveStale ? " is-stale" : ""));

      line.append(lbl, track, pctEl, subEl);
      return line;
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
      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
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
        const p = document.createElementNS(svgNS, "path");
        p.setAttribute("d", d);
        svg.appendChild(p);
      }
      refreshBtn.appendChild(svg);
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
      const titleEl = node("span", showTime ? quota.group : shortGroupName(quota.group), "quota-name");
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
      const cell = node("td", "", "quota-td");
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
        const panel = node("div", "", "quota-panel" + (isHistorical ? " is-historical" : ""));
        if (isHistorical) panel.title = historicalReason;
        const rowsWrap = node("div", "", "qt-rows");
        quotas.slice(0, 2).forEach((q) => {
          rowsWrap.append(quotaCompactBlock(q, null, {
            historical: isHistorical,
            historicalReason,
          }));
        });
        panel.append(rowsWrap);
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

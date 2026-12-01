/* 共用：全站外框（側欄、頂部列、⌘K 指令面板）、API 封裝、格式化、圖表主題 */

const NAV_GROUPS = [
  ["市場研究", [["index.html", "儀表板"], ["screener.html", "篩選器"],
    ["watchlist.html", "觀察名單"]]],
  ["策略研究", [["strategy.html", "策略實驗室"], ["strategy.html?optimization=home", "參數穩健性"],
    ["strategy.html?walkforward=home", "樣本外驗證"], ["portfolio.html", "策略投資組合"]]],
  ["個人決策", [["journal.html", "交易日誌"], ["finance.html", "財務規劃"]]],
];

/* 18px 線條圖示（DESIGN_SYSTEM §3.1），依導覽名稱對應；NAV_GROUPS 仍是唯一的導覽來源。 */
const NAV_ICONS = {
  "儀表板": "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  "篩選器": "M4 5h16l-6 7v6l-4 2v-8z",
  "觀察名單": "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  "策略實驗室": "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9",
  "參數穩健性": "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
  "樣本外驗證": "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  "策略投資組合": "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  "交易日誌": "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11",
  "財務規劃": "M3 7h15a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 7l12-3v3M16 13h2",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5",
  menu: "M4 7h16M4 12h16M4 17h16",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  collapse: "M15 6l-6 6 6 6",
  expand: "M9 6l6 6-6 6",
};
const navIcon = (key, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${NAV_ICONS[key] || ""}"/></svg>`;

/* 只存 UI 偏好（主題、側欄收合）；研究草稿與私人資料不寫入瀏覽器儲存。 */
const uiPref = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {} },
};

const FRESHNESS_LABELS = {fresh:'資料已核實', partial:'部分資料待補齊', stale:'資料待更新', failed:'更新未完成', unknown:'資料狀態待確認', running:'自動更新中'};

function renderNav() {
  const here = location.pathname.split("/").pop() || "index.html";
  const stage = here === "strategy.html" ? (qs("optimization") ? "參數穩健性" : qs("walkforward") ? "樣本外驗證" : "策略實驗室") : "";
  const ACCOUNT_PAGES = { "account.html": ["個人設定", "帳號與存取"], "maintenance.html": ["管理", "資料維護"] };
  const navLinks = NAV_GROUPS.flatMap(group => group[1]);
  const navCurrent = (ACCOUNT_PAGES[here] || here === "stock.html") ? null :
    navLinks.find(([href, label]) => href.split("?")[0] === here && (!stage || label === stage))?.[1] || null;
  const current = ACCOUNT_PAGES[here]?.[1] || (here === "stock.html" ? "個股研究" : navCurrent || "儀表板");
  const groupName = ACCOUNT_PAGES[here]?.[0] || (here === "stock.html" ? "市場研究" : NAV_GROUPS.find(([, links]) => links.some(([, label]) => label === current))?.[0] || "市場研究");
  const currentHref = navLinks.find(([, label]) => label === current)?.[0] || here;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

  /* ── 外框：body > .app-shell > aside.sidebar + .app-content > header.topbar + 原本的頁面內容 ── */
  const shell = document.createElement("div");
  shell.className = "app-shell";
  const sidebar = document.createElement("aside");
  sidebar.className = "sidebar";
  sidebar.id = "sidebar";
  sidebar.setAttribute("aria-label", "全站導覽");
  sidebar.innerHTML = `
    <a class="sidebar-brand" href="index.html" title="台股分析・研究卷宗"><span class="brand-mark" aria-hidden="true">卷</span><span class="brand-text"><b>台股分析</b><span>研究卷宗</span></span></a>
    <button class="sidebar-search" type="button" data-open-palette aria-haspopup="dialog" aria-keyshortcuts="${isMac ? "Meta+K" : "Control+K"}" title="搜尋股票或指令（${isMac ? "⌘K" : "Ctrl+K"}）">${navIcon("search", 16)}<span>搜尋股票或指令</span><kbd>${isMac ? "⌘K" : "Ctrl K"}</kbd></button>
    <nav class="sidebar-nav" aria-label="主要功能">${NAV_GROUPS.map(([name, links], i) =>
      `<div class="nav-group" role="group" aria-labelledby="nav-group-${i}"><div class="nav-group-label" id="nav-group-${i}">${name}</div>${links.map(([href, label]) =>
        `<a class="nav-item" href="${href}" title="${label}" ${label === navCurrent ? 'aria-current="page"' : ""}>${navIcon(label)}<span>${label}</span></a>`).join("")}</div>`).join("")}</nav>
    ${here === "stock.html" ? `<section class="sidebar-watch" aria-labelledby="sidebar-watch-title" hidden><div class="sidebar-watch-head"><span id="sidebar-watch-title">觀察名單</span><a href="watchlist.html">全部</a></div><div class="sidebar-watch-list"></div></section>` : ""}
    <div class="sidebar-foot">
      <a id="freshness-indicator" class="freshness-chip" data-state="unknown" href="${here === "maintenance.html" ? "#maintenance-status" : here === "index.html" ? "#data-status-details" : "index.html#data-status-details"}" ${here === "index.html" ? 'aria-controls="data-status-details"' : here === "maintenance.html" ? 'aria-controls="maintenance-status"' : ""}>正在確認資料狀態</a>
      <div class="sidebar-foot-row">
        <div class="sidebar-account"></div>
        <span class="sidebar-tools">
          <button class="btn quiet icon" type="button" id="theme-toggle"></button>
          <button class="btn quiet icon" type="button" id="collapse-toggle" aria-controls="sidebar"></button>
        </span>
      </div>
    </div>`;

  const content = document.createElement("div");
  content.className = "app-content";
  const topbar = document.createElement("header");
  topbar.className = "topbar";
  topbar.innerHTML = `
    <span class="topbar-start">
      <button class="btn quiet icon nav-toggle" type="button" id="drawer-toggle" aria-controls="sidebar" aria-expanded="false" aria-label="開啟導覽">${navIcon("menu")}</button>
      <nav class="crumb" aria-label="目前位置"><span>${groupName}</span><span class="crumb-sep" aria-hidden="true">/</span><strong class="crumb-current" aria-current="page">${current}</strong></nav>
    </span>
    <span class="topbar-market" id="topbar-market" hidden></span>`;
  const scrim = document.createElement("div");
  scrim.className = "sidebar-scrim";
  scrim.hidden = true;

  /* 頁面原本的 <main> 與其他內容整段搬進 .app-content（搬移節點，事件與 id 不變）。 */
  const pageNodes = [...document.body.children].filter(node => !["SCRIPT", "TEMPLATE"].includes(node.tagName));
  content.append(topbar, ...pageNodes);
  shell.append(sidebar, content);
  document.body.prepend(shell, scrim);

  /* 麵包屑第三層（策略名、研究名…）由頁面 JS 載入後呼叫 setCrumbDetail()。 */
  window.setCrumbDetail = text => {
    const crumb = topbar.querySelector(".crumb");
    crumb.querySelector(".crumb-detail")?.remove();
    const strong = crumb.querySelector(".crumb-current");
    if (!text) { if (strong.tagName === "A") strong.replaceWith(Object.assign(document.createElement("strong"), { className: "crumb-current", textContent: current })); return; }
    if (strong.tagName !== "A") {
      const link = document.createElement("a");
      link.className = "crumb-current"; link.href = currentHref; link.textContent = current;
      strong.replaceWith(link);
    }
    const detail = document.createElement("span");
    detail.className = "crumb-detail";
    detail.innerHTML = `<span class="crumb-sep" aria-hidden="true">/</span><strong aria-current="page"></strong>`;
    detail.querySelector("strong").textContent = text;
    crumb.append(detail);
  };

  /* ── 主題（亮／暗）：未手動選擇時跟隨系統 ── */
  const root = document.documentElement;
  const themeButton = sidebar.querySelector("#theme-toggle");
  const systemDark = matchMedia("(prefers-color-scheme: dark)");
  const effectiveTheme = () => root.dataset.theme || (systemDark.matches ? "dark" : "light");
  const paintThemeButton = () => {
    const dark = effectiveTheme() === "dark";
    themeButton.innerHTML = navIcon(dark ? "moon" : "sun");
    themeButton.setAttribute("aria-label", dark ? "目前為暗色主題，切換為亮色" : "目前為亮色主題，切換為暗色");
    themeButton.title = dark ? "切換為亮色主題" : "切換為暗色主題";
  };
  const announceTheme = () => { paintThemeButton(); document.dispatchEvent(new CustomEvent("themechange")); };
  themeButton.addEventListener("click", () => {
    const next = effectiveTheme() === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    uiPref.set("stocks.ui.theme", next);
    if (typeof refreshChartTheme === "function") refreshChartTheme(); else announceTheme();
    paintThemeButton();
  });
  systemDark.addEventListener("change", () => { if (!root.dataset.theme) { if (typeof refreshChartTheme === "function") refreshChartTheme(); else announceTheme(); paintThemeButton(); } });
  paintThemeButton();

  /* ── 側欄收合（寬螢幕）與抽屜（≤ 900px） ── */
  const narrow = matchMedia("(max-width: 900px)");
  const collapseButton = sidebar.querySelector("#collapse-toggle");
  const setCollapsed = (collapsed, remember = true) => {
    sidebar.classList.toggle("collapsed", collapsed);
    collapseButton.innerHTML = navIcon(collapsed ? "expand" : "collapse");
    collapseButton.setAttribute("aria-expanded", String(!collapsed));
    collapseButton.setAttribute("aria-label", collapsed ? "展開導覽" : "收合導覽");
    collapseButton.title = collapsed ? "展開導覽" : "收合導覽";
    if (remember) uiPref.set("stocks.ui.sidebar", collapsed ? "collapsed" : "expanded");
  };
  setCollapsed(uiPref.get("stocks.ui.sidebar") === "collapsed", false);
  collapseButton.addEventListener("click", () => setCollapsed(!sidebar.classList.contains("collapsed")));

  const drawerButton = topbar.querySelector("#drawer-toggle");
  let drawerReturn = null;
  const focusables = container => [...container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(el => !el.closest("[hidden]") && el.getClientRects().length);
  function setDrawer(open) {
    const wasOpen = sidebar.classList.contains("open");
    sidebar.classList.toggle("open", open);
    scrim.hidden = !open;
    drawerButton.setAttribute("aria-expanded", String(open));
    drawerButton.setAttribute("aria-label", open ? "關閉導覽" : "開啟導覽");
    if (open) { drawerReturn = document.activeElement; requestAnimationFrame(() => (sidebar.querySelector('[aria-current="page"]') || focusables(sidebar)[0])?.focus()); }
    else if (wasOpen && sidebar.contains(document.activeElement)) (drawerReturn || drawerButton).focus();
  }
  drawerButton.addEventListener("click", () => setDrawer(!sidebar.classList.contains("open")));
  scrim.addEventListener("click", () => setDrawer(false));
  sidebar.addEventListener("keydown", e => {
    if (!sidebar.classList.contains("open")) return;
    if (e.key === "Escape" && !sidebar.querySelector(".account-items:not([hidden])")) { e.preventDefault(); setDrawer(false); }
    if (e.key === "Tab") {  // 抽屜開啟時焦點留在抽屜內
      const items = focusables(sidebar);
      if (!items.length) return;
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0].focus(); }
    }
  });
  narrow.addEventListener("change", () => setDrawer(false));

  renderPalette(isMac);
  sidebar.querySelector("[data-open-palette]").addEventListener("click", () => { setDrawer(false); openPalette(); });
}

/* ── ⌘K 指令面板：沿用原 #global-search 的搜尋邏輯與無障礙語意（combobox／listbox／live region）。 ── */
let openPalette = () => {}, closePalette = () => {};
function renderPalette(isMac) {
  const scrimEl = document.createElement("div");
  scrimEl.className = "palette-scrim";
  scrimEl.id = "palette";
  scrimEl.hidden = true;
  scrimEl.innerHTML = `
    <div class="palette glass" role="dialog" aria-modal="true" aria-label="搜尋股票或指令">
      <div class="palette-input searchbox">
        ${navIcon("search")}
        <label class="sr-only" for="global-search">搜尋股票代號或名稱</label><input id="global-search" placeholder="輸入股票代號或名稱，如 2330" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="search-results" aria-describedby="search-help">
        <button class="btn ghost small" type="button" data-close-palette aria-label="關閉搜尋面板">Esc</button>
      </div>
      <span id="search-help" class="sr-only">輸入股票代號或名稱，用上下方向鍵選取結果，Enter 開啟，Escape 關閉。也可直接輸入完整代號後按 Enter。</span>
      <div class="search-results palette-body" id="search-panel" hidden><div id="search-results" role="listbox" aria-label="搜尋結果"></div><p id="search-feedback" hidden></p></div>
      <div class="palette-foot" aria-hidden="true"><span>↑↓ 選擇</span><span>Enter 開啟</span><span>Esc 關閉</span><span class="palette-shortcut">${isMac ? "⌘K" : "Ctrl+K"} 開關</span></div>
      <span id="search-status" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></span>
    </div>`;
  document.body.append(scrimEl);

  const input = scrimEl.querySelector("#global-search");
  const box = scrimEl.querySelector("#search-results");
  const panel = scrimEl.querySelector("#search-panel");
  const feedback = scrimEl.querySelector("#search-feedback");
  const status = scrimEl.querySelector("#search-status");
  const dialog = scrimEl.querySelector(".palette");
  const closeButton = scrimEl.querySelector("[data-close-palette]");
  let timer, controller, generation = 0, active = -1, options = [], resultQuery = "", composing = false, returnFocus = null;
  function selectOption(index) {
    active = index;
    options.forEach((option, i) => option.setAttribute("aria-selected", String(i === index)));
    if (index < 0) input.removeAttribute("aria-activedescendant");
    else {
      input.setAttribute("aria-activedescendant", options[index].id);
      options[index].scrollIntoView({ block: "nearest" });
    }
  }
  function cancelSearch() {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
    generation++;
    input.setAttribute("aria-busy", "false");
  }
  function setSearchOpen(open) {
    panel.hidden = !open;
    input.setAttribute("aria-expanded", String(open));
    if (!open) selectOption(-1);
  }
  function closeSearch() {
    cancelSearch();
    setSearchOpen(false);
    status.textContent = "";
  }
  function showFeedback(message) {
    feedback.textContent = message;
    feedback.hidden = false;
    box.hidden = true;
    setSearchOpen(true);
    status.textContent = message;
  }
  function makeOption(id, href, parts) {
    const option = document.createElement("a");
    option.id = id;
    option.href = href;
    option.className = "palette-option";
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.tabIndex = -1;
    for (const [className, text] of parts) {
      const span = document.createElement("span");
      span.className = className; span.textContent = text;
      option.append(span);
    }
    // Keep the combobox's focus while a mouse click follows the native link.
    option.addEventListener("mousedown", event => event.preventDefault());
    return option;
  }
  function group(label, items) {
    const wrap = document.createElement("div");
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", label);
    const head = document.createElement("span");
    head.className = "palette-section";
    head.setAttribute("aria-hidden", "true");
    head.textContent = label;
    wrap.append(head, ...items);
    return wrap;
  }
  function search(immediate = false) {
    cancelSearch();
    options = []; resultQuery = "";
    box.replaceChildren();
    setSearchOpen(false);
    status.textContent = "";
    const q = input.value.trim();
    if (!q || composing) return;
    const requestGeneration = generation;
    timer = setTimeout(async () => {
      const request = controller = new AbortController();
      input.setAttribute("aria-busy", "true");
      showFeedback("正在搜尋股票…");
      const current = () => requestGeneration === generation && q === input.value.trim() && document.activeElement === input;
      try {
        const rows = await api(`/api/stocks/search?q=${encodeURIComponent(q)}`, { signal: request.signal });
        if (!current()) return;
        resultQuery = q;
        const stockOptions = rows.map((r, i) => makeOption(`search-option-${i}`, `stock.html?id=${encodeURIComponent(r.stock_id)}`,
          [["sid", r.stock_id], ["name", r.name], ["mkt", `${r.market === "twse" ? "上市" : "上櫃"}·${r.industry || ""}`]]));
        /* 指令：只在輸入值就是一檔已存在股票的完整代號時出現；連到既有的日誌研究助手（journal.html?plan=代號）。 */
        const exact = rows.find(r => String(r.stock_id).toUpperCase() === q.toUpperCase());
        const commandOptions = exact ? [makeOption("search-option-plan", `journal.html?plan=${encodeURIComponent(exact.stock_id)}`,
          [["cmd", `為 ${exact.stock_id} ${exact.name || ""} 寫買進前八句話`], ["mkt", "交易日誌"]])] : [];
        options = [...stockOptions, ...commandOptions];
        options.forEach((option, i) => option.addEventListener("pointermove", () => selectOption(i)));
        box.replaceChildren(...(stockOptions.length ? [group("股票", stockOptions)] : []), ...(commandOptions.length ? [group("指令", commandOptions)] : []));
        if (!options.length) { showFeedback("查無符合的股票，請確認代號或改用其他名稱。"); return; }
        feedback.hidden = true;
        box.hidden = false;
        setSearchOpen(true);
        status.textContent = `找到 ${stockOptions.length} 筆股票${commandOptions.length ? "與 1 個指令" : ""}，用上下方向鍵選取，Enter 開啟。`;
      } catch (error) {
        if (current() && error.name !== "AbortError") showFeedback("搜尋暫時無法使用，請重新輸入或稍後重試。");
      } finally {
        if (requestGeneration === generation) {
          input.setAttribute("aria-busy", "false");
          controller = null;
        }
      }
    }, immediate ? 0 : 250);
  }
  input.addEventListener("input", () => search());
  input.addEventListener("compositionstart", () => { composing = true; closeSearch(); });
  input.addEventListener("compositionend", () => { composing = false; search(); });
  input.addEventListener("focus", () => {
    if (resultQuery && resultQuery === input.value.trim() && options.length) setSearchOpen(true);
    else if (input.value.trim()) search();
  });
  input.addEventListener("keydown", e => {
    if (composing || e.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!input.value.trim()) return;
      if (!options.length || resultQuery !== input.value.trim()) { search(true); return; }
      setSearchOpen(true);
      const next = e.key === "ArrowDown" ? (active + 1) % options.length : (active < 0 ? options.length - 1 : (active - 1 + options.length) % options.length);
      selectOption(next);
    }
    if (e.key === "Enter") {
      if (!panel.hidden && active >= 0) {
        e.preventDefault();
        location.href = options[active].href;
      } else if (/^\d{4,6}$/.test(input.value.trim())) {
        e.preventDefault();
        location.href = `stock.html?id=${encodeURIComponent(input.value.trim())}`;
      }
    }
  });

  openPalette = () => {
    if (!scrimEl.hidden) { input.focus(); return; }
    returnFocus = document.activeElement;
    scrimEl.hidden = false;
    input.focus();
    input.select();
  };
  closePalette = () => {
    if (scrimEl.hidden) return;
    closeSearch();
    scrimEl.hidden = true;
    if (document.activeElement && scrimEl.contains(document.activeElement)) document.activeElement.blur();
    if (returnFocus && returnFocus !== document.body && document.contains(returnFocus)) returnFocus.focus();
    returnFocus = null;
  };
  window.openPalette = () => openPalette();
  closeButton.addEventListener("click", () => closePalette());
  scrimEl.addEventListener("pointerdown", e => { if (e.target === scrimEl) closePalette(); });
  scrimEl.addEventListener("keydown", e => {
    if (e.key === "Escape" && !(composing || e.isComposing)) { e.preventDefault(); e.stopPropagation(); closePalette(); return; }
    if (e.key === "Tab") {  // 面板是對話框：Tab 只在輸入框與關閉鈕之間循環
      e.preventDefault();
      (document.activeElement === input ? closeButton : input).focus();
    }
  });
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      scrimEl.hidden ? openPalette() : closePalette();
    }
  });
}

/* ── 個股頁：側欄觀察名單迷你清單（沿用 /api/watchlist；漲跌幅＝change ÷ 前收）── */
async function renderSidebarWatchlist() {
  const section = document.querySelector(".sidebar-watch");
  if (!section) return;
  const sid = qs("id");
  try {
    const rows = await api("/api/watchlist");
    const list = section.querySelector(".sidebar-watch-list");
    if (!rows.length) { list.innerHTML = '<p class="sidebar-watch-empty">尚無股票</p>'; section.hidden = false; return; }
    list.replaceChildren(...rows.map(r => {
      const link = document.createElement("a");
      link.className = "watch-row";
      link.href = `stock.html?id=${encodeURIComponent(r.stock_id)}&from=watchlist`;
      if (String(r.stock_id) === sid) link.setAttribute("aria-current", "page");
      const pct = r.change != null && r.close ? r.change / (r.close - r.change) * 100 : null;
      const alerts = r.alerts || [];
      link.innerHTML = `<span class="watch-row-id"><b class="num"></b><span class="watch-row-name"></span>${alerts.length ? '<span class="dot mine" role="img"></span>' : ""}</span><span class="num watch-row-chg ${fmt.cls(pct)}"></span>`;
      link.querySelector("b").textContent = r.stock_id;
      link.querySelector(".watch-row-name").textContent = r.name || "";
      link.querySelector(".watch-row-chg").textContent = fmt.signPct(pct);
      const dot = link.querySelector(".dot");
      if (dot) { const text = alerts.map(a => a.message).join("；"); dot.title = text; dot.setAttribute("aria-label", `${alerts.length} 項警訊：${text}`); }
      return link;
    }));
    section.hidden = false;
  } catch { section.hidden = true; }
}

/* ── 側欄資料狀態：儀表板與維護頁由 data-status.js 完整更新；其他頁只讀會員版狀態一次。 ── */
/* 資料狀態查詢需數秒；結果（共用市場事實，非私人資料）在本分頁快取 5 分鐘，換頁時先沿用。 */
const FRESHNESS_CACHE_KEY = "stocks.ui.freshness", FRESHNESS_CACHE_MS = 5 * 60 * 1000;
function setFreshnessChip(state, label, date, remember = true) {
  const chip = document.getElementById("freshness-indicator");
  if (remember && state !== "unknown") { try { sessionStorage.setItem(FRESHNESS_CACHE_KEY, JSON.stringify({ state, label, date, at: Date.now() })); } catch {} }
  if (!chip) return;
  chip.dataset.state = state;
  const text = date ? `${date} 收盤・${label}` : label;
  if (chip.textContent !== text) chip.textContent = text;
  chip.setAttribute("aria-label", `資料狀態：${text}，查看更新明細`);
  chip.title = text;
}
async function loadSidebarFreshness(user) {
  const here = location.pathname.split("/").pop() || "index.html";
  if (here === "index.html" || (here === "maintenance.html" && user.role === "admin")) return;
  try {
    const cached = JSON.parse(sessionStorage.getItem(FRESHNESS_CACHE_KEY) || "null");
    if (cached && Date.now() - cached.at < FRESHNESS_CACHE_MS) { setFreshnessChip(cached.state, cached.label, cached.date, false); return; }
  } catch {}
  try {
    const s = await api("/api/market/freshness");
    const state = s.current_status === "running" ? "running" : (s.freshness || "unknown");
    setFreshnessChip(state, FRESHNESS_LABELS[state] || FRESHNESS_LABELS.unknown, s.latest_market_summary_date || s.latest_completed_quote_date);
  } catch { setFreshnessChip("unknown", "資料狀態無法確認"); }
}

/* ── 頂部列市場小框（只在儀表板，由頁面傳入已取得的大盤資料；沒有資料就隱藏）── */
function setTopbarMarket(latest) {
  const box = document.getElementById("topbar-market");
  if (!box) return;
  if (!latest || latest.taiex_close == null) { box.hidden = true; box.replaceChildren(); return; }
  box.innerHTML = `<span class="market-pill">加權 <b class="num"></b> <span class="num"></span></span>${latest.total_amount != null ? '<span class="market-pill">成交 <b class="num"></b> 億</span>' : ""}`;
  const [taiex, amount] = box.querySelectorAll("b");
  taiex.textContent = fmt.num(latest.taiex_close, 2);
  const chg = taiex.nextElementSibling;
  chg.textContent = fmt.signPct(latest.taiex_change_pct);
  chg.className = `num ${fmt.cls(latest.taiex_change_pct)}`;
  if (amount) amount.textContent = (latest.total_amount / 1e8).toLocaleString("zh-TW", { maximumFractionDigits: 1 });
  box.hidden = false;
}

async function api(path, opts = {}) {
  opts = {...opts, headers: {...(opts.headers || {})}};
  if (!['GET', 'HEAD', 'OPTIONS'].includes((opts.method || 'GET').toUpperCase())) {
    const csrf = document.cookie.split('; ').find(s => s.startsWith('stocks_csrf='))?.slice(12);
    if (csrf) opts.headers['X-CSRF-Token'] = csrf;
  }
  if (opts.body && typeof opts.body !== "string") {
    opts.body = JSON.stringify(opts.body);
    opts.headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  }
  const resp = await fetch(path, opts);
  if (resp.status === 401) location.replace('/login.html');
  if (!resp.ok) {
    let msg = resp.statusText;
    try { msg = (await resp.json()).detail || msg; } catch {}
    throw new Error(msg);
  }
  return resp.json();
}

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function toastStack() {
  let stack = document.querySelector(".toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "toast-stack";
    document.body.appendChild(stack);
  }
  return stack;
}

function toast(msg, ms = 2600) {
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = msg;
  toastStack().appendChild(el);
  setTimeout(() => el.remove(), ms);
}

/* 失敗訊息不自動消失：使用者要有時間讀原因，再自己關掉。 */
function toastError(msg) {
  const stack = toastStack();
  const text = String(msg);
  if ([...stack.querySelectorAll(".toast.error span")].some(el => el.textContent === text)) return;
  const errors = stack.querySelectorAll(".toast.error");
  if (errors.length >= 3) errors[0].remove();
  const el = document.createElement("div");
  el.className = "toast error";
  el.setAttribute("role", "alert");
  el.innerHTML = `<strong>未完成</strong><span></span><button type="button" class="ghost small">關閉</button>`;
  el.querySelector("span").textContent = text;
  el.querySelector("button").addEventListener("click", () => el.remove());
  stack.appendChild(el);
}

/* 最後防線：沒有自行處理錯誤的非同步操作，失敗時仍要讓使用者看得到。 */
window.addEventListener("unhandledrejection", e => {
  toastError(e.reason?.message || String(e.reason || "操作失敗，請稍後重試"));
});

/* Shared result identity strip: provenance stays visible before any metric. */
function researchMetadata(items) {
  return `<dl class="research-metadata">${items.map(([name, value]) =>
    `<div><dt>${escapeHtml(name ?? "—")}</dt><dd>${escapeHtml(value ?? "—")}</dd></div>`).join("")}</dl>`;
}

/* 格式化 */
const fmt = {
  num: (x, d = 2) => x == null ? "—" : Number(x).toLocaleString("zh-TW", { maximumFractionDigits: d }),
  int: x => x == null ? "—" : Math.round(x).toLocaleString("zh-TW"),
  pct: (x, d = 1) => x == null ? "—" : `${Number(x).toFixed(d)}%`,
  signPct: x => x == null ? "—" : `${x > 0 ? "+" : ""}${Number(x).toFixed(2)}%`,
  sign: (x, d = 2) => x == null ? "—" : `${x > 0 ? "+" : ""}${fmt.num(x, d)}`,
  yi: x => x == null ? "—" : `${(x / 1e8).toLocaleString("zh-TW", { maximumFractionDigits: 1 })} 億`,
  zhang: x => x == null ? "—" : `${Math.round(x / 1000).toLocaleString("zh-TW")} 張`,
  cls: x => x == null ? "" : x > 0 ? "up" : x < 0 ? "down" : "",
  /* 台幣金額：NT$1,250,000 */
  twd: x => x == null ? "—" : `NT$${Math.round(x).toLocaleString("zh-TW")}`,
  /* 大額數字改用萬/億，避免一長串數字難讀（如 12500000 → 1,250萬） */
  wan: x => {
    if (x == null) return "—";
    const n = Math.abs(x);
    if (n < 10000) return `${Math.round(x).toLocaleString("zh-TW")} 元`;
    // 未滿百萬時保留一位小數，否則 1.6 萬會被四捨五入成 2 萬、區間看起來一樣大
    if (n < 1e8) return `${(x / 1e4).toLocaleString("zh-TW",
      { maximumFractionDigits: n < 1e6 ? 1 : 0 })} 萬`;
    return `${(x / 1e8).toLocaleString("zh-TW", { maximumFractionDigits: 2 })} 億`;
  },
};

/* ECharts 共用主題 v3（DESIGN_SYSTEM §5）：顏色只讀 CSS token，圖表不另存色票。
   CHART_THEME 保留既有鍵名（UP DOWN ACCENT WARN MUTED TEXT PANEL2 BORDER），新增 SYSTEM MINE INK GRID MA OK 與玻璃提示。
   切換亮／暗主題時 refreshChartTheme() 就地更新 CHART_THEME，再發出 "themechange"；
   makeChart(id, redraw) 登記的圖表會呼叫各自的 redraw，以原本的資料重畫。 */
function cssVar(name, fallback = "") {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

const CHART_THEME = {};

function refreshChartTheme() {
  Object.assign(CHART_THEME, {
    backgroundColor: "transparent",
    UP: cssVar("--price-up", "#C62828"),
    DOWN: cssVar("--price-down", "#17803D"),
    ACCENT: cssVar("--system", "#1F5FA8"),
    SYSTEM: cssVar("--system", "#1F5FA8"),
    MINE: cssVar("--mine", "#B83C0A"),
    WARN: cssVar("--status-caution", "#B83C0A"),
    OK: cssVar("--ok", "#17803D"),
    MUTED: cssVar("--ink-2", "#5B6472"),
    TEXT: cssVar("--ink", "#111827"),
    INK: cssVar("--ink", "#111827"),
    SURFACE: cssVar("--surface", "#FFFFFF"),
    PANEL2: cssVar("--surface-2", "#F4F6F9"),
    BORDER: cssVar("--line", "#E4E8EE"),
    LINE_STRONG: cssVar("--line-strong", "#D3DAE3"),
    GRID: cssVar("--grid", "#E4E8EE"),
    MA: [cssVar("--ma20", "#B7791F"), cssVar("--ma60", "#1F5FA8"), cssVar("--ma120", "#7B4BC4"), cssVar("--ma240", "#8C96A3")],
    GLASS_BG: cssVar("--glass-bg", "rgba(255,255,255,.66)"),
    GLASS_BORDER: cssVar("--glass-border", "rgba(255,255,255,.7)"),
    GLASS_SHADOW: cssVar("--shadow-float", "0 12px 32px rgba(17,24,39,.14)"),
    GLASS_BLUR: cssVar("--glass-blur", "blur(18px) saturate(170%)"),
    FONT_MONO: cssVar("--font-mono", "monospace"),
    FONT_SANS: cssVar("--font-sans", "sans-serif"),
  });
  document.dispatchEvent(new CustomEvent("themechange"));
}
refreshChartTheme();

/* 圖表登記：同一 DOM id 只保留一個實例；一個共用的 resize 監聽；主題變更時以原資料重畫。 */
const CHART_REGISTRY = new Map();
function makeChart(id, redraw) {
  const el = document.getElementById(id);
  const previous = CHART_REGISTRY.get(id);
  if (previous && !previous.chart.isDisposed() && previous.chart.getDom() === el) {
    if (redraw) previous.redraw = redraw;
    return previous.chart;
  }
  const chart = echarts.init(el, null, { renderer: "canvas" });
  CHART_REGISTRY.set(id, { chart, redraw });
  return chart;
}
function liveCharts() {
  return [...CHART_REGISTRY].filter(([id, entry]) => {
    const alive = !entry.chart.isDisposed() && entry.chart.getDom().isConnected;
    if (!alive) CHART_REGISTRY.delete(id);
    return alive;
  });
}
window.addEventListener("resize", () => liveCharts().forEach(([, entry]) => entry.chart.resize()));
document.addEventListener("themechange", () => {
  for (const [, entry] of liveCharts()) {
    try { entry.redraw?.(); } catch (error) { console.error("圖表重畫失敗", error); }
  }
});

/* 玻璃游標提示：十字準線虛線，數字等寬。 */
function glassTooltip(extra = {}) {
  return {
    trigger: "axis",
    backgroundColor: CHART_THEME.GLASS_BG,
    borderColor: CHART_THEME.GLASS_BORDER,
    borderWidth: 1,
    padding: [10, 12],
    textStyle: { color: CHART_THEME.TEXT, fontSize: 12, fontFamily: CHART_THEME.FONT_MONO },
    extraCssText: `backdrop-filter:${CHART_THEME.GLASS_BLUR};-webkit-backdrop-filter:${CHART_THEME.GLASS_BLUR};border-radius:10px;box-shadow:${CHART_THEME.GLASS_SHADOW};`,
    axisPointer: {
      type: "cross",
      lineStyle: { color: CHART_THEME.MUTED, type: "dashed", width: 1 },
      crossStyle: { color: CHART_THEME.MUTED, type: "dashed", width: 1 },
      label: { backgroundColor: CHART_THEME.TEXT, color: CHART_THEME.SURFACE, fontFamily: CHART_THEME.FONT_MONO },
    },
    ...extra,
  };
}

function baseOption(extra = {}) {
  return {
    backgroundColor: "transparent",
    textStyle: { color: CHART_THEME.MUTED, fontFamily: CHART_THEME.FONT_SANS },
    color: [CHART_THEME.SYSTEM, CHART_THEME.INK, CHART_THEME.MINE, CHART_THEME.MA[2], CHART_THEME.MUTED, CHART_THEME.MA[0]],
    tooltip: glassTooltip(),
    legend: { textStyle: { color: CHART_THEME.MUTED }, icon: "roundRect", itemWidth: 14, itemHeight: 3 },
    grid: { left: 60, right: 24, top: 34, bottom: 30 },
    ...extra,
  };
}

function axisStyle() {
  return {
    axisLine: { lineStyle: { color: CHART_THEME.BORDER } },
    axisTick: { show: false },
    axisLabel: { color: CHART_THEME.MUTED, fontFamily: CHART_THEME.FONT_MONO, fontSize: 11 },
    splitLine: { lineStyle: { color: CHART_THEME.GRID, type: [2, 4] } },
  };
}

/* 拖曳縮放滑桿：淡底＋系統色選取，不搶主圖。 */
function zoomSlider(extra = {}) {
  return {
    type: "slider", height: 14, bottom: 4, borderColor: CHART_THEME.BORDER, backgroundColor: "transparent",
    fillerColor: hexToRgba(CHART_THEME.SYSTEM, .12), dataBackground: { lineStyle: { color: CHART_THEME.LINE_STRONG }, areaStyle: { color: CHART_THEME.PANEL2 } },
    selectedDataBackground: { lineStyle: { color: CHART_THEME.SYSTEM }, areaStyle: { color: hexToRgba(CHART_THEME.SYSTEM, .15) } },
    handleStyle: { color: CHART_THEME.SURFACE, borderColor: CHART_THEME.LINE_STRONG }, moveHandleStyle: { color: CHART_THEME.LINE_STRONG },
    textStyle: { color: CHART_THEME.MUTED, fontFamily: CHART_THEME.FONT_MONO, fontSize: 11 }, ...extra,
  };
}

/* K 線：台股紅漲綠跌（ECharts color＝收 > 開） */
function candleStyle() {
  return { color: CHART_THEME.UP, color0: CHART_THEME.DOWN, borderColor: CHART_THEME.UP, borderColor0: CHART_THEME.DOWN };
}
/* 均線：MA20／60／120／240 依序取色，線寬 1.2 */
function maSeries(name, data, index) {
  return { name, type: "line", data, showSymbol: false, smooth: false, connectNulls: false,
    lineStyle: { width: 1.2, color: CHART_THEME.MA[index] }, itemStyle: { color: CHART_THEME.MA[index] } };
}
/* 成交量柱：依當日漲跌上色、半透明 */
function volumeItemStyle(isUp) {
  return { color: isUp == null ? CHART_THEME.MUTED : isUp ? CHART_THEME.UP : CHART_THEME.DOWN, opacity: 0.45 };
}
/* 面積線（加權指數、淨值）：主線 2px，下方極淡漸層 0.18 → 0 */
function areaLine(name, data, color = CHART_THEME.SYSTEM, extra = {}) {
  return {
    name, type: "line", data, showSymbol: false, lineStyle: { width: 2, color }, itemStyle: { color },
    areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
      { offset: 0, color: hexToRgba(color, 0.18) }, { offset: 1, color: hexToRgba(color, 0) }]) },
    ...extra,
  };
}
/* 最新價：右側虛線＋實底價格標籤 */
function lastPriceMarkLine(value, isUp) {
  const c = isUp == null ? CHART_THEME.MUTED : isUp ? CHART_THEME.UP : CHART_THEME.DOWN;
  return { symbol: "none", silent: true, lineStyle: { color: c, type: [3, 4], width: 1 },
    label: { position: "end", color: "#fff", backgroundColor: c, padding: [2, 6], borderRadius: 3, fontFamily: CHART_THEME.FONT_MONO, formatter: fmt.num(value) },
    data: [{ yAxis: value }] };
}
function hexToRgba(hex, a) {
  if (!hex || !hex.startsWith("#")) return hex;
  const h = hex.length === 4 ? hex.slice(1).split("").map(c => c + c).join("") : hex.slice(1, 7);
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function qs(name) {
  return new URLSearchParams(location.search).get(name);
}

renderNav();

/* 側欄底部帳號選單：個人設定、管理員的資料維護與登出集中在同一處（權限判斷不變）。 */
function renderAccountMenu(user) {
  const slot = document.querySelector('.sidebar-account');
  if (!slot) return;
  const here = location.pathname.split('/').pop();
  const admin = user.role === 'admin';
  const links = [['account.html', '帳號與存取'], ...(admin ? [['maintenance.html', '資料維護']] : [])];
  const group = document.createElement('div');
  group.className = 'account-menu';
  group.innerHTML = `<button type="button" class="btn quiet account-trigger" aria-expanded="false" aria-controls="nav-menu-account" aria-haspopup="true">
      <span class="avatar" aria-hidden="true"></span><span class="account-name"></span></button>
    <div class="account-items" id="nav-menu-account" hidden>
      <p class="account-menu-who"><strong></strong><span></span></p>
      ${links.map(([href, label]) => `<a class="navlink ${here === href ? 'active' : ''}" ${here === href ? 'aria-current="page"' : ''} href="${href}">${label}</a>`).join('')}
      ${user.auth_mode === 'basic' ? '' : '<button type="button" class="navlink account-logout">登出</button>'}
    </div>`;
  const trigger = group.querySelector('.account-trigger');
  const panel = group.querySelector('.account-items');
  const name = user.display_name || user.username || '帳號';
  trigger.setAttribute('aria-label', `帳號選單：${name}`);
  trigger.title = name;
  group.querySelector('.avatar').textContent = [...name][0];
  group.querySelector('.account-name').textContent = name;
  group.querySelector('.account-menu-who strong').textContent = name;
  group.querySelector('.account-menu-who span').textContent = `${user.username || ''} · ${admin ? '管理員' : '成員'}`;
  group.querySelector('.account-logout')?.addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); location.replace('/login.html'); }
    catch (error) { event.currentTarget.disabled = false; toastError(`登出未完成：${error.message}`); }
  });
  /* 開關：點擊切換；Esc、點擊外部、焦點離開皆關閉；上下方向鍵在項目間移動。 */
  const items = () => [...panel.querySelectorAll('a.navlink, button.navlink')];
  const setOpen = (open, focusFirst = false) => {
    if (open) {  // 以 fixed 定位浮出側欄，避免被側欄的捲動區裁切（收合時也能完整顯示）
      const rect = trigger.getBoundingClientRect();
      panel.style.left = `${Math.max(8, rect.left)}px`;
      panel.style.bottom = `${Math.max(8, innerHeight - rect.top + 6)}px`;
    }
    panel.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open && focusFirst) items()[0]?.focus();
  };
  trigger.addEventListener('click', () => setOpen(panel.hidden));
  group.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); e.stopPropagation(); setOpen(false); trigger.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (panel.hidden) { setOpen(true, true); return; }
    const list = items(), at = list.indexOf(document.activeElement), step = e.key === 'ArrowDown' ? 1 : -1;
    list[at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length]?.focus();
  });
  group.addEventListener('focusout', e => { if (e.relatedTarget && !group.contains(e.relatedTarget)) setOpen(false); });
  document.addEventListener('pointerdown', e => { if (!panel.hidden && !group.contains(e.target)) setOpen(false); });
  slot.replaceChildren(group);
}

window.accountReady = api('/api/auth/me').then(user => {
  document.querySelectorAll('[data-admin]').forEach(el => { el.hidden = user.role !== 'admin'; });
  renderAccountMenu(user);
  loadSidebarFreshness(user);
  renderSidebarWatchlist();
  return user;
});
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });


/* Private drafts stay in this page's memory; explicit saves remain server-owned. */
function protectUnsaved(isDirty) {
  window.addEventListener("beforeunload", event => {
    if (!isDirty()) return;
    event.preventDefault(); event.returnValue = "";
  });
  return message => !isDirty() || confirm(message || "尚有未儲存的修改。確定捨棄並離開？");
}
function researchValue(value) {
  const labels = { manual: "手動輸入", scenario: "規劃情境", research_informed: "參考研究", signal_weights: "策略目標權重", score_weighted: "分數加權", score: "依分數加權", monthly: "每月", weekly: "每週", daily: "每日", cancel: "取消訂單", median: "中位數", worst: "最差排名", each_fold: "每個訓練窗重新研究", equal: "等權", exclude: "排除缺值", next_available: "下一個可成交日",
    open: "開盤價", close: "收盤價", skip: "略過", forward_fill: "沿用前值", cash: "保留現金",
    stock: "股票", etf: "ETF", global: "全體股票", target_weight: "目標權重",
    partial: "部分完成", complete: "完整", every_fold: "每個訓練窗重新研究",
    plateau_medoid: "連續候選區域中心點", cash_hold: "無候選時持有現金" };
  if (Array.isArray(value)) return value.map(researchValue).join("、") || "—";
  if (typeof value === "boolean") return value ? "是" : "否";
  return labels[value] || value || (value === 0 ? 0 : "—");
}

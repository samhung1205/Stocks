/* =====================================================================
   ECharts 主題 v3（參考實作）
   ---------------------------------------------------------------------
   用來取代 web/js/common.js 內的 CHART_THEME / baseOption / axisStyle。
   重點：
   1. 仍然「只讀 CSS token」，圖表不另存一份色票（沿用專案既有原則）。
   2. CHART_THEME 保留原本的鍵名（UP、DOWN、ACCENT、MUTED、TEXT、PANEL2、BORDER、WARN），
      現有 stock.js / charts.js / finance.js 等不需改呼叫方式；另新增 MA、GRID、SYSTEM、MINE。
   3. 切換亮／暗主題時呼叫 refreshChartTheme()：就地更新 CHART_THEME，
      再發出 "themechange" 事件，讓各頁重繪已存在的圖表。
   ===================================================================== */

function cssVar(name, fallback = "") {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

const CHART_THEME = {};

function refreshChartTheme() {
  Object.assign(CHART_THEME, {
    backgroundColor: "transparent",
    UP: cssVar("--price-up", "#C62828"),
    DOWN: cssVar("--price-down", "#17803D"),
    ACCENT: cssVar("--system", "#1F5FA8"),      // 既有鍵：主要資料線（系統證據）
    SYSTEM: cssVar("--system", "#1F5FA8"),
    MINE: cssVar("--mine", "#B83C0A"),          // 我的進場價、停損線、目標價等「我的」標記
    WARN: cssVar("--status-caution", "#B83C0A"),
    MUTED: cssVar("--ink-2", "#5B6472"),
    TEXT: cssVar("--ink", "#111827"),
    PANEL2: cssVar("--surface-2", "#F4F6F9"),
    BORDER: cssVar("--line", "#E4E8EE"),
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

/* 玻璃游標提示：ECharts 預設 HTML tooltip，可用 extraCssText 加上模糊與圓角。 */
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
      label: { backgroundColor: CHART_THEME.TEXT, color: CHART_THEME.PANEL2, fontFamily: CHART_THEME.FONT_MONO },
    },
    ...extra,
  };
}

function baseOption(extra = {}) {
  return {
    backgroundColor: "transparent",
    textStyle: { color: CHART_THEME.MUTED, fontFamily: CHART_THEME.FONT_SANS },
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
    splitLine: { lineStyle: { color: CHART_THEME.GRID, type: [2, 4] } },   // 虛線格線
  };
}

/* ---------- 常用系列樣式 ---------- */

/* K 線：台股紅漲綠跌；ECharts 的 color 是「收 > 開」 */
function candleStyle() {
  return { color: CHART_THEME.UP, color0: CHART_THEME.DOWN, borderColor: CHART_THEME.UP, borderColor0: CHART_THEME.DOWN };
}

/* 均線：MA20 / 60 / 120 / 240 依序取色 */
function maSeries(name, data, index) {
  return { name, type: "line", data, showSymbol: false, smooth: false, connectNulls: false,
    lineStyle: { width: 1.2, color: CHART_THEME.MA[index] }, itemStyle: { color: CHART_THEME.MA[index] } };
}

/* 成交量柱：依當日漲跌上色、半透明 */
function volumeItemStyle(isUp) {
  return { color: isUp ? CHART_THEME.UP : CHART_THEME.DOWN, opacity: 0.45 };
}

/* 面積線：加權指數、淨值曲線。只有很淡的漸層，不要整片色塊。 */
function areaLine(name, data, color = CHART_THEME.SYSTEM) {
  return {
    name, type: "line", data, showSymbol: false, lineStyle: { width: 2, color }, itemStyle: { color },
    areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
      { offset: 0, color: hexToRgba(color, 0.18) }, { offset: 1, color: hexToRgba(color, 0) }]) },
  };
}

/* 最新價虛線標記（K 線右側價格標籤） */
function lastPriceMarkLine(value, isUp) {
  const c = isUp ? CHART_THEME.UP : CHART_THEME.DOWN;
  return { symbol: "none", silent: true, lineStyle: { color: c, type: [3, 4] },
    label: { position: "end", color: "#fff", backgroundColor: c, padding: [2, 6], fontFamily: CHART_THEME.FONT_MONO, formatter: String(value) },
    data: [{ yAxis: value }] };
}

function hexToRgba(hex, a) {
  if (!hex.startsWith("#")) return hex;
  const h = hex.length === 4 ? hex.slice(1).split("").map(c => c + c).join("") : hex.slice(1);
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* 各頁的重繪掛鉤範例：
   document.addEventListener("themechange", () => { if (lastRows) renderKline(lastRows); });
   既有 makeChart() 已處理 resize，不需改。 */

# 交給 Claude Code 的步驟與 Prompt

## 開始前（只做一次）

1. **確認本機程式碼是最新版。** GitHub 上 `samhung1205/Stocks` 最後一次 push 是 2026-11-03。如果線上網站之後還有改動，請先在本機拉到最新、或先 commit 這些改動，再開始。
2. **開新分支**，改版做壞時可以整個丟掉：
   ```bash
   git switch -c ui-redesign-v3
   ```
3. **把這個資料夾放進 repo**：解壓縮後放到 `docs/design/redesign-2026-11/`，裡面應該有：
   `DESIGN_SYSTEM.md`、`tokens.css`、`components.css`、`chart-theme.js`、`shell-reference.html`、`PROMPTS.md`。
4. **（強烈建議）放截圖**：把設計畫布「最終版」的 13 張畫板匯出成 PNG（用畫布的匯出功能或直接截圖），放到 `docs/design/redesign-2026-11/screens/`，檔名例如 `01-dashboard.png`、`02-stock.png`… Claude Code 讀得到圖片，對照截圖做會準很多。
5. 可以先用瀏覽器直接打開 `shell-reference.html`，看外框與元件的實際樣子。
6. 在 repo 根目錄啟動 Claude Code。

## 怎麼下指令

- **一次一個階段**，照 Phase 0 → 7 的順序。每個階段結束後自己開 `http://localhost:8787` 看過（啟動指令見 README：`STOCKS_COOKIE_SECURE=0 uv run uvicorn app.main:app --port 8787`），滿意了再進下一階段。
- **Phase 0 用 Plan mode**（在 Claude Code 按 Shift+Tab 切到 plan mode），先看計畫，有疑問先回答它，再讓它動手。
- 想 commit 時明確說「幫我 commit 這個階段」；沒說它就不該 commit（AGENTS.md 也規定了 Git 署名規則）。
- 看到不對的地方，直接說「哪一頁、哪個區塊、哪裡不對」，最好附截圖。例如：「個股頁右欄『系統評分』的進度條在暗色主題看不到，請修正」。
- **紅線**：如果 Claude Code 想改 `app/access.py`、資料庫、API、研究計算或測試的預期值，請它先停下來說明原因。這次改版只改 `web/` 底下的外觀。

---

## Phase 0｜讀資料、提計畫（Plan mode）

```
這次要做網站介面改版：只改外觀與版面，不改資料欄位、API、資料庫與研究邏輯。

請先完整閱讀：
1. AGENTS.md
2. docs/design/redesign-2026-11/DESIGN_SYSTEM.md（這是唯一的設計規格）
3. 同資料夾的 tokens.css、components.css、chart-theme.js、shell-reference.html（規格的程式碼版本，供參考，不是要直接新增進專案的檔案）
4. docs/design/redesign-2026-11/screens/ 內的所有截圖（如果有）
5. web/ 下所有 HTML、web/css/app.css、web/css/account.css、web/js/common.js，以及各頁的 JS

先不要修改任何檔案。請給我一份實作計畫：
- 依 DESIGN_SYSTEM.md 第 9 節的限制，說明 tokens、元件樣式、圖表主題各要併入哪個既有檔案，哪些既有 class 會被改寫。
- 逐頁列出會「搬動」的 DOM 區塊，並確認 JS 依賴的 id、data-*、aria 屬性不受影響（只能搬動，不能改名或刪除；若非改不可，說明原因與要同步改的 JS）。
- 依 PROMPTS.md 的 Phase 1–7 分階段，列出每階段會改的檔案，以及我該怎麼目視驗收。
- 列出任何與 AGENTS.md 衝突、規格不清楚、或需要我決定的地方。
```

## Phase 1｜Token、字體、基礎樣式

```
執行 Phase 1：設計 token 與基礎樣式（DESIGN_SYSTEM.md 第 2 節）。

- 用 docs/design/redesign-2026-11/tokens.css 的內容取代 web/css/app.css 開頭的 :root 區塊，保留所有既有變數名稱。暗色主題（data-theme="dark" 與 prefers-color-scheme）和不支援 backdrop-filter 時的退回都要一起加入。
- 字體採 DESIGN_SYSTEM.md 2.2 的方案 A（Google Fonts），在每個 web/*.html 的 <head> 加入連結。
- 參考 components.css，改寫 app.css 既有的基礎樣式：body、h1、h2、.card（無陰影、圓角 10）、按鈕、輸入框、下拉選單、表格、.muted、數字等寬。不要新增 CSS 檔（登入頁只能匿名讀取 app.css）。
- 這個階段先不動導覽列和頁面結構。

完成後告訴我：改了什麼、我該打開哪幾頁檢查，以及 --r-sm/--r-md/--r-lg 數值變大後需要留意的位置。
```

## Phase 2｜全站外框：側欄、玻璃頂部列、⌘K 指令面板

```
執行 Phase 2：全站外框（DESIGN_SYSTEM.md 第 3 節，對照 shell-reference.html 與截圖）。

- 改寫 web/js/common.js 的 renderNav()：產生 .app-shell、左側導覽欄、玻璃頂部列，並把頁面原本的 <main> 等內容移入 .app-content。NAV_GROUPS 仍然是唯一的導覽來源；目前頁的判斷（含 strategy.html 的 optimization／walkforward、stock.html）沿用現有邏輯。
- 把現有 #global-search 的搜尋邏輯與無障礙語意整套搬進 ⌘K 指令面板：⌘K／Ctrl+K 開啟、方向鍵、Enter、Esc 關閉、關閉後焦點回到原處、live region 保留。「指令」區（設為等買點／研究中／持有中、寫買進前八句話）只在現有 API 已支援時才做；不支援就先只做股票搜尋，並告訴我。
- 資料狀態指示器移到側欄底部（.freshness-chip）；#stale-banner 在頁面內的提醒規則完全不變。
- 帳號選單沿用 renderAccountMenu() 的權限判斷。加入主題切換與側欄收合，偏好存在 localStorage（stocks.ui.theme、stocks.ui.sidebar），只存 UI 偏好。
- 個股頁：側欄下方加「觀察名單」迷你清單，並移除個股頁原本的左側觀察名單欄。
- 螢幕 ≤ 900px 時側欄改成抽屜。登入頁不套外框。

完成後跑 tests/test_accounts.py，並告訴我怎麼用鍵盤檢查側欄、指令面板與抽屜。
```

## Phase 3｜圖表主題

```
執行 Phase 3：ECharts 圖表主題（DESIGN_SYSTEM.md 第 5 節）。

- 以 docs/design/redesign-2026-11/chart-theme.js 為參考，替換 common.js 的 cssVar、CHART_THEME、baseOption、axisStyle，保留 CHART_THEME 的既有鍵名。
- 更新 stock.js、charts.js、finance.js 等所有圖表：K 線紅漲綠跌、均線配色、成交量半透明、最新價虛線標記、面積線淡漸層、玻璃游標提示、虛線格線。
- 切換主題時呼叫 refreshChartTheme()，各頁監聽 themechange 重繪目前顯示的圖表。
- 不改任何資料計算與摘要文字；各圖表的「查看完整數值」表格全部保留。
```

## Phase 4｜市場研究：儀表板、個股、篩選器、觀察名單

```
執行 Phase 4：市場研究頁面（DESIGN_SYSTEM.md 6.1–6.4，對照 screens/ 截圖）。

- 逐頁照規格調整版面。只搬動 DOM，不改名或刪除 JS 依賴的 id、data-*；如果非改不可，在同一變更內同步更新 JS，並告訴我。
- 原有的資料欄位、圖表、文字摘要、完整數值表都要保留。
- 個股頁的「基本面快照」只能用頁面已載入的資料，不新增 API；圖表分頁不加 § 編號；右欄「我的判斷」照 6.2 的三層結構。
- 觀察名單三張表合併成一張，用分組列區隔。

完成後列出每頁改了什麼，以及哪些規格沒做到、原因是什麼。
```

## Phase 5｜策略研究：實驗室、回測、參數穩健性、樣本外驗證、投資組合

```
執行 Phase 5：策略研究頁面（DESIGN_SYSTEM.md 6.5–6.11）。

- strategy.html 的各種模式（列表、建立／編輯、回測結果、optimization 列表與結果、walkforward 列表與結果）和 portfolio.html 照規格調整。
- 研究語意不能變：樣本內／樣本外的提示、獨立 fold 與縫合 OOS 分開呈現、不以績效排名、no_candidate 是有效結果。這些文字與標示只能改樣式，不能刪除或弱化。
- 參數穩健性列表依模板分組、樣本外驗證的 fold 時間線、投資組合的主從式版面，都只用現有資料。
- 未儲存保護（protectUnsaved）維持原樣。

完成後列出每頁改了什麼，以及沒做到的項目。
```

## Phase 6｜個人決策與其他頁：交易日誌、財務規劃、帳號、維護、登入

```
執行 Phase 6：DESIGN_SYSTEM.md 6.12–6.14。

- 交易日誌：七段改成可展開段落、加入參考部位計算列（只顯示公式結果，不改後端）、紀錄四張表改成分頁。草稿仍只在頁面記憶體，未儲存保護不變。
- 財務規劃：輸入步驟手風琴、結果目錄、卡片化；不改任何試算邏輯。
- account.html、maintenance.html 套外框與元件樣式；login.html 不套側欄，只改成置中卡片的新樣式，而且仍只引用 app.css、account.css、account.js。

完成後跑 tests/test_accounts.py。
```

## Phase 7｜總檢查

```
執行 Phase 7：依 DESIGN_SYSTEM.md 第 8 節的驗收清單逐項檢查，並修正發現的問題。

- 亮色、暗色兩個主題，每一頁都檢查一次。
- 寬度 1440、1024、390 各看一次（側欄、抽屜、表格橫向捲動）。
- 鍵盤：側欄、⌘K、分頁、展開、抽屜。
- 對比：12px 灰字在兩個主題都要 ≥ 4.5:1。
- 依 AGENTS.md 的 Definition of Done 跑相關測試。

最後給我一份清單：通過的項目、修了哪些問題、還剩什麼需要我決定。
```

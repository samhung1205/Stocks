# Railway 部署紀錄

更新至 2026-12-20。最新部署見下方月營收解析紀錄，歷史設定與用量以各次驗證日期為準。

正式網址：[台股研究平台登入](https://stocks-production-eeb3.up.railway.app/login.html)。原擁有人使用既有帳密登入管理員，朋友由管理員邀請，各自私人資料隔離，沒有公開註冊。

## 2026-12-20 月營收解析與記憶體

- 台北時間 22:25，Stocks production 的 `stocks` 由 `b9158308-86cb-4402-95d9-32095a48ebd0` 換為 `b11ee9af-f357-4b7c-84cd-31ca2af59f95`，Railway SUCCESS。沿用原 volume、資料庫、來源、排程和帳號設定。只改 MOPS 解析程序，回退可重新部署前版程式，不需還原資料庫。
- 隔離 SQLite 副本依開發文件跑 522 項測試通過。2026-11 上市及上櫃官方頁面新舊解析 1,874 筆全欄一致。無外網 Linux 容器驗證 dashboard、月營收 API、排程註冊、寫入後再啟動、筆數與 quick_check。日更新另以副本資料重播。
- 正式環境健康檢查及登入頁 200，匿名私人頁 303，大盤、資料狀態、月營收 API 401。三組排程啟動，啟動補檢回報 12/18 already_fresh。未登入正式私人頁，SSH 無登錄金鑰，未直接核對正式工作佇列或資料表。下次例行更新需另查日誌。
- Railway 原始 GB × 1,000 換算 MB。部署前 24 小時均值 229.88 MB、7 日均值 247.39 MB。部署前即時 227.54 MB，22:26:30 新版即時 158.99 MB。重啟及負載會影響讀值，不能據此確認整期達標。

## 已完成（初始部署）

- Railway Hobby 私人工作區已建立；工作區名稱不收錄於版控文件。
- 已建立私人專案 Stocks，production 環境及 `stocks` 服務。官方 CLI 已完成授權與連結。
- 工作區 Compute 硬上限 US$10、提醒 US$8，已在 Usage 頁儲存並確認。這是用量限制，不代表整張帳單固定 US$10；Agent、方案費及帳單抵扣依 Railway 規則。
- `Dockerfile`、`.dockerignore`、`.railwayignore`、`scripts/start-railway.sh` 已準備；Python 3.12，依 `uv.lock` 安裝，一個 Uvicorn worker。
- 本機 `.railway/railway.ts`（含特定環境設定，不上傳 GitHub）使用官方 SDK 3.12.0：新加坡、一個 replica、不休眠、2 GiB 記憶體／1 vCPU 上限、5,000 MB 持久磁碟、`/api/health`。設定已套用，`stocks-data` 已掛載 `/data`。
- 初次部署 已完成雲端 build、push 與健康檢查。匯入期間以 `STOCKS_IMPORT_MODE=1` 僅執行 `scripts/railway-import-server.py`；核對完成後已切換為正常應用。後續正式部署 為 SUCCESS，正式 HTTPS 網址已建立。
- 整站 HTTP Basic 登入保護已加入；未設定完整帳密時拒絕存取。健康檢查不透露個人資料。
- SQLite backup API 的一致性快照已通過 `PRAGMA integrity_check`：636,481,536 bytes。快照包含已提交 WAL 資料，不含舊備份。
- 本次快照保存在本機暫存目錄，是暫存搬移用檔；原始 `data/stocks.db` 保留。已上傳到持久磁碟 `/stocks.db`（容器 `/data/stocks.db`），沒有覆蓋既有檔案。
- 使用者已明確授權公開金鑰登錄，部署用公開金鑰已登錄到私人工作區；私鑰未上傳。一般 CLI SSH 需以 `-i` 指定這把已授權金鑰。
- 遠端 SHA-256 與本機快照相同；實際檔案指紋保留於本機。遠端 `PRAGMA integrity_check` 為 `ok`。
- 已關閉匯入模式，正式應用 `/api/health` 回傳 200／`status: ok`。啟用 `ENABLE_SCHEDULER=1`、`AUTO_REFRESH_ENABLED=1`，並設定 `TZ` 與 `AUTO_REFRESH_TIMEZONE` 為 `Asia/Taipei`；新容器中實際建立的 CronTrigger 時區也是 `Asia/Taipei`。
- 使用者已自行新增兩個登入變數；原先因為 2 項設定尚未 Deploy，執行中容器仍回傳 503。已在 Railway 套用變更，現在兩個名稱皆存在，未登入請求回傳 401。代理未讀取帳密值。

## 驗證結果

- `tests/test_private_access.py`：5 項通過。
- `tests/test_data_freshness.py`：48 項通過。
- `compileall app tests scripts` 及 `git diff --check` 通過。
- 在正式快照的另一份 SQLite backup 上執行 lifespan：GET／HEAD `/api/health` 回傳 200；缺少帳密時首頁、財務 API、API 文件回傳 503。
- 使用只存於記憶體的測試帳密：首頁、ECharts、市場 dashboard、OpenAPI 回傳 200；未登入回傳 401；回應禁止快取。
- 缺少或無效 SQLite 檔時，雲端 startup 在 migration 前拒絕啟動，不會建立空白資料庫。
- 遠端 build、資料上傳、重啟保存及官方資料來源連線驗證已完成。
- 公開 HTTPS 實測：GET／HEAD `/api/health` 回傳 200，GET 回應 `status: ok`；首頁、API 文件、管理 freshness API、ECharts 未登入均回傳 401 並帶 Basic challenge；POST `/api/health` 也回傳 401。所有這些回應帶 `Cache-Control: no-store`。TLS 驗證正常，未停用憑證檢查。
- 最後一次 `railway config plan` 沒有變數、網域新增／刪除，也沒有 destroy；僅再次列出 Railway 讀回 null 的 restartPolicyType／sleepApplication 預設差異，未為此重複 apply。
- 自動瀏覽器開啟正式頁面收到 `ERR_BLOCKED_BY_CLIENT`，未繞過瀏覽器阻擋；已提供連結讓使用者自行登入。使用者於 2026-10-06 回覆「登入成功且使用正常」，完成使用者端登入與使用確認。
- 遠端搬移前後核對：stocks 3,202、daily_quotes 2,476,523、valuations 1,582,700、strategy_versions 11、walkforward_jobs 7、strategy_portfolio_versions 1,155、portfolio_research_runs 660、finance_targets 26。匯入時行情最新日期 2026-09-24。
- 中斷後官方 CLI 連線已恢復；匯入容器觀測記憶體約 17 MB、CPU < 0.01 vCPU。這不是正式研究工作負載的用量。
- 重新部署後 strategy_versions 11、strategy_portfolio_versions 1,155、portfolio_research_runs 660、finance_targets 26 保持不變。自動啟動補資料已將行情增加至 2,481,370 筆、最新 2026-10-02；法人與大盤摘要也推進到 2026-10-02。
- 2026-10-05 部署驗證時自動更新為 `partial`：交易日曆核對出 2026-09-29、2026-09-30 缺漏；部署驗證使用既有上鎖、有限重試流程再執行一次，回傳 days_filled 0、days_skipped 2，仍未補齊。沒有放寬完成判定或標記為 fresh。當時估值最新日期為 2026-09-24；既有多日 backfill 不抓估值。當時研究 benchmark 為 2026-09-18，明確不由 daily auto-refresh 更新。2026-10-06 僅記錄使用者登入確認，未重新核對行情更新狀態。
- 正式應用補資料後觀測：記憶體約 410 MB（10 分鐘最大 460 MB）、CPU 最大 0.13 vCPU、磁碟約 761 MB（15%）。這不代表長時間最佳化／Walk Forward 的最大負載已驗證。

## 2026-10-12 前端介面更新部署

- 部署內容：commit `b0584f0`（前端介面更新）。只改 `web/` 下的 HTML／CSS／JS，沒有改 Python、資料庫結構、API 或 Railway 設定與變數。
- 變更範圍：導覽選單（滑鼠移開、點擊外部、Esc 可關閉；箭頭置中）、K 線圖不再攔截頁面滾輪、篩選器條件與排序寫入網址、個股頁結論列、失敗訊息常駐顯示，以及策略研究頁（策略實驗室、參數穩健性、樣本外驗證、策略投資組合）的用語中文化。
- 部署方式：這台機器未安裝 Railway CLI，改以 `npx @railway/cli`（5.64.2）沿用既有授權與專案連結執行 `railway up --service stocks`；沒有執行 `railway config apply`。
- 結果：部署 `141875ad` 為 SUCCESS（2026-10-12 16:19，台北時間），健康檢查通過。
- 公開 HTTPS 實測：GET `/api/health` 回傳 200／`status: ok`；未登入開首頁回傳 401。
- 未驗證：代理沒有帳密，登入後的頁面未實際檢視；資料表筆數與 `/api/admin/data-freshness` 這次也沒有重新核對。
- 重新部署會重啟服務；當時若有執行中的回測或研究工作會被標記為失敗，需由使用者續跑。這次沒有確認部署當下是否有工作在執行。
- 本次沒有新增自動化測試：變更不涉及 Python，現有測試也不涵蓋前端；前端在本機瀏覽器逐頁檢查過。

## 2026-10-14 邀請制帳號與資料遷移部署

- 使用者授權保留原帳號並部署、commit／push。程式 commit `83960d5`，完整隔離 DB 套件 468 項通過（其中帳號測試 26 項）；compileall／JS 語法／diff 檢查通過。Docker build 明確包含 accounts.py／backup_sqlite.py，修正 `.dockerignore` 的 allowlist。
- 遷移前確認雲端 Backtest／Optimization／Walk Forward／Portfolio 沒有 queued/running；先部署 health-only 維護版 `9ce52247`，health=`importing`、私人頁拒絕存取，app/jobs 不執行，再進行 DB 操作。
- 本機先備份為 `data/backups/before-accounts-20261014-182622-845606.db`（645,578,752 bytes）；雲端先備份為 `/data/backups/pre-accounts-20261014-cloud.db`（642,273,280 bytes），operator CLI 另建 `/data/backups/before-accounts-20261014-183217-225727.db`。所有備份使用 SQLite backup API 並通過 integrity_check。
- 雲端備份已透過 SSH gzip 串流下載，本機保留 `data/backups/pre-accounts-20261014-cloud.db` 及壓縮副本；解壓後與遠端 SHA-256 相同、大小相同、integrity_check=ok。中斷的一般下載 partial 已清除；備份均不入 Git 或部署映像。
- 本機與雲端各自遷移為 schema v7；兩者的 24 張私人表原有欄位／內容指紋在遷移前後一致，舊資料根表全部歸 id=1。兩份資料庫互不覆蓋，之後的資料與密碼變更也不自動同步。
- 使用 operator-only `init --from-basic-env` 保留原帳密，直接 Argon2id 雜湊轉入管理員，不列印帳密、不寫入本機 `.env` 或 Git；沒有真實朋友帳號。既有短密碼只允許這次轉入，後續新密碼要求仍為 12–128 字元。
- 解除維護：`STOCKS_IMPORT_MODE=0`、`STOCKS_AUTH_MODE=accounts`。正式部署 `17331cbf-d4bc-4246-89e3-295953a09bd0` 於 2026-10-14 18:35（台北時間）SUCCESS，app startup／scheduler 正常。保留既有 `/data`、單 replica/worker 與 Taiwan TZ，未執行 config apply 或新增資源。
- 正式 HTTPS 驗收通過：原帳密登入 200，me 為 id=1/admin；帳號頁、管理員帳號列表、Planner、持股、策略及 Portfolio 讀取 200。匿名 me 401、帳號頁 303 至登入頁；Secure/HttpOnly/SameSite=Lax cookies；缺 CSRF logout 403，正確 logout 200，撤銷後 me 401。TLS 未放寬。沒有列印任何私人頁面的回應內容。
- 本機服務已在 loopback 8787 啟動，使用相同原帳密完成同一組登入／讀取／CSRF／登出檢查。本機 HTTP 的非 Secure cookie 僅限此 loopback 開發設定，Railway 固定 Secure。
- 本次沒有送出真實邀請、變更朋友權限或執行正式還原演練。成員禁止管理與 A/B 資料隔離由隔離 DB 測試驗證；資料 freshness 完整性仍依當下回應與研究契約核對，不能從帳號部署成功推定。

## 2026-10-23 UI 改善與日誌研究助手部署

- 程式 commit `1db91e7`：日誌本機證據草稿、原計畫回看、個股證據與圖表表格、各頁易用性改善。`app/db/tables.py` 與 `app/db/migrations.py` 均無變更；日誌使用原有欄位，故沒有執行資料庫遷移或修改正式私人資料。
- 在本機資料庫的 SQLite backup API 隔離副本上執行完整 `unittest`，480 項全數通過；Python `compileall`、改動的 JS 語法與 `git diff --check` 通過。先前空白隔離 DB 因既有 Walk Forward API 測試需要交易日曆而有一項錯誤，改用文件規定的隔離 fixture 副本後通過，未將測試寫入日常 DB。
- 部署前只讀核對正式 DB：schema v7、`PRAGMA quick_check=ok`，Backtest／Optimization／Walk Forward／Portfolio 均無 queued/running 工作。以 `scripts/backup_sqlite.py` 建立 `/data/backups/pre-ui-release-20261023.db`（645,345,280 bytes，`integrity_check=ok`）；既有工作區 SSH 公鑰已登錄，無需新增金鑰。
- 壓縮副本也已下載到本機忽略版控的 `data/backups/pre-ui-release-20261023-cloud.db.gz`；`gzip -t` 通過，解壓資料的 SHA-256 與遠端原始快照完全相同。Railway volume SFTP 曾逾時，改用既有 SSH 連線傳輸完成。
- 沿用現有 CLI 來源、volume 與環境設定，`railway up --service stocks --environment production` 部署 `8307de34-7e7b-42b6-afc5-90b9a0ded530`，Railway 顯示 SUCCESS 且健康檢查通過。新容器啟動、排程器啟動；startup catch-up 當時回報 `already_fresh`，這不等於獨立核實所有行情與研究資料完整。
- 部署後遠端再次確認 schema v7、`quick_check=ok`、備份仍存在、四類研究工作無 queued/running；`STOCKS_IMPORT_MODE=0`、`STOCKS_AUTH_MODE=accounts`，`TZ`／`AUTO_REFRESH_TIMEZONE` 都是 `Asia/Taipei`。公開 HTTPS `/api/health` 為 200／`status: ok`、登入頁 200；未登入私人 HTML 轉至登入頁（303）、日誌與 Planner API 回 401。
- 當次只讀最新日期：`daily_quotes` 2026-10-22、`valuations` 2026-10-21、`benchmark_series` 2026-09-18；交易日曆已排到 2026-12-31。`MAX(date)` 只說明最近一筆日期，不證明期間每個交易日都完整；估值及研究基準仍需分別檢查與維護。
- 未持有使用者帳密，本次未重新執行登入後的真實資料操作與瀏覽器驗收。行情完整性仍應看登入後的資料狀態及獨立研究基準欄位。

## 2026-10-30 資料核對、精簡狀態與修復

- 使用者授權本批 commit／push、部署及先備份再修復。程式 `62a8b92` 已推送 main；部署 `1711d871-09f4-44a7-b048-533caf01bb1d` 為 SUCCESS，正式容器本次 11 個 app/web 檔案指紋符合該 commit。
- 備份 `/data/backups/pre-freshness-20261030.db` 為 648,056,832 bytes，SQLite backup API 與完整性檢查通過；本機忽略版控的 `data/backups/pre-freshness-20261030-cloud.db.gz` 解壓指紋與遠端一致。部署前無 queued/running 研究或歷史回補；部署後 schema v7、quick_check=ok。
- 原帳密 HTTPS 登入、admin 身分、新首頁／JS 及登出撤銷均通過；匿名市場 API 401。帳號記錄、主要擁有人 24 張私人表筆數及 12 張保存內容指紋與備份一致。未進行 schema 遷移、私人研究重算或朋友帳號操作。
- 自動修復已用官方證據修正 10/23 休市日及近期法人缺漏。待共用鎖釋放後，近 30 天手動修復 completed、7 日補寫／12 日略過／無錯誤。獨立 benchmark 工作 completed、24 筆，TAIEX_TR 已補至 10/29。
- 修復後獨立唯讀核對 10/1～10/30 的 19 個交易日：行情／法人逐市場均達有效筆數門檻，摘要核心欄位存在；缺漏日期清單皆為空。
- 最終登入核對為 fresh/idle：行情、法人及摘要至 10/30；估值維持實際 10/29 日期並揭露一交易日發布落差。自動更新、排程、台北時區與 16 次／240 分鐘上限均由實際容器確認。單 worker/replica、既有 volume、不休眠與環境變數保持既有設定。
- 495 項隔離 DB 測試與桌面／平板／手機合成畫面驗證見 [完整紀錄](history/freshness-repair-ui-2026-10-30.md)。正式驗證為 HTTPS/API 與容器資料核對，未擷取私人畫面的瀏覽器截圖。

## 2026-10-31 首頁觀察名單速覽

- 使用者授權本次 commit／push 及部署，程式 `573b36e` 已推送 main。Railway 部署 `266714ab-ef56-4a49-bd2b-6223eb0af4c3` 為 SUCCESS；前端改為桌面等高、每頁 4 檔、決策階段與產業主題交叉篩選，手機維持分頁與上下布局。
- 部署前四類研究與歷史回補均無 queued/running。沿用既有 service、volume、單 worker/replica 及環境設定；此批沒有 Python、API 或 schema 變更，也沒有操作資料修復。
- 正式 HTTPS：health 200/ok；匿名 watchlist 401；原帳密登入與 admin 身分 200；首頁、CSS、新速覽 JS 回應指紋符合提交；名單讀取 200；登出後 me 401。未輸出私人名單內容或擷取正式私人畫面。
- 39 項本機合成資料瀏覽器檢查、600 檔壓力版面及四種寬度驗證見 [交付紀錄](history/dashboard-watch-preview-2026-10-31.md)。這次未重新核對市場資料完整性，勿把前端部署成功當成新的 freshness 證據。
- 同日警訊敘述排版跟進：`3854a27` 已推送，部署 `a8adbd97-f0fe-467d-b1df-5cf7ac7eb9b3` 為 SUCCESS。警訊文字靠左、同列頂端對齊、列表行距／縮排一致，手機警訊不被固定股票欄遮住。15 項本機瀏覽器確認通過；正式 HTML/CSS 指紋、原帳密登入、名單讀取與登出驗證通過。僅 HTML/CSS，沒有變更警訊計算或私人資料。

## 2026-12-01 介面改版 v3

- 程式為 `main` 合併 commit `19b2121`（PR #1，內含 `12ddaa9`、`23e308b`）：只改 `web/` 外觀與版面及文件；`app/`、`tests/`、資料庫 schema 與 API 均無變更，故沒有執行資料庫遷移，也未事先建立正式 DB 備份。
- 驗證依 [UI 改善紀錄](UI_IMPROVEMENTS.md) 的 v3 一節：本機 `tests.test_accounts` 27 項通過；空白隔離 DB 的完整套件剩既有 Walk Forward API 測試一項錯誤（需要交易日曆），與本次前端變更無關。
- 沿用既有 CLI 來源、volume 與環境設定，`railway up --service stocks --environment production` 部署 `b722d0f7-de47-4f62-9a38-5d8063f7f136`，Railway 顯示 SUCCESS。啟動紀錄：application startup complete、scheduler started；startup catch-up 回報 `already_fresh`（目標 2026-11-30），這不等於獨立核實所有資料完整。
- 部署後公開 HTTPS：`/api/health` 200、登入頁 200 且為新版置中卡片、`/css/app.css` 200 且為新版；未登入私人 HTML 轉至登入頁（303）。
- **未做**：部署前沒有核對正式 DB 是否有 queued/running 的研究工作；部署後也未能讀取正式 DB（本次未取得 Railway SSH 權限）。若重啟時有工作在跑，啟動時的 `recover_interrupted()` 會把它標為 failed（可續跑的類型可在介面續跑）。登入後的瀏覽器驗收由使用者進行。
- 同日 13:21（台北時間）再部署 `f4861e85-3589-4629-bda0-d32329f46831`（SUCCESS），程式為分支 `ui-v3-polish` commit `ec5144b`，部署時尚未合併到 `main`：登入卡片放大、側欄字級加大且資料狀態維持一行、內容區放寬到 1600px，同樣只改 `web/` 樣式。部署後 `/api/health` 200、登入頁 200、未登入私人 HTML 303，正式 `app.css`／`account.css` 為新版；啟動紀錄正常，catch-up `already_fresh`。部署前同樣未能核對正式 DB 的 queued/running 研究工作。
- 部署清單另有一筆 2026-11-03 18:12（台北時間）的部署 `2ce0193c-8b04-4cd5-8d88-d79d9c7e1d47`，本文件先前未記錄，內容未核對。

## 2026-12-01 個股控制與受保護研究清理

- 來源：`ui-v3-polish` commit `1ee913e`，已推送 GitHub。個股評分摘要保持單行，日期與右側操作同列；決策控制與重整在桌面為 34px，選單寬度依文字自適應，coarse-pointer 裝置保留 44px；帳號輸入欄位內距加大。策略／組合新增已封存項目的顯式永久刪除，受 owner、活動工作、研究與 Planner 引用、名稱／預覽確認保護。計算／OOS/freeze 契約及 schema v7 不變。
- 本批完整隔離 DB 測試 512 項通過；最後尺寸跟進的 23 項瀏覽器檢查通過（前兩輪流程／版面另有 33／34 項記錄）。compileall、JS 語法與 diff 檢查通過，詳見 [交付紀錄](history/stock-controls-research-retention-2026-12-01.md)。
- 部署前兩次 operator 唯讀核對：Backtest、Optimization、Walk Forward、Portfolio、歷史回補均無 queued/running。以 SQLite backup API 建立一致備份，integrity_check 通過；壓縮與解壓串流雜湊相符，保留 `/data/backups/pre-research-retention-20261201.db.gz`（224,752,847 bytes，原始 665,591,808 bytes）。只清除本次新建且已驗證的未壓縮暫存副本，未清除舊備份或使用者資料；SHA-256 見交付紀錄。
- 沿用既有 `stocks`／`production`、單 replica/worker、`/data` 與環境設定，未執行 IaC config apply。部署 **`5cb81e90-766e-48ca-9a95-1b54082be7b5`** 為 **SUCCESS**（建立時間 2026-12-01 15:02 台北時間），application startup complete、scheduler started。
- 正式 HTTPS：health 200；未登入 watchlist API 401、個股頁 303；原帳密登入 200／admin；策略及組合 `deletion-preview` 200，回傳 `research-retention/1`；登出 200，再讀 me 為 401。9 個 HTML/CSS/JS 的 HTTP 指紋及 7 個 app 檔案指紋與來源一致。
- 部署後 schema v7、quick_check=ok，24 個私人 root/descendant 表的筆數摘要與部署前一致，壓縮備份仍存在。未呼叫正式 permanent-delete、未建立真實邀請或修改帳號／角色。本次未獨立重查行情資料完整性，不以部署成功推定 freshness。

## 2026-12-01 日誌帳戶風控、紀律檢查與儀表板區間（schema v8）

- 來源：`ui-v3-polish` commit `d8090cc`，已推送 GitHub。新增 migration v8（`trade_plans.account_capital`／`risk_pct`，可為 NULL、不回填）、`/api/journal/risk`、`/api/journal/discipline`、儀表板 `?sessions=` 與缺漏交易日揭露。隔離 DB 完整套件 519 項通過（`STOCKS_AUTH_MODE=basic`）。
- 部署前 operator 唯讀核對：schema v7、quick_check=ok；Backtest、Optimization、Walk Forward、Portfolio、歷史回補均無 queued/running；volume 可用約 0.91 GB。SSH 使用既有工作區金鑰 `stocks-deploy`，未新增金鑰。
- 以 SQLite backup API 建立 `/data/backups/pre-journal-risk-v8-20261201.db`（666,165,248 bytes），integrity_check=ok；壓縮後解壓串流 SHA-256 與原始快照相同（`9b93828641dc26931b36a816983c2c30c79179c6515e8e3ec1707227b1cb6544`），保留 `.db.gz`（171,101,930 bytes）並刪除本次新建的未壓縮副本。本機忽略版控的 `data/backups/pre-journal-risk-v8-20261201-cloud.db.gz` 通過 `gzip -t`，解壓雜湊相同。
- `railway up --service stocks --environment production` 部署 **`812fa7f0-560a-4648-bcf4-d83ac002bdb6`** 為 **SUCCESS**（2026-12-01 21:16 台北時間）；application startup complete、scheduler started，catch-up 回報 `already_fresh`（目標 2026-12-01），不等於獨立核實所有資料完整。
- 部署後：schema v8、quick_check=ok、`trade_plans` 含兩個新欄位；12 個私人表筆數與部署前相同；HTTPS health 200、登入頁 200、未登入 `/api/journal/risk` 401、日誌頁 303。容器內 8 個改動檔案（前端 4、後端 4）SHA-256 與 commit 一致。本次未進行登入後的瀏覽器驗收。
- 雲端 `market_summary` 部署時為 170 筆（2026-02-03～2026-12-01），1Y／YTD 區間仍不完整；需由管理員在資料維護執行「回填歷史」400 天。本機 DB 已另行回填。

## 2026-12-02 介面 v3 調整（配色、下拉選單、財務規劃輸入區）

- 來源：PR #5 合併後的 `main`（merge commit `7f2b016`，內含 `a4f8456`）。只改前端外觀與財務規劃輸入區的顯示行為；API、DB schema（仍為 v8）、研究邏輯不變。`tests.test_accounts` 通過。
- `railway up --service stocks --environment production --ci` 部署 **`b9158308-86cb-4402-95d9-32095a48ebd0`** 為 **SUCCESS**（2026-12-02 02:10 台北時間）；沿用既有服務、單 replica/worker、`/data` 與環境設定。
- 部署後：HTTPS `/api/health` 200；公開的 `/css/app.css` 已含新配色與下拉選單規則。
- 未做：部署前未唯讀核對正式 DB 是否有 queued/running 研究工作，未建立部署前備份（本次無 migration），也未進行登入後的瀏覽器驗收。

## 2026-12-02 volume 備份整理

- 使用者授權刪除 4 個未壓縮舊備份：`pre-ui-release-20261023.db`、`pre-accounts-20261014-cloud.db`、`before-accounts-20261014-183217-225727.db`、`pre-freshness-20261030.db`。刪除前逐一比對 SHA-256，皆與已驗證的副本相同（volume 上的 `pre-ui-release-20261023.db.gz` 及本機 `data/backups/` 對應檔）；`before-accounts` 與 `pre-accounts` 位元組相同。
- volume 使用量由 3.9 GB（85%）降為 1.5 GB（32%），可用 3.1 GB；正式 DB quick_check=ok。保留 4 個壓縮備份（10/23 一個、12/01 三個）與 12/01 測試組合清理的 manifest／receipt／verification。
- 雲端 `market_summary` 依使用者決定不回填，1Y 由日常更新逐步累積；8/13～9/15 缺口在圖表摘要中揭露。

## 下一步

1. 之後依線上 `/api/admin/data-freshness`（需登入）、各資料集日期及獨立研究基準核對新交易日；不要把此次 fresh 當作所有歷史期間、所有股票都已完整的保證。9/29、9/30 已有有效收盤資料，但本次沒有重做那段所有資料集的完整性認證。
2. 為 production volume 建立持續的一致性 SQLite 備份與還原演練；目前只驗證了首次匯入與重啟保存，持久磁碟本身不等於備份。
3. 帳號模式已完成下節的遷移、部署與 HTTPS 驗收。後續由管理員邀請朋友使用各自帳號，新環境操作與復原見 [ACCOUNTS.md](ACCOUNTS.md)。

## 注意事項

- 2026-10-14 起正式版本採個別帳號隔離；原 Basic 帳密只透過 operator 轉入主要管理員，沒有公開 bootstrap。舊紀錄中的 Basic 驗證不代表現行登入方式。
- 上線後本機與 Railway 的 SQLite 是兩份獨立資料庫，不會自動雙向同步。
- 持久磁碟避免重啟丟資料，但仍需要獨立備份；不要把舊 DB 備份全放在 production volume。
- 目前既有排程使用 15 分鐘的時鐘格點（15:00、15:15…），`AUTO_REFRESH_CHECK_TIME` 的分鐘尚未精確套用；此部署沒有修改這項既有行為。自動更新仍以實際缺漏交易日及重試契約為準。
- 官方文件已改用 IaC；新服務不能使用 `railway.json`／`railway.toml`。既有格式於 2026-12-01 停止讀取。

## 官方文件

- [IaC 與設定格式](https://docs.railway.com/infrastructure-as-code)
- [IaC SDK](https://docs.railway.com/infrastructure-as-code/reference)
- [CLI 部署](https://docs.railway.com/cli/up)
- [持久磁碟檔案操作](https://docs.railway.com/cli/volume)
- [用量控制](https://docs.railway.com/pricing/cost-control)

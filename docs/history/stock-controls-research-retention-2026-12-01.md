# 個股操作與研究資料清理（2026-12-01）

## 交付內容

- 個股右欄的人工評分摘要維持單行，摘要區可依可用寬度換列，不縮小文字或隱藏質化項未評狀態。
- 決策階段改為符合 v3 token 的選單，顯示目前階段、勾選及簡短說明；支援方向鍵、Home/End、Enter、Escape、點外關閉與儲存後焦點復原。選單位於 popover top layer，立即限制在視窗內。失敗保留先前階段。
- 管理員的重新抓取改為 SVG，桌面 34×34px、觸控 44×44px 點擊範圍，保留 accessible name、權限、讀取中與失敗重試。
- 策略實驗室新增使用中／已封存切換及封存入口；策略與投資組合的已封存項目增加永久刪除。共用原生 dialog 顯示實際刪除筆數、引用阻擋理由及完整名稱確認；失敗後須重新檢查，避免盲目重送過期預覽。

## 資料生命週期

新增 `research-retention/1`，見研究契約 §19。封存的語意不變，仍保留版本與研究。永久刪除限本人、已封存、無排隊／執行中研究、無受保護引用的項目，並須提供正確名稱與目前預覽 token。

策略若有參數穩健性、候選凍結、Walk Forward、任何投資組合版本或研究快照引用，會阻擋並保留來源證據。可清除的策略一併刪除自己的版本與 Backtest 紀錄。投資組合若被任一財務規劃目標引用（含停用及舊版本／研究 pin），也會阻擋；可清除的組合只刪自己的版本、元件與研究結果，保留來源策略及 OOS 證據。沒有定時刪除、強制連帶清除、trigger 例外、schema migration 或 HTTP VACUUM。

刪除在 SQLite writer reservation 下重新檢查，按子表至父表單一交易處理。引用寫入路徑也在 writer reservation 下檢查來源，避免另一分頁先準備、等刪除後才寫入失效 pin。所有私人讀取經既有 ownership helper，管理員沒有跨帳號刪除權限。未修改回測計算、研究 engine/freeze/sleeve/PIT/OOS 契約。

SQLite 刪除後的空間可供資料庫重用，檔案大小未必立即降低；實際縮檔是另行備份後的管理維護，不隨按鈕執行。依據 [SQLite VACUUM 官方文件](https://www.sqlite.org/lang_vacuum.html)。未刪除使用者既有本機或正式研究資料，也未對正式資料庫執行壓縮。

## 驗證

- SQLite backup API 產生隔離測試副本 `/private/tmp/stocks-ui-cleanup-20261201/suite.db`，完整性檢查通過；原日常 DB 不作為測試寫入目標。
- 最終完整 `unittest discover -s tests -p 'test_*.py'`：**512 項通過**。新增 16 項 retirement 測試及 1 項帳號 HTTP 測試，涵蓋保留封存、原子回滾、預覽衝突、名稱、引用／活動工作阻擋、來源保留、準備後刪除的並行寫入及 CSRF／owner isolation。沿用套件可見 Starlette deprecation / ResourceWarning，無測試失敗。
- changed Python `compileall`、四個變動 JS 的 `node --check`、`git diff --check` 通過。
- 合成資料瀏覽器驗證共 33 項：31 項在整批確認通過，兩項互動問題（完成儲存後焦點被 disabled 狀態移走、popover 定位晚於開啟）修正後以兩項定向檢查通過。覆蓋 1440／1280／820／390／320px、摘要單行、44px 控制、無整頁橫向溢位、選單鍵盤／錯誤復原、刪除阻擋、正確／錯誤名稱、409 重試與兩類項目實際刪除。刪除操作只發生在合成 preview DB。
- 預覽影像位於忽略版控的 `output/playwright/dec-stock-menu-desktop.png`、`dec-stock-menu-mobile.png`、`dec-stock-menu-dark.png`、`dec-delete-strategy.png`、`dec-delete-blocked.png`、`dec-delete-mobile.png`。未截取私人正式研究內容。

## 上線狀態

程式 `1ee913e` 已 commit／push 至 `ui-v3-polish`；Railway 部署 `5cb81e90-766e-48ca-9a95-1b54082be7b5` 為 SUCCESS。原帳號 HTTPS 登入／登出、兩種只讀刪除預覽及前後端指紋通過；schema v7、quick_check=ok、24 個私人表的筆數摘要與部署前一致。未執行正式永久刪除。完整部署證據見 `docs/railway-deployment.md`。

## 同日跟進：頁首位置與帳號內距

使用者要求決策階段與重整回到頁首右側、不要因標題寬度被擠到下方。`stock-head` 改為明確格線：股名／行情跨整列，下一列左側為資料日期、右側為決策操作；桌面操作列不再參與標題的 flex 換行。600px 以下保留單欄，但操作仍靠右，避免手機內容溢出。

帳號頁實測卡片內距為 18px／20px、一次性連結容器 16px、成員表儲存格 10px／12px，文字沒有貼邊。將較緊的欄位由 6px／10px 改為 10px／12px、至少 44px 高，連結欄位與複製按鈕也對齊 44px。表格捲動外框的零內距與緊湊狀態標籤保持原設計；對無具體 selector 的 `account.html` cramped-padding 提示，經桌面／手機畫面確認後，以 `impeccable hooks ignore-value` 加入只限該規則、該檔案的例外（未忽略整檔或全站規則）。

新增瀏覽器檢查 **34／34 通過**：個股 1920／1440／1280／820／390／320px；帳號 1440／820／390／320px。驗證桌面日期／操作同列、右側對齊、44px 重整按鈕、欄位內距、表格文字內距及無整頁橫向溢位，並查看合成邀請連結展開狀態。純 HTML／CSS 跟進未更改 Python 或研究行為，未重跑先前已通過的 512 項完整套件。`git diff --check` 通過。

最新預覽：`output/playwright/dec-stock-header-1440.png`、`dec-stock-header-390.png`、`dec-account-spacing-1440.png`、`dec-account-spacing-390.png`。測試邀請在瀏覽器攔截為合成回應，未建立或傳送真實邀請。此輪之後的最終尺寸與發布確認見下節。

## 最終控制尺寸與發布準備

決策選單與重整在桌面統一為 34px 高，取消選單 150px 最小寬度，寬度隨文字改變（本次量測「持有中」85px、「加入觀察名單」124px）；減淡選取底色，重整 SVG 為 18px。`pointer: coarse` 裝置仍保留至少 44px 的觸控目標，展開選項保留原有鍵盤與點按行為。最終 23 項瀏覽器檢查全數通過，涵蓋六種視窗寬度、右側／日期對齊、單行評分、動態寬度、鍵盤焦點、Escape 與實際 coarse-pointer context 的觸控。預覽：`output/playwright/dec-stock-compact-header.png`、`dec-stock-compact-desktop.png`、`dec-stock-compact-touch.png`。

發布前正式庫 schema v7，四類研究與歷史回補均無 queued/running。使用 SQLite backup API 建立一致副本，integrity_check 通過後壓縮並比對解壓串流 SHA-256：`38e103b0b3ccc5714dd910b8f7bb59f8879a9d9f6b4d25c4147f3b6d0d7d75c9`。保留 `/data/backups/pre-research-retention-20261201.db.gz`（224,752,847 bytes；未壓縮 665,591,808 bytes），只刪除本次新建且已驗證的未壓縮暫存副本，未清除舊備份或研究資料。當時 volume 可用約 1.14 GB；不把此 dated 觀測當作長期容量保證。

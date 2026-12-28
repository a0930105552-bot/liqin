# 禮勤 V1.0｜殯葬人力派遣管理（PWA 網頁 App）

免費、免註冊、免下載商店 App。手機掃 QR Code → 加入主畫面 → 像 App 一樣使用。
所有派遣資料只存在使用者自己的裝置（IndexedDB），不上傳、不共享。

- 支援：iPhone、Android、iPad、電腦瀏覽器（Chrome／Edge／Safari）
- 費用：0 元（GitHub Pages 免費託管，不需網域、不需伺服器、不需上架費）
- 技術：HTML5、CSS3、JavaScript（ES Modules）、Service Worker、IndexedDB，**不使用任何外部套件或付費服務**

## 功能

| 類別 | 功能 |
|---|---|
| 訂單 | 派遣日期、開始／結束時間、工作地點、禮廳名稱、禮儀公司、派遣人數、公司給的總額、備註、訂單狀態（待確認／已確認／已完成／已取消）、自訂欄位、複製訂單、刪除可復原、草稿自動保存 |
| 行事曆 | 月曆、週曆、日曆（可左右滑動切換）、紀錄查詢（關鍵字、狀態、禮儀公司、日期區間）|
| 統計 | 今日／明日工作統計、每月營收、較上月成長、近 12 個月營收圖、狀態分布、禮儀公司合作紀錄（本月／年度／全部）與單一公司歷史 |
| 匯出 | Excel（.xlsx，含訂單明細、每月營收、禮儀公司合作三張表）、CSV、行事曆（.ics）|
| 備份 | JSON 完整備份、分享到 LINE／Email／雲端硬碟、還原（合併或取代）、定期備份提醒、裝置內每日自動快照（最多 10 份）|
| 人員與薪資 | 每筆派遣可填每個人的工作內容（禮生、招待、接體等）與各自薪資，自動算出發給別人、我的薪資、抽傭；已發／未發紀錄、每人每月薪資、人員名單、Excel 薪資明細（給單一禮儀公司的匯出不含薪資） |
| 個人化 | 公司名稱、公司 Logo、主題顏色（6 種預設＋自訂）、深灰夜間模式、顯示／隱藏欄位、自訂欄位、預設薪資與時間、提醒天數與時間 |
| 提醒 | 前一天（可設當天～前 3 天）自訂時間提醒、可關閉、修改訂單自動重新安排、取消即不提醒、不重複通知；關閉 App 後由免費雲端推播（Cloudflare）準時通知，訂單內容不上傳 |

## 專案結構

```
index.html               入口
manifest.webmanifest     PWA 設定（名稱、圖示、主畫面）
sw.js                    Service Worker：離線快取、背景提醒、版本更新
push-server/worker.js    免費推播伺服器（Cloudflare Worker，不需上傳到 GitHub Pages 也能運作）
js/push-config.js        推播伺服器網址
css/app.css              米白 · 香檳金 · 深灰 精品風格
js/shared.js             資料庫（只增不刪的升級規則）、提醒計算（網頁與 SW 共用）
js/store.js              訂單／設定存取、備份還原、快照
js/export.js, zip.js     Excel／CSV／ICS 匯出（自製 xlsx 產生器）
js/qr.js                 QR Code 產生器（自製，無外部套件）
js/reminders.js          通知、排程、App 圖示徽章
js/views/*.js            首頁、行事曆、訂單、統計、設定、安裝與分享
icons/                   App 圖示
tools/release.mjs        發布新版本（更新版本號與快取清單）
tools/make-qr.mjs        產生可列印的 QR Code（SVG + PNG）
tools/make-icons.swift   重新產生 App 圖示（macOS）
tests/                   自動測試
docs/                    使用者說明文件
```

## 發布到 GitHub Pages（免費）

詳細圖文步驟見 [docs/發布與更新.md](docs/發布與更新.md)。摘要：

1. 註冊／登入 GitHub（免費帳號）。
2. 建立公開儲存庫，名稱建議 `liqin`。
3. 上傳本資料夾內所有檔案（含 `.nojekyll`）。
4. Settings → Pages → Source 選 `Deploy from a branch`，Branch 選 `main`、資料夾 `/ (root)` → Save。
5. 約 1 分鐘後網址為：`https://你的帳號.github.io/liqin/`
6. 產生 QR Code：`node tools/make-qr.mjs https://你的帳號.github.io/liqin/`（或打開 App →「設定 › QR Code 與安裝教學」截圖）。

## 本機測試

```bash
python3 -m http.server 8080
```

瀏覽器開啟 `http://localhost:8080/`。自動測試：

```bash
node tests/run-tests.mjs
```

## 使用者說明

- [安裝說明（iPhone／Android）](docs/安裝說明.md)
- [備份與換機說明](docs/備份說明.md)
- [提醒功能說明](docs/提醒功能說明.md)
- [雲端推播設定](docs/雲端推播設定.md)
- [發布與更新版本](docs/發布與更新.md)

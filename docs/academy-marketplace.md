# 4use 上架登記

## 建置與啟動

- 執行環境使用 Node.js 20.19.x 或 22.12 以上。建議使用 Node.js 24。
- 使用專案既有的 `bun.lock` 安裝時執行 `bun install --frozen-lockfile`。使用 npm 時執行 `npm install`。
- 執行 `npm run build`，並以 `NODE_ENV=production` 執行 `npm start`。
- AI 研究所會注入 SDK 設定。`GEMINI_API_KEY` 及 `MONGODB_URI` 由部署端的後端 Secrets 提供。Gemini 仍使用原有供應商金鑰，費用由該金鑰承擔。
- `GET /__academy/selfcheck` 由 SDK 處理。平台連同簽章挑戰值送出請求，直接開啟此網址會得到未通過挑戰的回應。

## 公開路徑

| 路徑 | 方法 | 用途 |
| --- | --- | --- |
| `/api/health` | GET、HEAD | 服務啟動檢查，僅回傳 `{ "ok": true }` |
| `/assets/*` | GET、HEAD | 正式建置產生的 JS、CSS 等靜態資源 |

若市集表單要求逐一登記，請填部署時 `dist/index.html` 引用的實際資源名稱。本次建置是 `/assets/index-Bu07fipi.js` 和 `/assets/index-Cl8VL1J6.css`，檔名會隨建置內容改變。

`/__academy/selfcheck` 是平台自檢；`/`、`/index.html`、`/api/me`、`/api/db/*` 與 `/api/ai/*` 是會員路徑。此版本沒有 LINE、金流或其他公開 webhook。

## 程式用戶端及服務登記

| 類型 | 名稱 | 用途 | 轉址網址或資料目的地 |
| --- | --- | --- | --- |
| App 市集網頁 | 太平洋房屋 2026 AI 一站式工作台 | 會員從市集開啟工作台 | App 入口 `/`，使用平台的網頁入口登入流程 |
| 擴充功能、桌面程式、手機程式 | 無 | 無待登記用戶端 | 無 |
| 外部主機服務 | 無 | 無待登記服務 | 無 |

## 會員資料

- 工作台原本沒有自有登入系統。平台會員身分由 SDK 驗證，未取得身分時，會員路徑回傳 `LOGIN_REQUIRED`。
- `profiles` 和 `works` 以平台會員 `user.uuid` 分隔。分店名稱是顯示資料，每筆檔案及作品都屬於單一會員。
- 後端 `deleteUserData(userUuid)` 會刪除該會員的個人檔案與作品。`DELETE /api/db/me` 供已驗證的會員刪除自己的資料。
- SDK 接入前的紀錄沒有可驗證的會員編號。原資料留在 MongoDB，會員清單只讀取已確定歸屬的資料。若有舊資料需找回，應先由管理者逐筆核對平台會員編號及歸屬。
- 正式上架前，在 AI 研究所測試環境執行平台自檢，並以兩個放行的會員帳號核對存檔、重新載入及各自的資料清單。

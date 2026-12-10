# Legado 來源兼容報告

驗證日期：2026-12-04  
測試資料：使用者提供的 `fixtures/yckceo-source-warehouse.json`（6 筆）與 `desktop/YueduWindows/data/legado_real_sources.json` 中的斋书苑來源。

## 已支持

- 解析單筆物件與 JSON 陣列；保存未知欄位及原始規則，不執行來源內 JavaScript。
- 保留倉庫內部標識（非 HTTP 的 `bookSourceUrl`），並為同網址但不同規則的書源建立不同識別碼。
- 解析 `searchUrl` 中 `,{...}` 混合的請求配置、GET/POST、Headers、Body、`{{key}}` 和 `{{page}}`。
- 支持 UTF-8 與 GBK 等常見編碼轉換、CSS 搜索列表/欄位選擇器及基本正則提取。
- 將 `sourceName/sourceUrl/ruleArticles` 類型辨識為 RSS 訂閱源，保留 `ruleArticles`、`ruleTitle`、`ruleLink`、`ruleContent`、`jsLib`、`injectJs` 等原始字段；不混入小說搜索。
- 設置請求逾時、響應大小限制、同站跳轉限制及公網 IP 檢查。

## 部分支持

- YckCeo 樣本：6/6 筆均被識別和保存。兩筆書海閣 URL 相同但配置不同，均被保留。兩筆普通 HTTP 搜索地址和一筆書屋配置可進入現有搜索引擎；其餘需適配器或不是可直接搜索的來源。
- 斋书苑樣本：POST + GBK 配置解析和樣本形狀的 CSS/正則搜索結果解析已通過本地 fixture 測試。對站點實際聯網測試曾遇到 TLS 證書鏈錯誤；沒有關閉 TLS 驗證。
- RSS/訂閱源目前只完成格式識別、原始配置持久化和管理列表分流；標準 RSS/Atom 拉取、`ruleArticles`、文章詳情及翻頁尚未接入前台閱讀流程。
- CSS 與正則只支持目前已實作的子集，不能等同 Legado 全部規則語法。
- 目錄 `ruleToc.chapterList` 現支援 QuickJS 沙箱中的純解析腳本，包含 `org.jsoup.Jsoup.parse(...).select(...)` 與 `Packages.java.util.ArrayList`；Java 網絡、Cookie、WebView 與系統 API 不提供。
- `book.washai.net` 書海閣已用站點專用匿名 session 適配正文接口；只保存站點簽發的匿名 device/token cookie，不讀取或轉送使用者登入 Cookie/Authorization。需要登入或訂閱的章節仍回傳站點限制訊息。

## 尚未支持

- XPath、JSONPath 規則（包括 `@json`）、複雜 Legado 規則組合、目錄/正文抓取與章節翻頁。
- 搜索、詳情與正文中的通用 `@js`、`<js>`、`jsLib`、`injectJs` 尚未兼容；書海閣正文是明確限制範圍內的單站點專用適配。目錄解析只在上述 QuickJS 沙箱子集內執行。通用 WebView/Java 網絡與使用者 Cookie API 不開放。
- 登入流程、Cookie Jar 狀態管理、需要簽名/解密的專用站點規則。
- 標準 RSS/Atom 解析及訂閱源下一頁/文章詳情 UI。

## 需要額外兼容 API 或來源適配器

- `MG_BASE`、`ASW_ul` 等倉庫模板宏。
- `java.webView`、`java.hexDecodeToString` 等 Legado 專用 API。
- `📚書山聚合`、`添加-目录网址` 等使用內部標識或目錄導入流程的條目。
- 依賴站點登入、動態簽名、站點私有加密的來源。

## 重現驗證

```powershell
node server/tests/yckceo-warehouse.test.cjs
node server/tests/legado-real-source.test.cjs
```

本報告描述已驗證的範圍，不代表完整 Legado 兼容。

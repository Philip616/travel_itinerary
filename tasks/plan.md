# Implementation Plan: 類別標籤統一 + 時段選擇器 + 單一地點跨日搬移 + 拖動排序 + 成對日期連動

## Overview

1. **Bug**：新增／編輯地點選「其他備註」(`OTHER`)，卡片標籤卻顯示「熱門景點」。順便統一三處不一致的類別名稱。
2. **Feature**：單一地點可以搬到別天，接在目標天最後面。
3. **Feature**：每天的地點可以用拖動方式調整順序。
4. **Feature**：地點的「預計時段」改用點選式時間選擇器，不再手動打字。
5. **UX**：成對的日期欄位（航班起飛／抵達、旅程出發／回程、住宿入住／退房），選好第一個後，第二個的日曆要直接開在同一個月份，不用從今天的月份一路翻過去。

## 已確認的決策（2026-12-01）

- 跨日搬移只做**單一地點**，不做整天搬移。
- 搬過去的地點**接在目標天最後面**。
- 類別名稱**統一成一套**，以新增視窗／篩選列的用語為準：
  熱門景點、美食餐廳、購物採買、交通移動、其他備註。
- 預計時段改用**點選式時間選擇器**（類似日曆的點選操作），分鐘每 15 分鐘一格。
- 拖動排序採用 `@dnd-kit`。
- 日期連動**一起套用**到航班、建立旅程、住宿三處。

## 現況調查

### `OTHER` 標籤錯誤

- `src/components/SpotCard.tsx:414` 的 `getCategoryMeta()` 沒有 `OTHER` case，落到 `default` 回傳「熱門景點」。
- 資料正確：`AddSpotModal` 有送出 `OTHER`，DB check constraint 允許 `OTHER`（`supabase/schema.sql:74`）。純前端問題，不需 migration。
- 篩選列（`TripDetailPage.tsx:1424`）沒有「其他備註」。
- 名稱不一致：卡片用「美食饕客／精選購物／交通轉運」，Modal 與篩選用「美食餐廳／購物採買／交通移動」。

### 排序現況（拖動排序的前提）

- `fetchFullTrip` 只用 `.order('sort_order')` 排序（`src/lib/supabase.ts:388`），沒有次要排序。
- `handleAddSpot` 本地有算 `sort_order`，但**寫入雲端時沒帶 `sort_order`**（`TripDetailPage.tsx:642`），DB 預設 0。
  → 現有資料大多全是 0，順序由 Postgres 決定，不穩定。拖動排序前必須先修。

### 預計時段

- `time_slot` 是自由文字欄位（`src/types/travel.ts:63`），目前在 `AddSpotModal` 用 `<input type="text">` 手打，
  placeholder 為「如 14:00 - 16:30」。`SpotCard.tsx:138` 直接原樣顯示字串。
- 舊資料可能是任意文字（如「下午」「早上 9 點」），新選擇器必須能處理無法解析的舊值。

### 成對日期欄位

- `FlightSection.tsx:391-405` 的「起飛時間」「預計抵達時間」都是原生 `<input type="datetime-local">`，彼此沒有連動。
- 同樣問題：建立旅程 `HomePage.tsx:279-293`（出發／回程，`type="date"`）、住宿 `AccommodationSection.tsx:606-620`（入住／退房，`type="date"`）。
- 原生欄位沒有值時，日曆一律打開在「今天」的月份；行程多半在幾個月後，使用者每次都要手動翻月份。
- 原生 date picker 無法用程式指定「打開在哪個月」，只能透過 `value`（打開在該值的月份）或 `min`（Chrome 會把初始畫面夾在 min 之後；iOS Safari 不支援）間接影響。

### 跨日搬移

- 地點以 `spot_items.day_id` 掛在某天；投票、留言以 `spot_id` 關聯，搬移時自動跟著走。
- realtime 已監聽 `spot_items` 的 `*` 事件並重抓整份行程（`TripDetailPage.tsx:251`），其他成員自動同步。
- 既有模式：樂觀更新 `updateData()` → 再寫 Supabase（參考 `handleEditSpot`，`TripDetailPage.tsx:659`）。

## Architecture Decisions

- **類別 metadata 集中化**：新增 `src/lib/categories.ts`，以 `Record<CategoryType, CategoryMeta>` 定義 label、icon、樣式，
  `SpotCard`、`AddSpotModal`、篩選列共用。漏任何類別 `tsc` 會報錯。
- **拖動套件用 `@dnd-kit/core` + `@dnd-kit/sortable`**（建議）：
  - 原生 HTML5 drag & drop 在手機觸控上幾乎不能用，而本專案有行動版（`BottomNav`），手機拖動是必要的。
  - dnd-kit 支援觸控、鍵盤、垂直清單排序，React 19 可用，體積小。
  - 手機上用 `TouchSensor` 搭配長按延遲（約 200ms），避免和頁面捲動衝突；或在卡片左側放專用拖動把手（建議把手，最直覺）。
- **時段選擇器自己做，不引入套件**：新增 `TimeRangePicker` 元件，點擊欄位彈出面板，
  左右兩欄分別選「開始」「結束」，每欄是小時格子（00–23）＋分鐘格子（00／15／30／45），點選即選定，與日曆點日期的操作一致。
  不用原生 `<input type="time">`：它在桌機各瀏覽器長相、操作差異大，不符合「點選」的需求。
- **時段儲存格式不變**：仍存成字串 `HH:mm - HH:mm`（只選開始時存 `HH:mm`），不需 migration，`SpotCard` 顯示不用改。
  編輯時解析這個格式回填；解析不了的舊值顯示原文並提示「重新選擇」，使用者不動它就原樣保留。
- **成對日期連動用「自動帶入 + min」**：第一個日期改變時，若第二個是空的或早於第一個，自動設成與第一個相同
  （日曆就會打開在同一個月，使用者只要改時間或日期）；已填且合理的值不覆寫。第二個欄位加 `min`，
  Chrome 等瀏覽器會擋掉更早的日期。不改成自製日曆，維持原生欄位在手機上的滾輪體驗。
- **共用一個小函式**：`src/lib/dates.ts` 匯出 `syncEndDate(start, end): string`，`date`（`YYYY-MM-DD`）與
  `datetime-local`（`YYYY-MM-DDTHH:mm`）兩種格式都是可直接字串比較的 ISO 形式，同一個函式可通用。
- **只在「全部地點」篩選下可拖動**：套用類別篩選時清單不完整，拖動結果無法對應真正順序，所以篩選時隱藏把手。
- **排序寫入**：拖動結束後重算該天所有地點的 `sort_order = 0..n-1`，只更新有變動的那幾筆（`Promise.all` 並行 update）。
- **排序讀取加次要排序**：`fetchFullTrip` 改為 `.order('sort_order').order('created_at')`，讓舊資料（全為 0）至少依建立時間穩定排序。
- **測試框架：Vitest**（2026-12-01 加入）。`npm test` 執行，測試檔與原始碼放在一起（`src/lib/foo.ts` → `src/lib/foo.test.ts`）。
  純邏輯（解析、排序計算、日期連動）抽成 `src/lib/` 的函式並寫測試；UI 互動以 build、lint 與手動驗證為主。

## Dependency Graph

```
TimeRangePicker 元件 → AddSpotModal 預計時段      ← Task 3（獨立）
dates.ts syncEndDate → 航班／建立旅程／住宿日期連動 ← Task 7（獨立）

categories.ts (CATEGORY_META)
   ├── SpotCard 標籤顯示                    ← Task 1
   ├── AddSpotModal 類別晶片                 ← Task 1
   └── TripDetailPage 篩選晶片               ← Task 2

排序基礎修正（新增時寫 sort_order + 讀取次要排序） ← Task 4
   ├── 單一地點跨日搬移（append 到目標天末尾）    ← Task 5
   └── 拖動排序（@dnd-kit）                     ← Task 6
```

## Task List

### Phase 1: 類別標籤修正與統一

#### Task 1: 集中類別 metadata，修正 `OTHER` 並統一名稱

**Description:** 新增 `src/lib/categories.ts`，定義五個類別的 label（熱門景點／美食餐廳／購物採買／交通移動／其他備註）、icon、badge/dot 樣式、Modal hover 樣式。`SpotCard.getCategoryMeta` 與 `AddSpotModal.categories` 改用它。`OTHER` 使用 slate 色系 + `Sparkles` icon。

**Acceptance criteria:**
- [ ] 選「其他備註」新增或編輯後，卡片標籤顯示「其他備註」（slate 色、Sparkles icon）
- [ ] 卡片、新增視窗的五個類別名稱完全一致
- [ ] `CATEGORY_META` 漏任何 `CategoryType` 時 `tsc` 會報錯

**Verification:**
- [ ] `npm test`、`npm run build`、`npm run lint` 通過
- [ ] 手動：新增 OTHER 地點 → 標籤正確；重新整理後仍正確；編輯成美食 → 標籤變「美食餐廳」

**Dependencies:** None

**Files likely touched:**
- `src/lib/categories.ts`（新）
- `src/components/SpotCard.tsx`
- `src/components/AddSpotModal.tsx`

**Estimated scope:** S

#### Task 2: 篩選列加入「其他備註」並改用共用名稱

**Description:** `TripDetailPage` 類別篩選列加上 `OTHER`，五個類別的 label 從 `CATEGORY_META` 取。

**Acceptance criteria:**
- [ ] 篩選列出現「其他備註」，點選後只顯示 OTHER 類地點
- [ ] 篩選列名稱與卡片、新增視窗一致

**Verification:**
- [ ] `npm run build` 通過
- [ ] 手動：當日混合多種類別時逐一點選篩選，數量正確

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/TripDetailPage.tsx`

**Estimated scope:** XS

#### Task 3: 預計時段改用點選式時間選擇器

**Description:** 新增 `src/components/TimeRangePicker.tsx`：點擊欄位彈出面板，「開始」與「結束」兩欄，各有小時格子（00–23）與分鐘格子（00／15／30／45），點選即選定；結束時間早於開始時顯示提示並不允許確認；提供「清除」。手機寬度下兩欄改為上下排列或分頁切換。`AddSpotModal` 的預計時段文字框改用此元件，輸出字串 `HH:mm - HH:mm`（只選開始則 `HH:mm`）。編輯既有地點時解析 `time_slot` 回填；無法解析的舊值原文顯示並保留，除非使用者重新選擇或清除。

**Acceptance criteria:**
- [ ] 新增地點時點選開始 14:00、結束 16:30，卡片顯示「14:00 - 16:30」
- [ ] 編輯該地點時，選擇器回填 14:00／16:30；舊的自由文字時段（如「下午」）不會被清掉
- [ ] 結束早於開始時無法確認；可清除時段變成未填
- [ ] 375px 手機寬度下面板完整可點，不溢出畫面

**Verification:**
- [ ] `npm test`、`npm run build`、`npm run lint` 通過
- [ ] 手動：新增、編輯、清除、舊值保留四種情境
- [ ] 手動：桌機與手機寬度各測一次

**Dependencies:** None

**Files likely touched:**
- `src/components/TimeRangePicker.tsx`（新）
- `src/components/AddSpotModal.tsx`

**Estimated scope:** M

### Checkpoint: Phase 1
- [ ] test + build + lint 通過
- [ ] OTHER 新增／編輯／篩選／重新整理手動驗證通過
- [ ] 時段選擇器新增／編輯／舊值保留手動驗證通過
- [ ] 可獨立 commit

### Phase 2: 排序與跨日搬移

#### Task 4: 修正排序基礎

**Description:** `handleAddSpot` 寫入雲端時帶上 `sort_order`；`fetchFullTrip` 加上 `.order('created_at')` 作次要排序。這是 Task 5、Task 6 的前提。

**Acceptance criteria:**
- [ ] 新增的地點在 DB 中 `sort_order` 等於該天原有地點數
- [ ] 舊資料（sort_order 全為 0）重新整理多次，順序固定為建立時間先後

**Verification:**
- [ ] `npm run build` 通過
- [ ] 手動：連續新增 3 個地點 → Supabase 後台檢查 `sort_order` 為 n, n+1, n+2；重新整理順序不變

**Dependencies:** None

**Files likely touched:**
- `src/pages/TripDetailPage.tsx`
- `src/lib/supabase.ts`

**Estimated scope:** XS

#### Task 5: 單一地點搬到其他天

**Description:** 新增 `MoveToDayMenu` 元件（列出旅程所有天，排除當天，顯示 `Day N・MM/DD・主題`）。SpotCard 管理按鈕列新增「移到其他天」按鈕，點擊開啟選單。`TripDetailPage` 新增 `handleMoveSpot(spotId, targetDayId)`：樂觀更新把地點從來源天移除、接到目標天最後（`sort_order = 目標天現有數量`），再 `update({ day_id, sort_order }).eq('id', spotId)`。若 `activeSpotId` 是該地點則清空，並顯示提示「已移到 Day N」，附「前往查看」切換到目標天。

**Acceptance criteria:**
- [ ] Day 1 的地點選「移到 Day 3」後，從 Day 1 消失、出現在 Day 3 最後一筆，投票與留言一起帶過去
- [ ] 另一個開著同旅程的瀏覽器不重新整理就看到同樣結果
- [ ] 旅程只有一天時不顯示此按鈕

**Verification:**
- [ ] `npm test`、`npm run build`、`npm run lint` 通過
- [ ] 手動：兩個瀏覽器同房間操作確認同步；重新整理後位置與順序正確
- [ ] 手動：375px 寬度下選單不溢出、可點擊

**Dependencies:** Task 4

**Files likely touched:**
- `src/components/MoveToDayMenu.tsx`（新）
- `src/components/SpotCard.tsx`
- `src/pages/TripDetailPage.tsx`

**Estimated scope:** M

### Checkpoint: Phase 2
- [ ] test + build + lint 通過
- [ ] 搬移流程與 realtime 同步手動驗證通過
- [ ] 可獨立 commit

### Phase 3: 拖動排序

#### Task 6: 當日地點拖動排序

**Description:** `npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities`。在 `TripDetailPage` 的景點清單外包 `DndContext` + `SortableContext`（垂直清單策略），`SpotCard` 改用 `useSortable`，卡片左側時間軸節點旁加拖動把手（`GripVertical`），只有把手能觸發拖動，避免和卡片點擊、捲動衝突。啟用 `PointerSensor`、`TouchSensor`、`KeyboardSensor`。`onDragEnd` 用 `arrayMove` 算出新順序，樂觀更新後只對 `sort_order` 有變動的地點並行 update。類別篩選不是「全部地點」時隱藏把手、停用拖動。

**Acceptance criteria:**
- [ ] 桌機用滑鼠拖動把手可調整順序，放開後編號（1, 2, 3…）即時更新
- [ ] 手機觸控拖動把手可調整順序，拖動卡片其他區域時頁面正常捲動
- [ ] 重新整理後、另一個瀏覽器中順序與拖動結果一致
- [ ] 套用類別篩選時無法拖動

**Verification:**
- [ ] `npm test`、`npm run build`、`npm run lint` 通過
- [ ] 手動：桌機 Chrome、手機（或 DevTools 觸控模擬）各測一次
- [ ] 手動：兩個瀏覽器同房間，A 拖動後 B 順序更新
- [ ] 手動：拖動中、放開後卡片沒有閃爍跳回原位

**Dependencies:** Task 4

**Files likely touched:**
- `package.json`、`package-lock.json`
- `src/components/SpotCard.tsx`
- `src/pages/TripDetailPage.tsx`

**Estimated scope:** M

### Phase 4: 成對日期連動

#### Task 7: 第二個日期跟著第一個日期的月份（航班、建立旅程、住宿）

**Description:** 新增 `src/lib/dates.ts` 的 `syncEndDate(start, end)`：`end` 為空或早於 `start` 時回傳 `start`，否則回傳 `end`。三處表單的第一個日期 `onChange` 改為同時 `setEnd(syncEndDate(newStart, end))`，第二個欄位加 `min={start || undefined}`：
- 航班：起飛時間 → 預計抵達時間（`FlightSection.tsx`）。**實作時調整（2026-12-02）**：航班只在抵達為空時帶入、不加 `min`、不強制跟上，因為跨時區（往東跨換日線）時當地抵達時間可能早於起飛
- 建立旅程：出發日期 → 回程日期（`HomePage.tsx`）
- 住宿：入住日期 → 退房日期（`AccommodationSection.tsx`）

**Acceptance criteria:**
- [ ] 三處表單：先選第一個日期（例如 2027/03/15），再點第二個欄位，日曆直接開在 2027 年 3 月，預設值與第一個相同
- [ ] 第二個已填且不早於第一個時，修改第一個不會覆寫它；第一個改到第二個之後時，第二個自動跟上
- [ ] 編輯既有航班／住宿時，開啟表單不會改動回填的值

**Verification:**
- [ ] `npm test`、`npm run build`、`npm run lint` 通過
- [ ] 手動：三處表單在桌機 Chrome 與手機（iOS Safari 或 DevTools 模擬）各測上述情境

**Dependencies:** None

**Files likely touched:**
- `src/lib/dates.ts`（新）
- `src/components/FlightSection.tsx`
- `src/pages/HomePage.tsx`
- `src/components/AccommodationSection.tsx`

**Estimated scope:** S

### Checkpoint: Complete
- [ ] test + build + lint 通過
- [ ] 所有 acceptance criteria 手動驗證通過
- [ ] 桌機 + 手機、兩個瀏覽器 realtime 同步驗證通過
- [ ] 人工 review 後再合併

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| 拖動後逐筆 update，每筆都觸發 realtime 重抓，畫面可能在中間狀態閃一下 | Med | 只 update 有變動的地點；若仍閃爍，對 `spot_items` 的 realtime 重抓加短暫 debounce（約 300ms） |
| 逐筆 update 部分失敗，順序一半新一半舊 | Low | realtime 重抓會反映雲端真實狀態，使用者可再拖一次；要原子性需改用 Supabase RPC（超出本次範圍） |
| 手機上拖動與頁面捲動衝突 | Med | 只有把手可拖動 + `TouchSensor` 延遲啟動；Task 6 驗證必含手機測試 |
| `SpotCard` 已有 `translate-x-1`／`hover:-translate-y-0.5` 等 transform，與 dnd-kit 的 transform 衝突 | Med | 外層 sortable wrapper 套 dnd-kit transform，內層卡片保留原樣式 |
| 舊的自由文字時段被選擇器覆寫或清空 | Med | 無法解析時保留原文，只有使用者主動重選或清除才改寫；Task 3 驗證含此情境 |
| 時段選擇器面板在 Modal 內溢出（Modal 有 `max-h-[92vh] overflow-y-auto`） | Low | 面板直接在欄位下方展開（不浮出 Modal 外），手機改上下排列 |
| 自動帶入的第二個日期與第一個相同，使用者忘了改就存檔（例如回程日 = 出發日，旅程只有 1 天） | Low | 只是預設值且可見；之後可視需要加「抵達時間與起飛相同」的提示 |
| 多人同時拖動同一天 | Low | 最後寫入者勝出，realtime 校正畫面；協作情境可接受 |
| `TripDetailPage.tsx` 已有未 commit 修改（UserNav 位置調整） | Low | 開工前先 commit，避免混進本功能的 diff |

## Open Questions

- 無（2026-12-01 全部確認）。

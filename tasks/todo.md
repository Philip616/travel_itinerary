# TODO：類別標籤統一 + 時段選擇器 + 單一地點跨日搬移 + 拖動排序 + 成對日期連動

詳細計畫見 [plan.md](./plan.md)。

## 開工前

- [ ] 先 commit `src/pages/TripDetailPage.tsx` 目前未 commit 的 UserNav 位置修改

## Phase 1：類別標籤修正與統一

- [x] Task 1：新增 `src/lib/categories.ts`（`CATEGORY_META`），`SpotCard` / `AddSpotModal` 改用；修正 OTHER；名稱統一為 熱門景點／美食餐廳／購物採買／交通移動／其他備註 — S
- [x] Task 2：篩選列加入「其他備註」並改用共用名稱 — XS
- [x] Task 3：新增 `TimeRangePicker`（點選小時／分鐘格子選開始與結束），取代 AddSpotModal 的時段文字框；存成 `HH:mm - HH:mm`，舊的文字時段保留不覆寫 — M
- [ ] Checkpoint：build + lint；OTHER 新增／編輯／篩選、時段選擇器新增／編輯／舊值保留手動驗證

## Phase 2：排序與跨日搬移

- [x] Task 4：`handleAddSpot` 寫入 `sort_order`；`fetchFullTrip` 加 `created_at` 次要排序 — XS
- [x] Task 5：`MoveToDayMenu` + SpotCard「移到其他天」+ `handleMoveSpot`（接在目標天最後） — M
- [ ] Checkpoint：build + lint；兩個瀏覽器 realtime 同步；重新整理後位置正確

## Phase 3：拖動排序

- [ ] Task 6：安裝 `@dnd-kit/core`、`@dnd-kit/sortable`、`@dnd-kit/utilities`；SpotCard 加拖動把手；`onDragEnd` 寫回 `sort_order`；篩選時停用 — M
- [ ] Checkpoint：桌機 + 手機拖動；兩個瀏覽器同步；重新整理後順序一致

## Phase 4：成對日期連動（獨立，可隨時做）

- [ ] Task 7：新增 `src/lib/dates.ts` 的 `syncEndDate`；航班（起飛→抵達）、建立旅程（出發→回程）、住宿（入住→退房）第一個日期改變時，第二個為空或較早就自動帶入；第二個欄位加 `min` — S
- [ ] Checkpoint：三處表單在桌機 Chrome + 手機各測：日曆開在第一個日期的月份、不覆寫合理的既有值

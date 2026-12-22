"use strict";

// 頁面清單。新增一頁：寫一個回傳 HTML 的函式，在這裡加一行，選單就會自動出現。
// id 是網址 # 後面的名稱；menu 是側欄文字，不寫就不放進側欄；group 決定放在側欄上區（main）或下區（foot）。
const PAGES = [
  { id: "forum", render: () => renderForum() },
  { id: "map", render: () => renderMap() },
  { id: "event", render: () => renderEvent() },
  { id: "report", render: () => renderReport() },
  { id: "warehouse", menu: "我的倉庫", group: "main", order: 2, on: SITE.features.warehouse, render: () => renderWarehouse() },
  { id: "profile", menu: "我的回報紀錄", group: "main", order: 3, render: () => renderProfile() },
  { id: "data", menu: "數據統計", group: "main", order: 4, on: SITE.features.data, render: () => renderData() },
  { id: "settings", menu: "設定", group: "foot", order: 1, render: () => renderSettings() },
  { id: "about", menu: "關於人人有路", group: "foot", order: 3, render: () => renderAbout() }
].filter(page => page.on !== false);
const hasPage = id => PAGES.some(page => page.id === id);

// 還在做的功能：側欄保留入口，點了會說明「維修中」，不會帶到空白頁。
const COMING = [
  { menu: "個人檔案", group: "main", order: 1, note: "個人主頁正在規劃，之後會在這裡展示你的回報與貢獻。" },
  { menu: "使用教學", group: "foot", order: 2, note: "互動教學製作中。目前可在「關於人人有路」查看網站用途與限制。" }
];

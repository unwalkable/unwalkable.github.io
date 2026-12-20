"use strict";

// 頁面清單。新增一頁：寫一個回傳 HTML 的函式，在這裡加一行，選單就會自動出現。
// id 是網址 # 後面的名稱；menu 是左側選單文字，不寫就不放進選單。
const PAGES = [
  { id: "forum", render: () => renderForum() },
  { id: "map", render: () => renderMap() },
  { id: "event", render: () => renderEvent() },
  { id: "report", render: () => renderReport() },
  { id: "profile", menu: "我的回報紀錄", render: () => renderProfile() },
  { id: "data", menu: "數據", on: SITE.features.data, render: () => renderData() },
  { id: "settings", menu: "設定", render: () => renderSettings() },
  { id: "warehouse", menu: "我的倉庫", on: SITE.features.warehouse, render: () => renderWarehouse() },
  { id: "about", menu: "關於與素材來源", render: () => renderAbout() }
].filter(page => page.on !== false);
const hasPage = id => PAGES.some(page => page.id === id);

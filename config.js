"use strict";

// 網站設定。改名稱、介紹或開關功能，從這裡開始。
window.SITE = {
  name: "人人有路",
  tagline: "行人空間全民監督平台",
  version: "0.8",
  features: {
    data: true,        // 數據頁
    warehouse: true    // 倉庫與收藏獎勵
  },
  // 街道地圖的圖磚。換服務時，index.html 的 Content-Security-Policy 也要改網址
  tiles: "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
};

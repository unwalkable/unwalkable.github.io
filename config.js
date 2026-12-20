"use strict";

// 網站設定。改名稱、介紹或開關功能，從這裡開始。
window.SITE = {
  name: "人人有路",
  tagline: "苗栗行人空間全民監督平台",
  version: "0.6",
  heroTitle: "走不過去的地方，記下來",
  heroText: "在苗栗走路遇到人行道中斷、騎樓被占用，拍一張照或寫幾句話，和同一地點的紀錄放在一起。",
  seedEvents: true,    // 第一次開啟時放入示範事件。有真實回報後可改成 false
  features: {
    data: true,        // 數據頁
    warehouse: true    // 倉庫與收藏獎勵
  },
  // 展示工具：網址加上 ?demo 才出現，可切換帳號、測試時間與示範照片
  demo: window.P03_DEMO === true || /[?&]demo\b/.test(location.search)
};

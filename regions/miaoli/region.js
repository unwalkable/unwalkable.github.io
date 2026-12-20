"use strict";

// 地區設定。要換成其他縣市，複製整個 regions/miaoli 資料夾再修改，步驟見「擴充指南.md」。
window.REGION = {
  id: "miaoli",
  name: "苗栗",
  fullName: "苗栗縣",
  center: { lat: 24.57003, lon: 120.8234 },      // 地圖一開始的中心
  centerName: "苗栗車站前示範路段",
  compare: ["苗栗市", "後龍鎮"],                  // 數據頁預設比較的兩區
  townLabels: { "苗栗市": { x: 376, y: 324 } },   // 地名擋到點位時，另外指定位置
  sea: { text: "臺灣海峽", x: 150, y: 190 },
  facts: [
    { title: "中華路北段", text: "國華路口到經國路五段，路口沒有實體行人保護空間。苗栗市公所規劃新增 4.04 公里雙邊人行道，改善 12 處路口。" },
    { title: "中正路南段", text: "1297 巷口到愛國路口沒有實體行人保護空間，規劃新增約 600 公尺雙邊人行道。" }
  ],
  factSources: [
    { name: "聯合新聞網，2026 年 5 月", url: "https://udn.com/news/story/7324/9499489" },
    { name: "自由時報", url: "https://news.ltn.com.tw/news/Miaoli/paper/1754614" }
  ]
};

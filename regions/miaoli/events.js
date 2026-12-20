"use strict";

// 示範事件，內容為虛構。新增一則：複製一段，改 id（不可重複）與內容。
// photo 用 p01、p02… 對應 photos.js 的第 1、2… 張照片；沒有照片就不寫。
// 位置寫 lat、lon 就會自動標上地圖；map 是另外指定的概覽圖位置，可以省略。
window.REGION.events = [
  {
    id: "E101", title: "車站前騎樓停滿機車，只能走車道",
    description: "兩側停滿機車，推嬰兒車過不去，要繞到車道上才能往前。",
    place: "苗栗車站前示範路段・騎樓前", district: "苗栗市", category: "車輛停放占用",
    x: 19.9, y: 0, map: [378, 218], severity: 4, author: "A", time: "07:45:00", experiences: 2,
    observations: [{ person: "B", time: "07:45:00", photo: "p01" }, { person: "A", time: "08:00:00", photo: "p02" }],
    comments: [{ person: "B", body: "推車走到外側時，計程車也正準備起步。" }],
    suggestions: { p02: [{ person: "B", body: "下次可補拍路口與步行動線的關係。" }] }
  },
  {
    id: "E102", title: "出口轉角的人行道中斷",
    description: "靠近出口的轉角沒有連續人行道，走到底得踏上車道，早上推車時特別難過。",
    place: "苗栗車站前示範路段・出口轉角", district: "苗栗市", category: "人行道中斷",
    x: 0, y: 20, map: [436, 222], severity: 3, author: "A", time: "08:03:00", experiences: 1,
    observations: [{ person: "A", time: "08:03:00" }],
    comments: [{ person: "A", body: "我會再留意轉角是否有可通行的替代路線。" }]
  },
  {
    id: "E103", title: "盆栽和機車讓騎樓只剩一個人寬",
    description: "騎樓前擺了盆栽又停了機車，兩個人沒辦法並排走過。",
    place: "苗栗車站前示範路段・站前路口", district: "苗栗市", category: "人行道淨寬不足",
    x: -20.1, y: 0, map: [406, 262], severity: 2, author: "B", time: "08:05:00",
    observations: [{ person: "B", time: "08:05:00", photo: "p03" }]
  },
  {
    id: "E104", title: "路邊停滿車，行人走在車道中間",
    description: "從市場走回車站，整段沒有人行道，貨車停在路邊時只能走到車道上。",
    place: "後龍市區示範點", district: "後龍鎮", category: "人行道未設置",
    lat: 24.61427, lon: 120.78812, map: [365, 160], severity: 4, author: "B", time: "07:35:00", experiences: 3,
    observations: [{ person: "B", time: "07:35:00", photo: "p04" }]
  },
  {
    id: "E105", title: "水桶和機車擺到路邊，老街不好走",
    description: "假日人多，走到店門口要繞出白線外。輪椅過這段需要有人在旁邊看車。",
    place: "南庄中正路示範點", district: "南庄鄉", category: "雜物阻礙",
    lat: 24.60124, lon: 120.99927, map: [652, 224], severity: 3, author: "B", time: "07:20:00", experiences: 2,
    observations: [{ person: "B", time: "07:20:00", photo: "p05" }]
  },
  {
    id: "E106", title: "圓環旁整排機車，過馬路看不到來車",
    description: "機車停到路口邊，站在旁邊看不到轉彎的車，帶小孩過馬路很緊張。",
    place: "頭份市區示範點", district: "頭份市", category: "車輛停放占用",
    lat: 24.68522, lon: 120.91027, map: [533, 80], severity: 3, author: "B", time: "07:10:00", experiences: 1,
    observations: [{ person: "B", time: "07:10:00", photo: "p06" }]
  },
  {
    id: "E107", title: "路口沒有人行道，等紅燈只能站車道邊",
    description: "這個路口斑馬線兩端都沒有可以站的地方，等紅燈時車子從身邊轉過去。",
    place: "通霄中正路口示範點", district: "通霄鎮", category: "人行道未設置",
    lat: 24.49036, lon: 120.68028, map: [286, 330], severity: 3, author: "B", time: "07:00:00",
    observations: [{ person: "B", time: "07:00:00", photo: "p07" }]
  }
];

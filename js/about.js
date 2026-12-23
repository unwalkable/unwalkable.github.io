"use strict";

function renderAbout() {
  const outside = (href, label) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  return `<section class="narrow-page about-page">
    ${pageHeading("關於" + SITE.name, SITE.tagline)}
    <div class="panel"><h2>為什麼有這個網站</h2>
      <p>人行道走到一半就斷、騎樓停滿機車，走路的人只好踏上車道。這些經驗散在各人的貼文裡，熱度一過就找不到。${SITE.name}把同一地點的照片與討論集中成一則事件，讓問題可以被持續看見。</p>
    </div>
    <div class="panel"><h2>使用前請先知道</h2>
      <ul class="fact-list">
        <li><strong>你的回報只存在你的裝置</strong><span>照片、文字和位置都不會上傳，其他人目前看不到。換手機或清除瀏覽器資料就會消失，可以在<a href="#settings">設定</a>備份。</span></li>
        <li><strong>這裡不是政府陳情管道</strong><span>需要處理的問題，請向當地政府反映；有立即危險請撥 110。</span></li>
        <li><strong>拍照請注意安全和隱私</strong><span>不要站在車道上拍，送出前遮住人臉和車牌。</span></li>
      </ul>
    </div>
    <div class="panel"><h2>目前做到哪裡</h2>
      <div class="table-wrap"><table class="status-table"><thead><tr><th scope="col">可以使用</th><th scope="col">尚未開放</th></tr></thead>
      <tbody><tr><td>照片與文字回報</td><td>多人同步看到回報</td></tr>
      <tr><td>裝置定位與街道地圖</td><td>帳號登入</td></tr>
      <tr><td>手動遮蔽人臉與車牌</td><td>自動分類與遮蔽</td></tr>
      <tr><td>加密備份與還原</td><td>人工查核</td></tr></tbody></table></div>
    </div>
    <div class="panel"><h2>地圖資料</h2>
      <p>街道地圖：© ${outside("https://www.openstreetmap.org/copyright", "OpenStreetMap 貢獻者")}，ODbL 授權。看街道地圖時，瀏覽器會向 OpenStreetMap 的伺服器下載圖片，對方會知道你查看的大概區域。你的照片和回報內容不會傳過去。</p>
      <p>縣市與鄉鎮市區界線：內政部${outside("https://data.gov.tw/dataset/7441", "鄉鎮市區界線")}，政府資料開放授權，經 taiwan-atlas 轉製並簡化。靠近交界的位置可能判斷成隔壁區。</p>
    </div>
  </section>`;
}

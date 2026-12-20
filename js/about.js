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
        <li><strong>標示「示範」的事件是虛構的</strong><span>用來說明網站怎麼用，不是真實案件。</span></li>
        <li><strong>這裡不是政府陳情管道</strong><span>需要處理的問題，請向當地政府反映；有立即危險請撥 110。</span></li>
        <li><strong>拍照請注意安全和隱私</strong><span>不要站在車道上拍，送出前遮住人臉和車牌。</span></li>
      </ul>
    </div>
    ${REGION.facts?.length ? `<div class="panel"><h2>${REGION.name}的行人環境</h2>
      <ul class="fact-list">${REGION.facts.map(fact => `<li><strong>${fact.title}</strong><span>${fact.text}</span></li>`).join("")}</ul>
      <p class="meta">資料來源：${REGION.factSources.map(source => outside(source.url, source.name)).join("、")}</p>
    </div>` : ""}
    <div class="panel"><h2>目前做到哪裡</h2>
      <div class="table-wrap"><table class="status-table"><thead><tr><th scope="col">可以使用</th><th scope="col">先展示</th><th scope="col">尚未開放</th></tr></thead>
      <tbody><tr><td>照片與文字回報</td><td>示範事件</td><td>多人同步看到回報</td></tr>
      <tr><td>裝置定位與街道地圖</td><td>市集</td><td>帳號登入</td></tr>
      <tr><td>手動遮蔽人臉與車牌</td><td></td><td>自動分類與遮蔽</td></tr>
      <tr><td>加密備份與還原</td><td></td><td>人工查核</td></tr></tbody></table></div>
    </div>
    <div class="panel"><h2>照片來源與授權</h2>
      <p class="meta">取自 Wikimedia Commons。已裁切、縮小並遮蔽車牌與可辨識人臉。採 CC BY-SA 的照片，修改後的版本沿用相同授權。照片是歷年實景，用來示意，不是事件現場，也不代表目前狀況。</p>
      <ul class="credit-list">${window.PHOTOS.list.map(photo => `<li><img src="${photo.src}" alt="${photo.place}" loading="lazy"><div>
        <strong>${photo.place}</strong><span class="meta">${photo.author}，${photo.year}</span>
        <span class="meta">${outside(photo.link, photo.license)} · ${outside(photo.page, "原始頁面")}</span></div></li>`).join("")}</ul>
    </div>
    <div class="panel"><h2>地圖資料</h2>
      <p>道路：© ${outside("https://www.openstreetmap.org/copyright", "OpenStreetMap 貢獻者")}，ODbL 授權，2026 年 12 月 19 日擷取。</p>
      <p>鄉鎮市界線：內政部${outside("https://data.gov.tw/dataset/7441", "鄉鎮市區界線")}，政府資料開放授權，經 taiwan-atlas 轉製並簡化，僅供示意。</p>
    </div>
  </section>`;
}

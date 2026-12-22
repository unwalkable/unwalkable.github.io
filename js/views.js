"use strict";

let mapSelection = "";
let marketNote = "";
const levelLabels = { event: "事件", point: "點位", road: "路段", district: "區域", city: "縣市" };
const metricLabels = { count: "影像回報量", attention: "共同經歷", severity: "通行阻礙" };
function inMapPeriod(row) {
  if (mapFilter.period === "all") return true;
  if (!row.time.startsWith(state.time.slice(0, 10))) return false;
  return mapFilter.period === "today" || Number(row.time.slice(11, 13)) < 10;
}

function mapPhotos(event) {
  return P03.photos(event).filter(inMapPeriod);
}

function filterEvents() {
  return state.events.filter(event => {
    if (mapFilter.district && event.district !== mapFilter.district) return false;
    if (mapFilter.category && event.category !== mapFilter.category) return false;
    if (!mapFilter.pending && !P03.photos(event).length) return false;
    return event.observations.some(inMapPeriod);
  });
}

function mapGroupKey(event, level) {
  if (level === "city") return "city";
  if (level === "district") return event.district;
  if (level === "road") return event.place.split("・")[0];
  if (level === "point") return event.place;
  return event.id;
}

function mapGroups(events) {
  const values = new Map();
  for (const event of events) {
    const key = mapGroupKey(event, mapFilter.level);
    if (!values.has(key)) values.set(key, []);
    values.get(key).push(event);
  }
  return Array.from(values, ([key, entries]) => {
    const center = mapFilter.level === "district" ? window.TOWNS.find(area => area.name === key) : null;
    return {
      key, entries, title: mapFilter.level === "city" ? REGION.fullName : mapFilter.level === "event" ? entries[0].title : key,
      x: center?.x ?? entries.reduce((sum, event) => sum + event.mapX, 0) / entries.length,
      y: center?.y ?? entries.reduce((sum, event) => sum + event.mapY, 0) / entries.length
    };
  });
}

function valuesFor(events, photoRows = P03.photos) {
  const evidenced = events.filter(event => photoRows(event).length);
  const counts = evidenced.map(event => ({ ...P03.metrics(event), photos: photoRows(event).length }));
  const severity = evidenced.map(event => event.severity).filter(value => Number.isFinite(value));
  return {
    events: evidenced.length,
    count: counts.reduce((sum, count) => sum + count.photos, 0),
    attention: counts.reduce((sum, count) => sum + count.experiences, 0),
    severity: severity.length ? severity.reduce((sum, score) => sum + score, 0) / severity.length : null,
    pending: events.filter(event => !P03.photos(event).length).length
  };
}

function mapSummary(value) {
  if (mapFilter.metric === "severity") return value.severity === null ? "資料不足" : value.severity.toFixed(1) + "／5";
  if (mapFilter.metric === "attention") return value.attention + " 筆共同經歷";
  return value.count + " 筆影像回報";
}

function mapDetail(group) {
  if (!group) return '<p class="empty">這組條件目前沒有事件。可更改鄉鎮市、時段或分類。</p>';
  const value = valuesFor(group.entries, mapPhotos);
  return `<div class="section-head"><h2>${escapeHtml(group.title)}</h2><span class="status">${levelLabels[mapFilter.level]}</span></div>
    <p class="meta">${mapSummary(value)} · ${value.events} 件有影像佐證 · ${value.pending} 件待影像佐證</p>
    <div class="map-event-list">${group.entries.map(event => `<article>
      <div class="meta">${statusLabel(event)} · ${escapeHtml(event.category)}</div>
      <h3><a href="#event/${event.id}">${escapeHtml(event.title)}</a></h3>
      <p class="meta">${escapeHtml(event.place)} · 事件 ${event.id}</p>
      <a class="button small" href="#report/${event.id}">補充照片</a>
    </article>`).join("")}</div>`;
}

function renderMap() {
  const events = filterEvents();
  const groups = mapGroups(events);
  const selected = groups.find(group => group.key === mapSelection)
    || groups.find(group => group.entries.some(event => event.id === currentId)) || groups[0];
  const total = valuesFor(events, mapPhotos);
  const markerLabels = groups.map(group => {
    const value = valuesFor(group.entries, mapPhotos);
    const pending = group.entries.every(event => !P03.photos(event).length);
    const text = pending ? "?" : mapFilter.metric === "severity" ? value.severity?.toFixed(1) || "—" : value[mapFilter.metric];
    const label = group.title + "，" + (pending ? "待影像佐證" : mapSummary(value));
    return `<button class="map-marker ${pending ? "unverified" : ""}" type="button" data-action="map-marker" data-value="${escapeHtml(group.key)}"
      style="left:${group.x / 9.4}%;top:${group.y / 6.5}%" title="${escapeHtml(label)}"
      aria-label="${escapeHtml(label)}" aria-pressed="${selected?.key === group.key}">${text}</button>`;
  }).join("");
  return `<section class="map-page">
    ${pageHeading(REGION.name + "行人熱點", "點選事件，下方街道地圖會移到該處")}
    <details class="panel filter-panel"><summary>篩選條件</summary><div class="map-filters">
      <label>鄉鎮市<select id="map-district" data-map="district">${options([["", "全部"], ...P03.districts], mapFilter.district)}</select></label>
      <label>問題類型<select id="map-category" data-map="category">${options([["", "全部"], ...P03.categories], mapFilter.category)}</select></label>
      <label>時段<select id="map-period" data-map="period">${options([["all", "全部"], ["today", "今天"], ["morning", "今天 10:00 前"]], mapFilter.period)}</select></label>
      <label>指標<select id="map-metric" data-map="metric">${options(Object.entries(metricLabels), mapFilter.metric)}</select></label>
      <label>層級<select id="map-level" data-map="level">${options(Object.entries(levelLabels), mapFilter.level)}</select></label>
      <label class="checkbox"><input id="map-pending" type="checkbox" data-map="pending"${mapFilter.pending ? " checked" : ""}> 顯示待影像佐證</label>
    </div></details>
    <div class="map-grid">
      <div class="map-card">
        <div class="map-surface"><canvas id="map-canvas" width="940" height="650" aria-hidden="true"></canvas>
          <div class="marker-layer" aria-label="地圖點位">${markerLabels}</div><span class="map-north" aria-hidden="true">↑ 北</span></div>
        <div class="map-legend"><span><i class="dot"></i> 影像佐證</span><span><i class="dot pending"></i> 待影像佐證</span><span>— 資料不足</span></div>
        <div class="map-footer">${total.events} 件有影像佐證 · ${total.count} 筆影像回報 · ${total.pending} 件待影像佐證</div>
      </div>
      <aside class="panel map-detail" aria-label="地圖事件明細">${mapDetail(selected)}</aside>
    </div>
    ${groups.length ? `<div class="map-list" aria-label="可選地圖項目">${groups.map(group =>
      btn(escapeHtml(group.title), "map-marker", `data-value="${escapeHtml(group.key)}" aria-pressed="${selected?.key === group.key}"`, "small")).join("")}</div>` : ""}
    <p class="meta">待影像佐證的回報不計入熱點統計。${hasPage("data") ? '<a href="#data">查看區域比較</a>' : ""}</p>
  </section>`;
}

function paintMap() {
  const visible = filterEvents().filter(event => mapPhotos(event).length).map(event => ({
    event, reports: mapPhotos(event)
  }));
  drawMap(visible);
}

function districtSummary(district) {
  const events = state.events.filter(event => event.district === district);
  const value = valuesFor(events);
  return { ...value, hasCoverage: value.events > 0 };
}

function trendBars(district, day) {
  const reportRows = state.events.filter(event => event.district === district).flatMap(event => P03.photos(event));
  const sampleDays = [-2, -1, 0].map(offset => P03.shift(day + "T12:00:00", offset * 86400).slice(0, 10));
  const counts = sampleDays.map(date => reportRows.filter(row => row.time.startsWith(date)).length);
  const peak = Math.max(1, ...counts);
  return `<div class="trend-bars">${sampleDays.map((date, index) => `<div class="trend-row">
    <span>${date.slice(5).replace("-", "/")}</span><div class="bar-track"><span style="width:${counts[index] / peak * 100}%"></span></div>
    <strong>${counts[index]}</strong></div>`).join("")}</div>`;
}

function rankings(district) {
  const counts = new Map();
  for (const event of state.events.filter(entry => entry.district === district)) {
    const count = P03.photos(event).length;
    if (count) counts.set(event.category, (counts.get(event.category) || 0) + count);
  }
  const rows = [...counts].sort((first, second) => second[1] - first[1]);
  return `<ol class="ranking">${rows.map(([category, count]) => `<li><span>${escapeHtml(category)}</span><strong>${count} 筆</strong></li>`).join("")}</ol>`;
}

function renderData() {
  const stats = compare.map(districtSummary);
  const values = [
    ["影像佐證事件", value => value.events + " 件"],
    ["影像回報／觀察量", value => value.count + " 筆"],
    ["關注程度／共同經歷", value => value.attention + " 筆"],
    ["通行阻礙程度（0–5）", value => value.severity === null ? "資料不足" : value.severity.toFixed(1)],
    ["安全風險", () => "資料不足"],
    ["證實持續性", () => "資料不足"],
    ["發生頻率", () => "資料不足"],
    ["影響範圍", () => "資料不足"],
    ["資料覆蓋率", () => "資料不足"],
    ["綜合指數", () => "資料不足"]
  ].slice(0, SITE.demo ? 10 : 4);
  const unit = (value, format) => value.hasCoverage ? format(value) : "資料不足";
  return `<section class="data-page">
    ${pageHeading("區域數據比較", say("依這台裝置看得到的回報統計，包含示範事件", "虛構示範回報 · 資料不足以灰色顯示"), '<a class="button" href="#map">探索地圖</a>')}
    <div class="form-actions compare-select panel">
      <label>區域一<select id="compare-first" data-compare="0">${options(P03.districts, compare[0])}</select></label>
      <label>區域二<select id="compare-second" data-compare="1">${options(P03.districts, compare[1])}</select></label>
    </div>
    <div class="table-wrap panel"><table class="compare-table">
      <caption>只計入有照片的回報</caption><thead><tr><th scope="col">指標</th>${compare.map(district => `<th scope="col">${district}</th>`).join("")}</tr></thead>
      <tbody>${values.map(([label, format]) => `<tr><th scope="row">${label}</th>${stats.map(value => {
        const display = unit(value, format);
        return `<td class="${display === "資料不足" ? "no-data" : ""}">${display}</td>`;
      }).join("")}</tr>`).join("")}</tbody>
    </table></div>
    <div class="comparison-notes"><p>待影像佐證另列　${compare.map((district, index) =>
      district + " " + stats[index].pending + " 件").join(" · ")}</p><p>阻礙程度是平均分數，沒有評分的事件不列入。</p></div>
    <div class="comparison-panels">${compare.map((district, index) => `<section class="panel"><h2>${district}・近三日回報趨勢</h2>
      ${stats[index].hasCoverage ? trendBars(district, state.time.slice(0, 10)) : '<p class="empty">資料不足</p>'}
      <h3>問題類型排名</h3>${stats[index].hasCoverage ? rankings(district) : '<p class="meta">資料不足</p>'}</section>`).join("")}</div>
  </section>`;
}

function renderProfile() {
  const records = state.events.flatMap(event => event.observations.filter(row => row.person === state.person).map(row => ({ event, ...row })))
    .sort((first, second) => second.time.localeCompare(first.time));
  const wallet = state.wallets[state.person];
  const progress = wallet.days[state.time.slice(0, 10)];
  const pending = (state.pendingReviews || []).filter(row => row.person === state.person);
  return `<section class="narrow-page">
    ${pageHeading("我的回報紀錄", say("只顯示這台裝置的回報", P03.people[state.person] + " · 本機示範帳號"), say("", '<a class="button" href="#settings">切換帳號</a>'))}
    ${!hasPage("warehouse") ? "" : `<div class="panel"><h2>今天的獎勵</h2>
      <p>合格回報 <strong>${progress?.count || 0}</strong> 次 · 當日回報點數 <strong>${progress?.points || 0}／1,000</strong></p>
      <p class="meta"><a href="#warehouse">查看倉庫</a></p>
    </div>`}
    <div class="panel"><h2>送出的回報</h2><ol class="observations">
      ${records.map(row => `<li>${showTime(row.time)} <a href="#event/${row.event.id}">${escapeHtml(row.event.title)}</a>
        <span>${row.kind === "text" ? "文字回報" : row.kind === "repeat" ? "再次觀察" : "影像佐證"}</span></li>`).join("") || '<li>還沒有回報。<a href="#report/new">現在回報</a></li>'}
    </ol></div>
    ${pending.length ? `<div class="panel"><h2>待比對／待審紀錄</h2><ol class="observations">
      ${pending.map(row => `<li>${showTime(row.time)} <strong>${row.code === "review" ? "疑似異常待審" : "待比對"}</strong>
        <span>${escapeHtml(row.place)} · ${escapeHtml(row.description)}</span></li>`).join("")}</ol></div>` : ""}
  </section>`;
}

function demoSettings() {
  return `<div class="panel field-stack">
      <h2>展示工具</h2>
      <label>示範帳號<select id="setting-person">${options(Object.entries(P03.people), state.person)}</select></label>
      <label>示範時間（台北）<input id="setting-time" type="datetime-local" step="1" value="${escapeHtml(state.time)}"></label>
      <label class="checkbox"><input id="setting-location" type="checkbox"${state.locationEnabled ? " checked" : ""}> 開啟論壇的模擬定位</label>
      <label>重設情境後的種子<select id="seed-choice">
        ${options([["normal", "基本情境・從第 1 次開始"], ["fifth", "已完成 4 次・下一次第 5 次"], ["sixth", "已完成 5 次・下一次第 6 次"],
          ["cap-near", "已得 950 點・再一次達上限"], ["cap", "已達 1,000 點・仍可受理"]], state.scenario)}
      </select></label>
      <p class="meta">重設會清除展示模式的新回報、留言與偏好。展示模式和一般模式的資料分開存放。</p>
      <div>${btn("重設示範情境", "reset", "", "danger")} <span id="settings-result" class="meta" role="status"></span></div>
    </div>`;
}

function renderSettings() {
  const homes = [["forum", "論壇"], ["map", "地圖"], ["data", "數據"]].filter(([id]) => hasPage(id));
  return `<section class="narrow-page">
    ${pageHeading("設定", say("偏好與資料備份", "示範情境與本機偏好"))}
    <div class="panel field-stack">
      <label>打開網站時先看<select id="setting-home">${options(homes, state.home)}</select></label>
    </div>
    ${dataPanel()}
    ${SITE.demo ? demoSettings() : ""}
    <p class="meta">${SITE.name} ${P03.version} · ${REGION.fullName}</p>
  </section>`;
}

const marketEntries = {
  priced: { label: "定價", icon: "🚧", title: "三角錐", detail: "賣家標價 80 點", action: "檢視定價" },
  swap: { label: "交換", icon: "🚉", title: "迷你車站", detail: "求換 1 個街道寶箱", action: "檢視交換" },
  bid: { label: "競價", icon: "🚦", title: "紅綠燈隊長", detail: "目前最高價 160 點", action: "檢視競價" }
};

function renderWarehouse() {
  const wallet = state.wallets[state.person];
  const inventory = type => type.items.map(([icon, title], index) => ({
    title, icon, rarity: P03.rarity[index], count: wallet.items[type.id + "-" + index] || 0
  }));
  const types = P03.series.map(type => ({ ...type, holdings: inventory(type) }));
  const showItems = list => `<div class="inventory">${list.map(item => `<article class="item ${item.count ? "" : "unowned"}">
    <div class="item-art" aria-hidden="true"><span>${item.icon}</span></div>
    <h3>${item.title}</h3><p class="meta">${item.rarity} · ${item.count ? "持有 × " + item.count : "尚未取得"}</p>
  </article>`).join("")}</div>`;
  const contents = {
    items: () => {
      const owned = types.flatMap(type => type.holdings).filter(item => item.count);
      return owned.length ? showItems(owned) : '<p class="empty">尚未收藏物品。可前往寶箱開箱。</p>';
    },
    boxes: () => `${openedItem ? `<div id="box-result" class="receipt success box-result" role="status">
      <div class="item-art" aria-hidden="true">${openedItem.icon}</div><div><span class="meta">開箱獲得</span><h2>${openedItem.name}</h2><p>${openedItem.rarity}</p></div>
    </div>` : ""}
    <div class="inventory">${P03.series.map(type => {
      const held = wallet.boxes.filter(box => box === type.id).length;
      return `<article class="item"><div class="item-art box-art" aria-hidden="true">${type.id === "street" ? "📦" : "🎁"}</div>
      <h3>${type.box}</h3><p class="meta">持有 × ${held}</p><div class="form-actions">
      ${btn("開箱", "open-box", `data-value="${type.id}" ${held ? "" : "disabled"}`, "primary small")}
      ${btn("查看交易", "box-market", "", "quiet small")}</div></article>`;
    }).join("")}</div>
    <details><summary>公開基礎掉率</summary>${P03.series.map(type =>
      `<p><strong>${type.name}</strong>　${type.items.map((item, index) => item[1] + " " + P03.odds[index] + "%").join(" · ")}</p>`).join("")}
      ${say("", '<p class="meta">展示模式使用固定開箱順序。</p>')}</details>`,
    collection: () => types.map(type => `<section class="collection-group">
      <h2>${type.name} <span class="status">${type.holdings.filter(item => item.count).length}／${type.holdings.length}</span></h2>
      ${showItems(type.holdings)}</section>`).join(""),
    market: () => `<p class="notice-inline">市集展示 · 交易尚未開放</p>
      ${marketNote ? `<p class="market-note" role="status">${marketNote}</p>` : ""}
      <div class="inventory">${Object.entries(marketEntries).map(([key, entry]) => `<article class="item">
        <span class="status">${entry.label}</span><div class="item-art" aria-hidden="true">${entry.icon}</div>
        <h3>${entry.title}</h3><p class="meta">${entry.detail}</p>${btn(entry.action, "market-entry", `data-value="${key}"`, "small")}
      </article>`).join("")}</div>`
  };
  return `<section class="warehouse-page">
    ${pageHeading("我的倉庫", say("回報得到的收藏與點數", P03.people[state.person] + " · 收藏與模擬獎勵"), `<span class="points">${wallet.points.toLocaleString("zh-TW")} 點</span>`)}
    <div class="tabs" aria-label="倉庫分類">${[["items", "物品"], ["boxes", "寶箱"], ["collection", "圖鑑"], ["market", "市集"]]
      .map(([tab, label]) => btn(label, "warehouse-tab", `data-value="${tab}" aria-pressed="${tab === warehouseTab}"`)).join("")}</div>
    <div class="warehouse-content">${contents[warehouseTab]()}</div>
  </section>`;
}

// 窄螢幕時點位會疊在一起，點到的會是另一個事件。這裡把太近的點位推開，
// 讓每個點位至少有自己的一塊可點範圍（點位位置只做顯示上的微調）。
function spreadMarkers() {
  const layer = $(".marker-layer");
  if (!layer) return;
  const markers = $$(".map-marker", layer);
  const box = layer.getBoundingClientRect();
  if (!box.width) return;
  const spots = markers.map(marker => {
    marker.style.marginLeft = marker.style.marginTop = "0px";
    return { marker, x: parseFloat(marker.style.left) / 100 * box.width, y: parseFloat(marker.style.top) / 100 * box.height, dx: 0, dy: 0 };
  });
  const gap = (markers[0]?.offsetWidth || 32) + 4;
  for (let round = 0; round < 40; round++) {
    let moved = false;
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i], b = spots[j];
      let vx = (b.x + b.dx) - (a.x + a.dx), vy = (b.y + b.dy) - (a.y + a.dy);
      let d = Math.hypot(vx, vy);
      if (d >= gap) continue;
      if (d < .01) { vx = 0; vy = 1; d = 1; }
      const push = (gap - d) / 2 + .5;
      a.dx -= vx / d * push; a.dy -= vy / d * push;
      b.dx += vx / d * push; b.dy += vy / d * push;
      moved = true;
    }
    if (!moved) break;
  }
  const half = gap / 2;
  for (const spot of spots) {
    const x = Math.min(box.width - half, Math.max(half, spot.x + spot.dx));
    const y = Math.min(box.height - half, Math.max(half, spot.y + spot.dy));
    spot.marker.style.marginLeft = (x - spot.x).toFixed(1) + "px";
    spot.marker.style.marginTop = (y - spot.y).toFixed(1) + "px";
  }
}
window.addEventListener("resize", () => { if (currentView === "map") spreadMarkers(); });

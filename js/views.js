"use strict";

let mapSelection = "";
const levelLabels = { city: "縣市", district: "鄉鎮市區", event: "事件" };
const metricLabels = { count: "影像回報量", attention: "共同經歷" };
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
    if (mapFilter.district && !event.district.startsWith(mapFilter.district)) return false;
    if (mapFilter.category && event.category !== mapFilter.category) return false;
    if (!mapFilter.pending && !P03.photos(event).length) return false;
    return event.observations.some(inMapPeriod);
  });
}

function mapGroupKey(event, level) {
  if (level === "city") return countyOf(event.district);
  if (level === "district") return event.district;
  return event.id;
}

// 地區選單：先選整個縣市，也可以選到鄉鎮市區
function areaOptions(active) {
  return COUNTIES.map(({ name }) => `<optgroup label="${name}">${options([[name, name + "（全部）"],
    ...TOWNS.filter(town => town.county === name).map(town => [town.name, town.name])], active)}</optgroup>`).join("");
}

function mapGroups(events) {
  const values = new Map();
  for (const event of events) {
    const key = mapGroupKey(event, mapFilter.level);
    if (!values.has(key)) values.set(key, []);
    values.get(key).push(event);
  }
  return Array.from(values, ([key, entries]) => {
    const center = mapFilter.level === "event" ? entries[0].coords : [...COUNTIES, ...TOWNS].find(area => area.name === key);
    return {
      key, entries, title: mapFilter.level === "event" ? entries[0].title : key,
      ...projectTown(center)
    };
  });
}

function valuesFor(events, photoRows = P03.photos) {
  const evidenced = events.filter(event => photoRows(event).length);
  const counts = evidenced.map(event => ({ ...P03.metrics(event), photos: photoRows(event).length }));
  return {
    events: evidenced.length,
    count: counts.reduce((sum, count) => sum + count.photos, 0),
    attention: counts.reduce((sum, count) => sum + count.experiences, 0),
    pending: events.filter(event => !P03.photos(event).length).length
  };
}

function mapSummary(value) {
  if (mapFilter.metric === "attention") return value.attention + " 筆共同經歷";
  return value.count + " 筆影像回報";
}

function mapDetail(group) {
  if (!group) return '<p class="empty">目前沒有符合條件的事件。</p>';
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
    const text = pending ? "?" : value[mapFilter.metric];
    const label = group.title + "，" + (pending ? "待影像佐證" : mapSummary(value));
    return `<button class="map-marker ${pending ? "unverified" : ""}" type="button" data-action="map-marker" data-value="${escapeHtml(group.key)}"
      style="left:${group.x / 9.4}%;top:${group.y / 6.5}%" title="${escapeHtml(label)}"
      aria-label="${escapeHtml(label)}" aria-pressed="${selected?.key === group.key}">${text}</button>`;
  }).join("");
  return `<section class="map-page">
    ${pageHeading(REGION.name + "行人熱點", "點選圓點，下方街道地圖會移到該處")}
    <details class="panel filter-panel"><summary>篩選條件</summary><div class="map-filters">
      <label>地區<select id="map-district" data-map="district"><option value="">全臺</option>${areaOptions(mapFilter.district)}</select></label>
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
        <div class="map-legend"><span><i class="dot"></i> 影像佐證</span><span><i class="dot pending"></i> 待影像佐證</span></div>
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
  const events = state.events.filter(event => event.district.startsWith(district));
  const value = valuesFor(events);
  return { ...value, hasCoverage: value.events > 0 };
}

function trendBars(district, day) {
  const reportRows = state.events.filter(event => event.district.startsWith(district)).flatMap(event => P03.photos(event));
  const sampleDays = [-2, -1, 0].map(offset => P03.shift(day + "T12:00:00", offset * 86400).slice(0, 10));
  const counts = sampleDays.map(date => reportRows.filter(row => row.time.startsWith(date)).length);
  const peak = Math.max(1, ...counts);
  return `<div class="trend-bars">${sampleDays.map((date, index) => `<div class="trend-row">
    <span>${date.slice(5).replace("-", "/")}</span><div class="bar-track"><span style="width:${counts[index] / peak * 100}%"></span></div>
    <strong>${counts[index]}</strong></div>`).join("")}</div>`;
}

function rankings(district) {
  const counts = new Map();
  for (const event of state.events.filter(entry => entry.district.startsWith(district))) {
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
    ["關注程度／共同經歷", value => value.attention + " 筆"]
  ];
  const unit = (value, format) => value.hasCoverage ? format(value) : "資料不足";
  return `<section class="data-page">
    ${pageHeading("區域數據比較", "依這台裝置上的回報統計", '<a class="button" href="#map">探索地圖</a>')}
    <div class="form-actions compare-select panel">
      <label>區域一<select id="compare-first" data-compare="0">${areaOptions(compare[0])}</select></label>
      <label>區域二<select id="compare-second" data-compare="1">${areaOptions(compare[1])}</select></label>
    </div>
    <div class="table-wrap panel"><table class="compare-table">
      <caption>只計入有照片的回報</caption><thead><tr><th scope="col">指標</th>${compare.map(district => `<th scope="col">${district}</th>`).join("")}</tr></thead>
      <tbody>${values.map(([label, format]) => `<tr><th scope="row">${label}</th>${stats.map(value => {
        const display = unit(value, format);
        return `<td class="${display === "資料不足" ? "no-data" : ""}">${display}</td>`;
      }).join("")}</tr>`).join("")}</tbody>
    </table></div>
    <div class="comparison-notes"><p>待影像佐證另列　${compare.map((district, index) =>
      district + " " + stats[index].pending + " 件").join(" · ")}</p></div>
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
  return `<section class="narrow-page">
    ${pageHeading("我的回報紀錄", "只顯示這台裝置的回報")}
    ${!hasPage("warehouse") ? "" : `<div class="panel"><h2>今天的獎勵</h2>
      <p>合格回報 <strong>${progress?.count || 0}</strong> 次 · 當日回報點數 <strong>${progress?.points || 0}／1,000</strong></p>
      <p class="meta"><a href="#warehouse">查看倉庫</a></p>
    </div>`}
    <div class="panel"><h2>送出的回報</h2><ol class="observations">
      ${records.map(row => `<li>${showTime(row.time)} <a href="#event/${row.event.id}">${escapeHtml(row.event.title)}</a>
        <span>${row.kind === "text" ? "文字回報" : row.kind === "repeat" ? "再次觀察" : "影像佐證"}</span></li>`).join("") || '<li>還沒有回報。<a href="#report/new">現在回報</a></li>'}
    </ol></div>
  </section>`;
}

function renderSettings() {
  const homes = [["forum", "論壇"], ["map", "地圖"], ["data", "數據"]].filter(([id]) => hasPage(id));
  return `<section class="narrow-page">
    ${pageHeading("設定", "偏好與資料備份")}
    <div class="panel field-stack">
      <label>打開網站時先看<select id="setting-home">${options(homes, state.home)}</select></label>
    </div>
    ${dataPanel()}
    <p class="meta">${SITE.name} ${P03.version}</p>
  </section>`;
}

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
      ${btn("開箱", "open-box", `data-value="${type.id}" ${held ? "" : "disabled"}`, "primary small")}</div></article>`;
    }).join("")}</div>
    <details><summary>公開基礎掉率</summary>${P03.series.map(type =>
      `<p><strong>${type.name}</strong>　${type.items.map((item, index) => item[1] + " " + P03.odds[index] + "%").join(" · ")}</p>`).join("")}</details>`,
    collection: () => types.map(type => `<section class="collection-group">
      <h2>${type.name} <span class="status">${type.holdings.filter(item => item.count).length}／${type.holdings.length}</span></h2>
      ${showItems(type.holdings)}</section>`).join("")
  };
  return `<section class="warehouse-page">
    ${pageHeading("我的倉庫", "回報得到的收藏與點數", `<span class="points">${wallet.points.toLocaleString("zh-TW")} 點</span>`)}
    <div class="tabs" aria-label="倉庫分類">${[["items", "物品"], ["boxes", "寶箱"], ["collection", "圖鑑"]]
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

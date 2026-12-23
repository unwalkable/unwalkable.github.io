"use strict";

// 解開 regions/taiwan/towns.js 的界線，換成經緯度。
const [COUNTIES, TOWNS] = (() => {
  const { scale, origin, counties, towns, arcs } = window.TAIWAN;
  const lines = arcs.split(";").map(text => {
    const numbers = text.split(",").map(Number), points = [];
    for (let i = 0, x = 0, y = 0; i < numbers.length; i += 2) {
      x += numbers[i]; y += numbers[i + 1];
      points.push([x * scale[0] + origin[0], y * scale[1] + origin[1]]);
    }
    return points;
  });
  const ring = list => list.flatMap((index, order) => {
    const line = index < 0 ? [...lines[~index]].reverse() : lines[index];
    return order ? line.slice(1) : line;
  });
  const shapes = polygons => polygons.map(polygon => polygon.map(ring));
  const area = points => points.reduce((sum, [x, y], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    return sum + x * y2 - x2 * y;
  }, 0) / 2;
  // 最大那一塊的重心，用來放縣市名稱與點位
  const middle = polygons => {
    const points = polygons.map(polygon => polygon[0]).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
    const [ox, oy] = points[0], size = area(points);
    let lon = 0, lat = 0;
    points.forEach(([x, y], i) => {
      const [x2, y2] = points[(i + 1) % points.length];
      const cross = (x - ox) * (y2 - oy) - (x2 - ox) * (y - oy);
      lon += (x + x2 - 2 * ox) * cross; lat += (y + y2 - 2 * oy) * cross;
    });
    return { lon: ox + lon / (6 * size), lat: oy + lat / (6 * size) };
  };
  const box = polygons => {
    const points = polygons.flatMap(polygon => polygon[0]);
    const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  return [
    counties.map(([name, list]) => { const polygons = shapes(list); return { name, polygons, ...middle(polygons) }; }),
    towns.map(([county, town, list]) => { const polygons = shapes(list); return { name: county + town, county, town, polygons, box: box(polygons), ...middle(polygons) }; })
  ];
})();

const countyOf = district => COUNTIES.find(county => district.startsWith(county.name))?.name || "";

// 找出座標落在哪個鄉鎮市區。界線有簡化，岸邊差一點的位置算進 300 公尺內最近的一區；更遠就回傳空字串。
function townAt({ lat, lon }) {
  const inRing = points => points.reduce((hit, [x1, y1], i) => {
    const [x2, y2] = points[(i || points.length) - 1];
    return (y1 > lat) !== (y2 > lat) && lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1 ? !hit : hit;
  }, false);
  const pad = .004;
  const near = TOWNS.filter(({ box }) => lon > box[0] - pad && lon < box[2] + pad && lat > box[1] - pad && lat < box[3] + pad);
  const inside = near.find(town => town.polygons.some(([outer, ...holes]) => inRing(outer) && !holes.some(inRing)));
  if (inside) return inside.name;
  const kx = 111195 * Math.cos(lat * Math.PI / 180), ky = 111195;
  let best = 300, name = "";
  for (const town of near) for (const polygon of town.polygons) for (const points of polygon) {
    for (let i = 1; i < points.length; i++) {
      const ax = (points[i - 1][0] - lon) * kx, ay = (points[i - 1][1] - lat) * ky;
      const dx = (points[i][0] - lon) * kx - ax, dy = (points[i][1] - lat) * ky - ay;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const distance = Math.hypot(ax + t * dx, ay + t * dy);
      if (distance < best) { best = distance; name = town.name; }
    }
  }
  return name;
}

const Geo = {
  position: null, request: 0, message: "",
  point: event => event.coords,
  distance(a, b) {
    const r = Math.PI / 180;
    const h = Math.sin((a.lat - b.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((a.lon - b.lon) * r / 2) ** 2;
    return 12742017.6 * Math.asin(Math.min(1, Math.sqrt(h)));
  },
  clear() {
    this.request++;
    this.position = null;
    this.message = "";
  },
  use(point) {
    if (currentView === "report" && draft?.busy) return;
    this.clear();
    const town = townAt(point);
    if (!town) {
      // 範圍外的位置不可沿用前一次的座標。
      if (currentView === "report" && draft) { draft.coords = null; draft.showGeo = true; }
      this.message = "這個位置不在" + REGION.fullName + "，請在地圖上點選地點";
      return render();
    }
    this.position = point;
    state.locationEnabled = true;
    Atlas.show(point, Math.max(17, Atlas.map?.getZoom() || 0));
    if (currentView === "report" && draft) {
      draft.coords = point;
      draft.district = town;
      draft.error = "";
    }
    render();
  },
  locate() {
    if (currentView === "report" && draft?.busy) return;
    const id = ++this.request;
    const fail = () => {
      if (id !== this.request) return;
      this.message = "定位失敗，請在地圖上點選位置";
      if (currentView === "report" && draft) draft.showGeo = true;
      if (currentView === "forum") return go("map");
      render();
    };
    if (!navigator.geolocation) return fail();
    this.message = "正在定位…";
    render();
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (id === this.request) this.use({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy });
    }, fail, { enableHighAccuracy: true, timeout: 12000 });
  },
  controls() {
    const map = currentView === "map";
    const slot = $(map ? ".map-grid" : "#geo-slot");
    if (!slot || slot.hidden) return;
    const point = this.position;
    const status = point ? (point.accuracy != null ? "裝置定位 ±" + Math.round(point.accuracy) + " 公尺" : "手動選點") + " · " + townAt(point) : "可用裝置定位，或在地圖上點選";
    const center = point || Atlas.center();
    slot.insertAdjacentHTML(map ? "afterend" : "afterbegin", `<div class="panel geo">${map ? "<h2>街道地圖</h2>" : ""}
      <button type="button" class="button primary" id="gps">裝置定位</button> <span role="status" class="meta">${this.message || status}</span>
      <div id="atlas-slot"></div>
      <details class="advanced"><summary>輸入座標</summary><div class="field-grid">
        <label>緯度<input id="lat" type="number" step="any" value="${center.lat.toFixed(6)}"></label>
        <label>經度<input id="lon" type="number" step="any" value="${center.lon.toFixed(6)}"></label></div>
        <button type="button" class="button" id="apply">套用座標</button></details></div>`);
    $("#gps").onclick = () => this.locate();
    $("#apply").onclick = () => {
      const lat = $("#lat").valueAsNumber, lon = $("#lon").valueAsNumber;
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return alert("請填入有效經緯度");
      this.use({ lat, lon });
    };
    Atlas.mount($("#atlas-slot"), map ? filterEvents() : []);
  }
};

// 街道地圖（Leaflet＋OpenStreetMap）。畫面重畫時沿用同一張地圖，才不會每次重新載入。
const Atlas = {
  map: null, marks: null, view: null,
  center() {
    const center = this.map?.getCenter();
    return center ? { lat: center.lat, lon: center.lng } : this.view?.point || REGION.center;
  },
  show(point, zoom = 17) {
    this.view = { point, zoom };
    this.map?.setView([point.lat, point.lon], zoom, { animate: false });
  },
  mount(slot, events) {
    if (!this.map) {
      this.box = document.createElement("div");
      this.box.id = "atlas";
      this.box.setAttribute("aria-label", "街道地圖，點選可設定位置");
      slot.append(this.box);
      const start = this.view || { point: REGION.center, zoom: REGION.zoom };
      this.map = L.map(this.box, { zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false })
        .setView([start.point.lat, start.point.lon], start.zoom);
      this.map.attributionControl.setPrefix("");
      this.tiles = L.tileLayer(SITE.tiles, {
        maxZoom: 19, referrerPolicy: "strict-origin-when-cross-origin",
        attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap 貢獻者</a>'
      }).addTo(this.map);
      this.marks = L.layerGroup().addTo(this.map);
      this.map.on("click", ({ latlng }) => Geo.use({ lat: latlng.lat, lon: latlng.wrap().lng }));
    } else {
      slot.append(this.box);
      this.map.invalidateSize({ animate: false });
    }
    this.marks.clearLayers();
    for (const event of events) {
      L.marker([event.coords.lat, event.coords.lon], {
        title: event.title, alt: event.title,
        icon: L.divIcon({ className: "atlas-pin" + (P03.photos(event).length ? "" : " pending"), iconSize: [26, 26] })
      }).on("click", () => go("event", event.id)).addTo(this.marks);
    }
    if (Geo.position) L.circleMarker([Geo.position.lat, Geo.position.lon],
      { radius: 9, color: "#fff", weight: 3, fillColor: "#2165c6", fillOpacity: 1, interactive: false }).addTo(this.marks);
  }
};

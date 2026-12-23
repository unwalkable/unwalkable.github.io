"use strict";

// 全臺概覽圖：包含澎湖、金門、連江，位置與比例都照實際經緯度。
const projectTown = ({ lat, lon }) => ({ x: 215 + (lon - 118.2) * 122.4, y: 22 + (26.42 - lat) * 133.6 });

function drawMap(visible) {
  const ctx = $("#map-canvas").getContext("2d");
  ctx.clearRect(0, 0, 940, 650);
  ctx.fillStyle = "#d9e8ea";
  ctx.fillRect(0, 0, 940, 650);
  const counts = new Map();
  for (const { event, reports } of visible) {
    const county = countyOf(event.district);
    counts.set(county, (counts.get(county) || 0) + reports.length);
  }
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = "#8fa596";
  for (const county of COUNTIES) {
    const count = counts.get(county.name) || 0;
    ctx.fillStyle = count >= 3 ? "#f3c987" : count ? "#f9e6bd" : "#f4f7f0";
    ctx.beginPath();
    for (const polygon of county.polygons) for (const ring of polygon) {
      ring.forEach(([lon, lat], i) => { const { x, y } = projectTown({ lon, lat }); ctx[i ? "lineTo" : "moveTo"](x, y); });
      ctx.closePath();
    }
    ctx.fill("evenodd");
    ctx.stroke();
  }
}

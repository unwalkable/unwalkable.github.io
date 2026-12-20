"use strict";

function drawMap(visible) {
  const ctx = $("#map-canvas").getContext("2d");
  ctx.fillStyle = "#d9e8ea";
  ctx.fillRect(0, 0, 940, 650);
  const counts = new Map();
  for (const { event, reports } of visible) counts.set(event.district, (counts.get(event.district) || 0) + reports.length);
  const active = new Set(filterEvents().map(event => event.district));
  ctx.lineJoin = "round";
  for (const town of window.TOWNS) {
    ctx.beginPath();
    for (const [x, y] of town.shape) ctx.lineTo(x, y);
    ctx.closePath();
    const count = counts.get(town.name) || 0;
    ctx.fillStyle = count >= 3 ? "#f3c987" : count ? "#f9e6bd" : "#f4f7f0";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#9db3a4";
    ctx.stroke();
  }
  ctx.textAlign = "center";
  for (const town of window.TOWNS) {
    const strong = active.has(town.name);
    ctx.font = (strong ? "700 25px " : "500 21px ") + '"Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#ffffffd9";
    const label = REGION.townLabels?.[town.name];
    const y = label?.y ?? town.y + (strong ? 36 : 7);
    const x = label?.x ?? town.x;
    ctx.strokeText(town.name, x, y);
    ctx.fillStyle = strong ? "#1f4536" : "#6b7d72";
    ctx.fillText(town.name, x, y);
  }
  ctx.font = '500 23px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  ctx.fillStyle = "#587f88";
  if (REGION.sea) ctx.fillText(REGION.sea.text, REGION.sea.x, REGION.sea.y);
}

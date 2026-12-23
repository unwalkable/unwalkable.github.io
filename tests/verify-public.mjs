// 自動測試：從第一次來的訪客開始，走過每個功能。用法：node tests/verify-public.mjs http://127.0.0.1:8765/
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
if (process.env.P03_ISOLATED_QA !== "1") throw Error("Use an isolated Chrome test profile only");
const base = process.argv[2], debug = process.env.P03_DEBUG_URL || "http://127.0.0.1:9229";
const delay = ms => new Promise(done => setTimeout(done, ms));
const target = await (await fetch(debug + "/json/new?about:blank", { method: "PUT" })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(done => socket.addEventListener("open", done, { once: true }));
let counter = 0, failures = 0; const pending = new Map(), errors = [];
socket.addEventListener("message", ({ data }) => {
  const packet = JSON.parse(data);
  if (packet.method === "Runtime.exceptionThrown") errors.push(packet.params.exceptionDetails.exception?.description);
  if (packet.method === "Log.entryAdded" && packet.params.entry.level === "error" && !packet.params.entry.url?.startsWith("https://tile.openstreetmap.org/")) errors.push(packet.params.entry.text + " " + packet.params.entry.url);
  if (packet.method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept: true });
  pending.get(packet.id)?.(packet);
});
const send = (method, params = {}) => new Promise((done, fail) => {
  const id = ++counter; pending.set(id, packet => packet.error ? fail(Error(packet.error.message)) : done(packet.result));
  socket.send(JSON.stringify({ id, method, params }));
});
const run = async expression => {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw Error(exceptionDetails.exception?.description);
  return result.value;
};
const wait = async expression => { for (let i = 0; i < 70; i++) { if (await run(expression)) return; await delay(70); } throw Error("逾時：" + expression); };
const open = async hash => { await run(`location.hash=${JSON.stringify(hash)}`); await delay(150); };
const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.innerText||""`);
const click = async selector => { await run(`document.querySelector(${JSON.stringify(selector)}).click()`); await delay(120); };
const field = async (selector, value) => { await run(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};for(const n of ["input","change"])el.dispatchEvent(new Event(n,{bubbles:true}))})()`); await delay(80); };
const check = async (label, body) => { try { await body(); console.log("PASS " + label); } catch (error) { failures++; console.error("FAIL " + label + " — " + error.message); } };
const visit = async url => { await send("Page.navigate", { url }); await wait('document.readyState==="complete"&&document.querySelector("#main h1")'); };
const reload = async () => { await send("Page.reload"); await delay(500); await wait('document.readyState==="complete"&&document.querySelector("#main h1")'); };
const at = async (latitude, longitude) => { await send("Browser.grantPermissions", { permissions: ["geolocation"] }); await send("Emulation.setGeolocationOverride", { latitude, longitude, accuracy: 8 }); };
const pick = async files => {
  const { root } = await send("DOM.getDocument"), { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "#photo-file" });
  const before = await run("draft.shots.length");
  await send("DOM.setFileInputFiles", { nodeId, files });
  await wait(`draft.shots.length===${before + files.length}&&document.querySelector("#report-image")?.naturalWidth>0`);
};
const touch = async points => {
  const point = ([x, y]) => [{ x, y, id: 1 }];
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(points[0]) });
  for (const next of points.slice(1)) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(next) }); await delay(30); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await delay(450);
};
const accepted = async words => { await click("#report-submit"); await wait(`document.querySelector("#report-receipt")?.innerText.includes(${JSON.stringify(words)})`); };
const last = field => run("state.events.at(-1)." + field);
for (const name of ["Page", "Runtime", "Log", "DOM"]) await send(name + ".enable");
const size = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
await size(390, 844); await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
await send("Page.addScriptToEvaluateOnNewDocument", { source: "setInterval(()=>document.querySelector('#ask[open] [data-answer=yes]')?.click(),10)" });
await visit(base);
await run("Repository.write(JSON.stringify(P03.seed()))"); await reload();
// 測試照片：在瀏覽器畫出五張不同顏色的 JPG
const folder = mkdtempSync(join(tmpdir(), "renren-")), shots = [];
for (const color of ["#c33", "#3c3", "#33c", "#cc3", "#3cc"]) {
  const data = await run(`(()=>{const c=document.createElement("canvas");c.width=600;c.height=400;const x=c.getContext("2d");x.fillStyle="${color}";x.fillRect(0,0,600,400);return c.toDataURL("image/jpeg")})()`);
  shots.push(join(folder, color.slice(1) + ".jpg")); writeFileSync(shots.at(-1), Buffer.from(data.split(",")[1], "base64"));
}
const taipei = [25.0478, 121.517], hualien = [23.9927, 121.6015];

await check("第一次開啟：沒有任何預設回報，說明怎麼開始", async () => {
  assert.match(await text("main"), /還沒有回報/);
  assert.equal(await run("state.events.length"), 0);
});
await check("22 縣市、368 鄉鎮市區，重名的區分得開", async () => {
  assert.deepEqual(await run("[COUNTIES.length,TOWNS.length,new Set(P03.districts).size]"), [22, 368, 368]);
  const places = [[25.0330, 121.5654, "臺北市信義區"], [25.1283, 121.7419, "基隆市仁愛區"], [24.9537, 121.2256, "桃園市中壢區"], [24.1430, 120.6785, "臺中市中區"],
    [22.9971, 120.2126, "臺南市東區"], [22.6394, 120.3021, "高雄市三民區"], [23.9927, 121.6015, "花蓮縣花蓮市"], [22.7932, 121.1230, "臺東縣臺東市"],
    [23.5655, 119.5663, "澎湖縣馬公市"], [24.4341, 118.3171, "金門縣金城鎮"], [26.1605, 119.9497, "連江縣南竿鄉"], [22.0440, 121.5480, "臺東縣蘭嶼鄉"]];
  for (const [lat, lon, name] of places) assert.equal(await run(`townAt({lat:${lat},lon:${lon}})`), name);
  assert.equal(await run("townAt({lat:35.68,lon:139.76})"), "");
  assert.equal(await run("townAt({lat:24.4798,lon:118.0894})"), "", "廈門不算");
});
await check("空白送出會提示要填什麼", async () => {
  await open("#report/new"); await click("#report-submit");
  assert.match(await text("#form-error"), /請先拍照/);
});
await check("文字回報：要先選位置，送出後標示徵求照片", async () => {
  await open("#report/new/text");
  await field("#report-description", "人行道中斷，只能走車道"); await click('[data-action="tag"]'); await click("#report-submit");
  assert.match(await text("#form-error"), /位置/);
  await at(...taipei); await click("#gps"); await wait("draft.coords");
  await accepted("待影像佐證"); await open("#event/" + await last("id"));
  assert.equal(await last("wanted"), true);
  assert.equal(await last("district"), "臺北市中正區");
  assert.match(await text("main"), /還沒有照片/);
  await click('[data-action="event-tab"][data-value="suggestions"]'); await field("#comment", "補一張轉角的照片");
  await run('document.querySelector("#comment-form").requestSubmit()'); await delay(200);
  assert.match(await text(".messages"), /補一張轉角的照片/, "沒有照片也能給建議");
});
await check("不在臺灣的定位不會被收下", async () => {
  await open("#report/new/text"); await at(35.68, 139.76); await run("draft.coords=null"); await click("#gps");
  await wait('document.querySelector(".geo").innerText.includes("不在臺灣")');
  assert.equal(await run("draft.coords"), null);
  await click('[data-action="tag"]'); await field("#report-description", "x"); await click("#report-submit");
  assert.match(await text("#form-error"), /位置/);
});
await check("標籤不會自動替使用者選；套用範本不覆蓋已寫的內容", async () => {
  await at(...hualien); await open("#forum"); await open("#report/new"); await pick([shots[0]]);
  assert.deepEqual(await run("draft.tags"), []);
  await click('[data-action="fill-template"]'); assert.match(await text("#form-error"), /先選標籤/);
  await field("#report-description", "我自己寫的"); await click('[data-action="tag"][data-value="機車占用"]'); await click('[data-action="fill-template"]');
  assert.match(await run("draft.description"), /^我自己寫的\n機車占用，/);
  assert.doesNotMatch(await run("document.body.textContent"), /AI/);
});
await check("三張照片都能各自遮蔽，遮蔽會燒進送出的影像", async () => {
  await pick([shots[1], shots[2]]);
  for (const index of [1, 2]) {
    await click(`[data-action="show-photo"][data-value="${index}"]`); await wait("document.querySelector('#report-image').naturalWidth>0");
    await click('[data-action="manual-mask"]'); await click('[data-action="add-mask"]');
  }
  assert.deepEqual(await run("draft.shots.map(s=>s.masks.length)"), [0, 1, 1]);
  await click('[data-action="toggle-geo"]'); await click("#gps"); await wait("draft.coords"); await accepted("影像回報已受理");
  const centers = await run(`Promise.all(state.events.at(-1).observations.map(async o=>{const i=new Image();i.src=o.image;await i.decode();const c=document.createElement("canvas");c.width=i.width;c.height=i.height;const x=c.getContext("2d");x.drawImage(i,0,0);return [...x.getImageData(i.width/2,i.height/2,1,1).data].slice(0,3)}))`);
  assert.equal(centers.length, 3);
  assert.ok(centers[0][0] > 180, "第一張沒有遮，保持原色");
  for (const [r, g, b] of centers.slice(1)) assert.ok(r < 80 && g < 80 && b < 90, "第二、三張中央已塗黑");
  assert.equal(await last("district"), "花蓮縣花蓮市");
});
await check("相同照片拒收；同一人 30 分鐘內再次回報暫不受理", async () => {
  const id = await last("id");
  await open("#report/" + id); await pick([shots[0]]); await click("#report-submit"); await wait('document.querySelector("#report-receipt")');
  assert.match(await text("#report-receipt"), /相同照片/);
  await open("#forum"); await open("#report/" + id); await pick([shots[3]]); await click("#report-submit"); await wait('document.querySelector("#report-receipt")');
  assert.match(await text("#report-receipt"), /未滿 10 分鐘/);
  const codes = await run(`(()=>{
    const base=structuredClone(state),event=base.events.at(-1),start=event.created.slice(0,10)+"T10:00:00";
    event.observations.forEach(row=>row.acceptedAt=start);
    return [599,600,1799,1800].map(seconds=>P03.review(structuredClone(base),{eventId:event.id,person:"A",photo:"local-ab",image:"x",tags:[],description:"",place:"",time:P03.shift(start,seconds)}).code);
  })()`);
  assert.deepEqual(codes, ["too-soon", "later", "later", "repeat"]);
});
await check("補照片：文字回報補上照片後仍是同一則", async () => {
  const id = await run("state.events[0].id"); await open("#report/" + id); await pick([shots[4]]); await accepted("已補上影像佐證");
  assert.equal(await run("state.events.length"), 2);
  assert.equal(await run("P03.photos(state.events[0]).length"), 1);
});
await check("附近只列 20 公尺內；關閉定位後清空", async () => {
  await at(...hualien); await open("#forum"); await click('[data-action="sort"][data-value="nearby"]');
  await run("Geo.locate()"); await wait("document.querySelectorAll('[data-event]').length===1");
  await at(hualien[0] + .0002, hualien[1]); await run("Geo.locate()"); await wait("document.querySelectorAll('[data-event]').length===0");
  await at(...hualien); await run("Geo.locate()"); await wait("document.querySelectorAll('[data-event]').length===1");
  await click('[data-action="disable-location"]'); assert.equal(await run("Geo.position"), null);
  await click('[data-action="sort"][data-value="latest"]');
});
await check("留言、回覆、表情與「我也遇過」", async () => {
  await open("#event/" + await last("id"));
  for (const words of ["第一則", "第二則"]) { await field("#comment", words); await run('document.querySelector("#comment-form").requestSubmit()'); await delay(200); }
  await click('[data-action="reply"]'); await field("#comment", "回覆"); await run('document.querySelector("#comment-form").requestSubmit()'); await delay(200);
  await click('[data-action="react"]'); await click('[data-action="experience"]');
  assert.deepEqual(await run("(e=>[e.comments.length,e.comments[2].replyTo!=null,e.comments.some(c=>c.reactions.length===1),e.experiences.length])(state.events.at(-1))"), [3, true, true, 1]);
});
await check("地圖：縣市、鄉鎮市區、事件三層與地區篩選，街道地圖跟著移動", async () => {
  await open("#map"); await click("details.filter-panel summary");
  const count = () => run("document.querySelectorAll('.map-marker').length");
  assert.equal(await count(), 2); await field("#map-level", "event"); assert.equal(await count(), 2);
  await field("#map-district", "花蓮縣"); assert.equal(await count(), 1); await field("#map-district", "臺北市信義區"); assert.equal(await count(), 0);
  await field("#map-district", ""); await field("#map-level", "city"); await click('.map-marker[data-value="花蓮縣"]');
  assert.equal(await run("Math.abs(Atlas.center().lat-23.8)<.4"), true);
  assert.equal(await run("document.querySelectorAll('.atlas-pin').length"), 2);
  assert.match(await run("document.querySelector('#atlas img.leaflet-tile').src"), /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
  assert.equal(await run("document.querySelector('#atlas img.leaflet-tile').referrerPolicy"), "strict-origin-when-cross-origin");
  assert.match(await text("#atlas"), /OpenStreetMap/);
});
await check("在街道地圖上點一下就能選位置", async () => {
  await open("#report/new/text"); await run("Geo.clear();draft.coords=null;Atlas.show({lat:23.9927,lon:121.6015},17);document.querySelector('#atlas').scrollIntoView({block:'center'})");
  const box = await run("(r=>[r.x+r.width/2,r.y+r.height/2])(document.querySelector('#atlas').getBoundingClientRect())");
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: box[0], y: box[1], button: "left", clickCount: 1 });
  await wait("draft.coords"); assert.equal(await run("draft.district"), "花蓮縣花蓮市");
});
await check("數據比較：選縣市或鄉鎮市區", async () => {
  await open("#data"); await field("#compare-first", "花蓮縣花蓮市"); await field("#compare-second", "臺北市");
  assert.match(await text(".compare-table"), /1 件\s+1 件/);
});
await check("寶箱可以打開並收進倉庫", async () => {
  await open("#warehouse"); await click('[data-action="warehouse-tab"][data-value="boxes"]'); await click('[data-action="open-box"]:not(:disabled)'); await wait('document.querySelector("#box-result")');
  assert.equal(await run("Object.values(state.wallets.A.items).reduce((a,b)=>a+b)"), 1);
});
await check("手機翻頁：側欄 ← 最新 → 今日熱門 → 附近 → 地圖", async () => {
  await open("#forum"); const y = await run(`(()=>{for(let y=200;y<740;y+=8)if([40,340].every(x=>{const n=document.elementFromPoint(x,y);return n.closest("#main")&&!n.closest("a,button,input,label,[data-pull]")}))return y})()`), left = [[340, y], [250, y], [140, y], [40, y]];
  await touch([...left].reverse()); assert.equal(await run("document.querySelector('#drawer').open"), true); await run("document.querySelector('#drawer').close()");
  await touch(left); assert.equal(await run("state.sort"), "popular");
  await touch(left); assert.equal(await run("state.sort"), "nearby");
  await touch(left); assert.equal(await run("document.body.dataset.page"), "map");
});
await check("相機：長按出現三個選項，拖到邊緣收起", async () => {
  await open("#forum"); const [x, y] = await run("(r=>[r.x+r.width/2,r.y+r.height/2])(document.querySelector('#floating-camera').getBoundingClientRect())");
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }); await delay(500);
  assert.deepEqual(await run("[...document.querySelectorAll('.fan-item')].map(n=>n.dataset.fan)"), ["text", "album", "photo"]);
  await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - 140, y: y - 20, id: 1 }] }); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await delay(300);
  assert.equal(await run("document.body.dataset.page+draft.kind"), "reporttext");
  await open("#forum"); await touch([[x, y], [240, 642], [110, 510], [13, 344]]);
  assert.equal(await run("state.camera.edge"), "left"); await touch([[13, 344 + 24]]); assert.equal(await run("state.camera"), null);
});
await check("每一頁都沒有示範用語，320 與 390 寬都不會左右捲動", async () => {
  const ids = await run("PAGES.map(p=>p.id)");
  for (const width of [320, 390]) {
    await size(width, 844);
    for (const id of ids) {
      await open("#" + id + (id === "event" ? "/" + await last("id") : id === "report" ? "/new" : ""));
      assert.equal(await run("document.body.dataset.page"), id);
      assert.doesNotMatch(await run("document.body.textContent"), /苗栗行人|課堂|原型|模擬|示範|示意|觀察者 [AB]|undefined|NaN/, id);
      assert.equal(await run("document.documentElement.scrollWidth<=innerWidth"), true, id + " " + width);
    }
  }
});
await check("加密備份可還原；密碼錯誤或檔案損壞會拒絕", async () => {
  const result = await run(`(async()=>{const text=await Repository.read(),p="correct-horse-1";const blob=await Backup.pack(text,p);const same=JSON.stringify(await Backup.unpack(blob,p))===JSON.stringify(JSON.parse(text));
    const bad=await Backup.unpack(blob,"wrong-password").then(()=>1,()=>0);const bytes=new Uint8Array(await blob.arrayBuffer());bytes[60]^=1;const broken=await Backup.unpack(new Blob([bytes]),p).then(()=>1,()=>0);
    return [same,bad,broken,new TextDecoder().decode(bytes).includes("observations")]})()`);
  assert.deepEqual(result, [true, 0, 0, false]);
});
await check("儲存失敗時保留輸入，可再送一次", async () => {
  await open("#report/new/text"); await field("#report-description", "騎樓被擋住"); await click('[data-action="tag"]'); await at(...taipei); await click("#gps"); await wait("draft.coords");
  const before = await run("state.events.length");
  await run("window.keepWrite=Repository.write;Repository.write=()=>Promise.reject(Error('full'))"); await click("#report-submit"); await delay(300);
  assert.match(await text("#form-error"), /未保存/); assert.equal(await run("state.events.length"), before);
  await run("Repository.write=keepWrite"); await accepted("待影像佐證");
});
await check("重新整理後資料還在，新回報排在最前面", async () => {
  const id = await last("id"); await open("#forum"); await click(`[data-action="sort"][data-value="latest"]`); await reload();
  assert.equal(await run("document.querySelector('[data-event]').dataset.event"), id);
});
await check("清除資料後回到空白", async () => {
  await open("#settings"); await click("[data-store=clear]"); await delay(900); await wait('document.querySelector("#main h1")');
  assert.equal(await run("state.events.length"), 0);
});
await check("沒有程式錯誤或缺少的檔案", async () => assert.deepEqual(errors, []));
socket.close(); if (failures) process.exitCode = 1;

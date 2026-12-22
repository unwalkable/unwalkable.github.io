// 一般模式測試：模擬第一次來的訪客。用法：node tests/verify-public.mjs http://127.0.0.1:8765/
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
if (process.env.P03_ISOLATED_QA !== "1") throw Error("Use an isolated Chrome test profile only");
const base = process.argv[2], debug = process.env.P03_DEBUG_URL || "http://127.0.0.1:9229";
const asset = fileURLToPath(new URL("../regions/miaoli/photos/houlong.jpg", import.meta.url));
const delay = ms => new Promise(done => setTimeout(done, ms));
const target = await (await fetch(debug + "/json/new?about:blank", { method: "PUT" })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(done => socket.addEventListener("open", done, { once: true }));
let counter = 0, failures = 0; const pending = new Map(), errors = [];
socket.addEventListener("message", ({ data }) => {
  const packet = JSON.parse(data);
  if (packet.method === "Runtime.exceptionThrown") errors.push(packet.params.exceptionDetails.exception?.description);
  if (packet.method === "Log.entryAdded" && packet.params.entry.level === "error") errors.push(packet.params.entry.text + " " + packet.params.entry.url);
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
for (const name of ["Page", "Runtime", "Log"]) await send(name + ".enable");
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send("Page.addScriptToEvaluateOnNewDocument", { source: "setInterval(()=>document.querySelector('#ask[open] [data-answer=yes]')?.click(),10)" });
await visit(base);
await run("Repository.write(JSON.stringify(P03.seed()))"); await send("Page.reload"); await delay(600); await wait('document.querySelector("#main h1")');

await check("首頁：真實日期、示範標示、時間不在未來", async () => {
  assert.match(await text("main"), /今日論壇/);
  assert.equal(await run("document.querySelectorAll('[data-event]').length"), 7);
  assert.equal(await run("document.querySelectorAll('[data-event] .tag.demo').length"), 7);
  assert.equal(await run("state.events.every(e=>e.observations.every(o=>o.time<=taipeiNow()))"), true);
});
await check("每一頁都沒有展示模式用語，手機不會左右捲動", async () => {
  const ids = await run("PAGES.map(p=>p.id)");
  for (const id of ids) {
    await open("#" + id + (id === "event" ? "/E101" : id === "report" ? "/new" : ""));
    assert.equal(await run("document.body.dataset.page"), id);
    assert.doesNotMatch(await run("document.body.textContent"), /課堂|原型|模擬|示範帳號|示範照片|觀察者 [AB]|undefined|NaN|離線/, id);
    assert.equal(await run("document.documentElement.scrollWidth<=innerWidth"), true, id);
  }
});
await check("空白送出會提示要填什麼", async () => {
  await open("#report/new"); await click("#report-submit");
  assert.match(await text("#form-error"), /請/);
});
await check("文字回報：要先選位置，送出後標示徵求照片", async () => {
  await open("#report/new/text");
  await field("#report-description", "人行道中斷，只能走車道"); await click('[data-action="tag"]'); await click("#report-submit");
  assert.match(await text("#form-error"), /位置/);
  await send("Browser.grantPermissions", { permissions: ["geolocation"] });
  await send("Emulation.setGeolocationOverride", { latitude: 24.57003, longitude: 120.8234, accuracy: 8 });
  await click("#gps"); await wait("draft.coords"); await click("#report-submit");
  await wait('document.querySelector("#report-receipt")?.innerText.includes("待影像佐證")');
  const id = await run("state.events.at(-1).id"); await open("#event/" + id);
  assert.equal(await run("state.events.at(-1).wanted"), true);
  assert.equal(await run("document.querySelectorAll('main .demo-tag').length"), 0);
  assert.equal(await run("townAt(state.events.at(-1).coords)"), await run("state.events.at(-1).district"));
});
await check("照片回報：定位後自動帶入鄉鎮市，同一事件可補照片", async () => {
  await send("Browser.grantPermissions", { permissions: ["geolocation"] });
  await send("Emulation.setGeolocationOverride", { latitude: 24.61427, longitude: 120.78812, accuracy: 8 });
  const id = await run("state.events.at(-1).id"); await open("#report/" + id);
  const { root } = await send("DOM.getDocument"); const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "#photo-file" });
  await send("DOM.setFileInputFiles", { nodeId, files: [asset] });
  await wait("document.querySelector('#report-image')?.naturalWidth>0"); await click("#report-submit");
  await wait('document.querySelector("#report-receipt")?.innerText.includes("已補上影像佐證")');
  await open("#report/new/text"); await click("#gps"); await wait("draft.coords");
  assert.equal(await run("draft.district"), "後龍鎮");
});
await check("不在範圍內的定位不會被收下", async () => {
  await send("Emulation.setGeolocationOverride", { latitude: 25.0478, longitude: 121.517, accuracy: 8 });
  await run("draft.coords=null"); await click("#gps"); await wait('document.querySelector(".geo").innerText.includes("不在苗栗縣")');
  assert.equal(await run("draft.coords"), null);
});
await check("重新整理後資料還在，新回報排在最前面", async () => {
  const id = await run("state.events.at(-1).id"); await visit(base + "#forum"); await send("Page.reload"); await delay(700); await wait('document.querySelector("#main h1")');
  assert.equal(await run("document.querySelector('[data-event]').dataset.event"), id);
});
await check("清除資料後回到初始內容", async () => {
  await open("#settings"); await click("[data-store=clear]"); await delay(900); await wait('document.querySelector("#main h1")');
  assert.equal(await run("state.events.length"), 7);
});
await check("鄉鎮市判斷與座標互換正確", async () => {
  assert.equal(await run("REGION.events.filter(e=>e.lat).every(e=>townAt(e)===e.district)"), true);
  assert.equal(await run("townAt(REGION.center)"), "苗栗市");
  assert.equal(await run("(()=>{const p=projectTown(24.5,120.8),q=unprojectTown(p.x,p.y);return Math.abs(q.lat-24.5)+Math.abs(q.lon-120.8)<1e-9})()"), true);
});
await check("沒有程式錯誤或缺少的檔案", async () => assert.deepEqual(errors, []));
socket.close(); if (failures) process.exitCode = 1;

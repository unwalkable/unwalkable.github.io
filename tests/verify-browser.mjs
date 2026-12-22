import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

if(process.env.P03_ISOLATED_QA!=='1')throw Error('Use an isolated Chrome test profile only');
const debug = process.env.P03_DEBUG_URL || "http://127.0.0.1:9229";
const base = process.argv[2] || "http://127.0.0.1:8765/?demo";
const localFile = pathToFileURL(fileURLToPath(new URL("../index.html", import.meta.url))).href + "?demo";
const asset = fileURLToPath(new URL("../regions/miaoli/photos/houlong.jpg", import.meta.url));
const storageKey = "P03_MIAOLI-v0.5:state";
const delay = (ms = 70) => new Promise(resolve => setTimeout(resolve, ms));
const quote = JSON.stringify;
let failures = 0;

class Browser {
  constructor(socket) {
    this.socket = socket;
    this.counter = 0;
    this.pending = new Map();
    this.errors = [];
    socket.addEventListener("message", event => {
      const packet = JSON.parse(event.data);
      if (packet.method === "Runtime.exceptionThrown") this.errors.push(packet.params.exceptionDetails.exception?.description || packet.params.exceptionDetails.text);
      if (packet.method === "Page.javascriptDialogOpening") this.send("Page.handleJavaScriptDialog", { accept: true });
      const callbacks = this.pending.get(packet.id);
      if (!callbacks) return;
      this.pending.delete(packet.id);
      if (packet.error) callbacks.reject(new Error(packet.error.message));
      else callbacks.resolve(packet.result);
    });
  }

  static async open() {
    const response = await fetch(debug + "/json/new?about:blank", { method: "PUT" });
    const file = await response.json();
    const socket = new WebSocket(file.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    const browser = new Browser(socket);
    await browser.send("Page.enable");
    await browser.send("Runtime.enable");
    await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: "setInterval(()=>document.querySelector('#ask[open] [data-answer=yes]')?.click(),10)" });
    return browser;
  }

  send(method, params = {}) {
    const id = ++this.counter;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }

  async wait(expression, timeout = 4500) {
    const end = Date.now() + timeout;
    do {
      if (await this.eval(expression)) return;
      await delay();
    } while (Date.now() < end);
    throw new Error("Timed out: " + expression);
  }

  async viewport(width, height, mobile = false) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
    await this.send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: 1 });
  }

  async page(url) {
    await this.send("Page.navigate", { url });
    await this.wait('document.readyState === "complete" && document.querySelector("#main h1")');
  }

  async fresh() {
    await this.page(base);
    await this.eval("Repository.write(JSON.stringify(P03.seed()))");
    await this.send("Page.reload", { ignoreCache: true });
    await this.wait('document.readyState === "complete" && document.body.dataset.page === "forum"');
  }

  async route(hash, view) {
    await this.eval("location.hash=" + quote(hash));
    await this.wait("document.body.dataset.page === " + quote(view) + " && location.hash === " + quote(hash));
  }

  async click(selector) {
    await this.eval("document.querySelector(" + quote(selector) + ").click()");
    await delay();
  }

  async field(selector, value) {
    await this.eval("(()=>{const el=document.querySelector(" + quote(selector) + "); " +
      (typeof value === "boolean" ? "el.checked=" : "el.value=") + quote(value) +
      ';el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await delay();
  }

  text(selector) {
    return this.eval("document.querySelector(" + quote(selector) + ")?.innerText");
  }

  state() {
    return this.eval("Repository.read().then(JSON.parse)");
  }

  async touch(points, hold = 0) {
    const point = ([x, y]) => ({ x, y, id: 1, radiusX: 5, radiusY: 5, force: 1 });
    await this.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(points[0])] });
    if (hold) await delay(hold);
    for (const coordinate of points.slice(1)) {
      await this.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(coordinate)] });
      await delay(30);
    }
    await this.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await delay(250);
  }

  async bounds(selector) {
    return this.eval("(()=>{const r=document.querySelector(" + quote(selector) + ").getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()");
  }

  async file(selector, path) {
    const { root } = await this.send("DOM.getDocument");
    const { nodeId } = await this.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    await this.send("DOM.setFileInputFiles", { nodeId, files: [path] });
    await delay();
  }
}

async function check(label, run) {
  try {
    await run();
    console.log("PASS " + label);
  } catch (error) {
    failures++;
    console.error("FAIL " + label + " — " + error.message);
  }
}

const browser = await Browser.open();
const button = (key, value) => '[data-action="' + key + '"]' + (value ? '[data-value="' + value + '"]' : "");
const report = (id = "new") => browser.route("#report/" + id, "report");
const event = id => browser.route("#event/" + id, "event");
const result = () => browser.text("#report-receipt");
const sample = () => browser.click(button("sample"));
const sendReport = () => browser.click("#report-submit");

try {
  await browser.viewport(1440, 900);
  await check("DEP 同源移轉、加密還原、破損及錯誤密碼",async()=>{
    await browser.page(base);
    const result=await browser.eval(`(async()=>{
      const old=P03.seed();
      old.wallets.A.points=731;
      old.events[0].comments[0].body='移轉檢查';
      localStorage.setItem(legacyKey,JSON.stringify(old));
      database.close();
      await new Promise((ok,fail)=>{
        const req=indexedDB.deleteDatabase('P03-Miaoli');
        req.onsuccess=ok;req.onerror=fail;
      });
      const migrated=await Repository.open();
      const password=crypto.randomUUID();
      const data=await Backup.pack(committed,password);
      const bytes=new Uint8Array(await data.arrayBuffer());
      bytes[bytes.length-1]^=1;
      let rejected=0;
      await Repository.write(JSON.stringify(P03.seed()));
      const before=await Repository.read();
      for(const [file,key] of [[data,crypto.randomUUID()],[new Blob([bytes]),password]]){
        try{await Backup.unpack(file,key)}catch{rejected++}
      }
      const safe=before===await Repository.read();
      const restored=await Backup.unpack(data,password);
      await Repository.write(JSON.stringify(restored));
      return [rejected,safe,JSON.stringify(migrated)===localStorage.getItem(legacyKey),await Repository.read()===JSON.stringify(old)];
    })()`);
    assert.deepEqual(result,[2,true,true,true]);
    await browser.route('#settings','settings');
    assert.match(await browser.text('#manage'),/加密備份/);
  });
  await check("F01 桌面 1440×900：今日論壇、排序、抽屜、通知、地圖入口、設定持久化", async () => {
    await browser.fresh();
    assert.equal(await browser.text("#main h1"), "今日論壇");
    assert.equal(await browser.eval("document.querySelectorAll('[data-event]').length"), 7);
    await browser.click(button("sort", "latest"));
    assert.equal(await browser.eval("document.querySelector('[data-event]').dataset.event"), "E103");
    await browser.click(button("sort", "nearby"));
    assert.match(await browser.text(".feed"), /開啟模擬定位/);
    await browser.click("#open-drawer");
    assert.equal(await browser.eval("document.querySelector('#drawer').open && document.querySelectorAll('#drawer nav a').length"), 5);
    await browser.click('#drawer a[href="#settings"]');
    await browser.wait('document.body.dataset.page === "settings"');
    await browser.field("#setting-home", "map");
    await browser.page(base);
    await browser.wait('document.body.dataset.page === "map"');
    await browser.click("#toggle-view");
    await browser.wait('document.body.dataset.page === "forum"');
    await browser.click("#open-notices");
    assert.equal(await browser.eval("document.querySelector('#notices').open"), true);
    await browser.click("#notices [data-close]");
  });

  await check("F05：定位先關閉；19.9、20.0 公尺推薦，20.1 公尺排除；補圖、分享隱私", async () => {
    await browser.fresh();
    assert.equal(await browser.eval("document.querySelectorAll('[data-recommendation]').length"), 0);
    assert.ok(await browser.eval("document.querySelector('[data-event=E102] a[href=\"#report/E102\"]')"));
    await browser.click(button("sort", "nearby")); await browser.click(button("enable-location"));
    assert.deepEqual(await browser.eval("[...document.querySelectorAll('[data-recommendation]')].map(e=>[e.dataset.recommendation,e.querySelector('.meta').textContent])"),
      [["E101", "19.9 公尺 · 已有影像佐證"], ["E102", "20.0 公尺 · 待影像佐證"]]);
    await browser.click(button("sort", "latest"));
    assert.equal(await browser.eval("Array.from(document.querySelectorAll('[data-event]')).some(e=>e.dataset.event==='E103')"), true);
    await browser.click(button("sort", "nearby"));
    await browser.click('[data-recommendation=E102] a.button');
    await browser.wait('document.body.dataset.page === "report"');
    assert.match(await browser.text("main"), /補充照片/);
    await event("E102");
    await browser.click(button("share"));
    assert.equal(await browser.eval("document.querySelector('#share-result input').value"), base.replace(/#.*$/, "") + "#event/E102");
  });

  await check("F03：時間／地點／描述逐項必填，文字無獎，B 補圖後同帖保留文字、ID 與聊天", async () => {
    await browser.fresh();
    await browser.route("#report/new/text", "report");
    await sendReport();
    assert.equal(await browser.eval("document.activeElement.id"), "report-time");
    await browser.field("#report-preset", "scene");
    await sendReport();
    assert.equal(await browser.eval("document.activeElement.id"), "report-place");
    await browser.field("#report-place", "苗栗車站前示範路段・出口轉角");
    await sendReport();
    assert.equal(await browser.eval("document.activeElement.id"), "report-description");
    await browser.field("#report-description", "端到端測試：轉角中斷，推車必須繞到車道。");
    await sendReport();
    assert.match(await result(), /待影像佐證/);
    assert.match(await result(), /文字回報無獎勵/);
    let saved = await browser.state();
    assert.deepEqual(saved.wallets.A.days, {});
    const id = saved.events.at(-1).id;
    await event(id);
    await browser.field("#comment", "原帖討論：建議補拍轉角。");
    await browser.click("#comment-submit");
    await browser.click('.pill[href^="#report/"]');
    await browser.wait('document.body.dataset.page === "report"');
    await browser.field("#report-person", "B");
    await sample();
    await sendReport();
    assert.match(await result(), /已補上影像佐證/);
    assert.match(await result(), /第 1 次合格回報/);
    await browser.click('#report-receipt a[href="#event/' + id + '"]');
    await browser.wait('document.body.dataset.page === "event"');
    assert.match(await browser.text("main"), /端到端測試：轉角中斷/);
    assert.match(await browser.text("main"), /原帖討論：建議補拍轉角/);
    assert.match(await browser.text(".gallery"), /1／1/);
    saved = await browser.state();
    assert.equal(saved.events.at(-1).id, id);
    assert.equal(saved.events.at(-1).observations.length, 2);
    assert.deepEqual(saved.wallets.A.days, {});
    assert.equal(saved.wallets.B.days["2026-12-18"].count, 1);
  });

  await check("F04：09:59、10:00、29:59、30:00；同圖、不同人、同地不同事件、隔日", async () => {
    await browser.fresh();
    await report("E101");
    await sample();
    for (const [preset, expected] of [["599", /未滿 10 分鐘/], ["600", /暫不受理/], ["1799", /暫不受理/], ["1800", /再次觀察無獎勵/]]) {
      await browser.field("#report-preset", preset);
      if (preset === "599") await browser.field("#report-time", "2026-12-18T09:00:00");
      await sendReport();
      assert.match(await result(), expected);
    }
    let saved = await browser.state();
    let record = saved.events.find(row => row.id === "E101");
    assert.equal(record.observations.length, 3);
    assert.equal(new Set(record.observations.map(row => row.person)).size, 2);
    assert.equal(record.observations.at(-1).time, "2026-12-18T08:30:00");
    assert.deepEqual(saved.wallets.A.days, {});
    await event("E101");
    await browser.eval("document.querySelector('.record').open=true");
    assert.match(await browser.text(".observations"), /再次觀察/);
    assert.match(await browser.text("main"), /證實持續時間　資料不足/);
    await report("E101");
    await browser.click(button("duplicate-photo"));
    await sendReport();
    assert.match(await result(), /相同照片已受理/);
    await report("E103");
    await sample();
    await sendReport();
    assert.match(await result(), /第 1 次合格回報/);
    await report();
    await sample();
    await browser.field("#report-place", "苗栗車站前示範路段・騎樓前");
    await browser.field("#report-category", "雜物阻礙");
    await sendReport();
    assert.match(await result(), /第 2 次合格回報/);
    saved = await browser.state();
    record = saved.events.at(-1);
    assert.equal(record.place, saved.events[0].place);
    assert.notEqual(record.id, "E101");
    await report("E101");
    await sample();
    await browser.field("#report-preset", "next-day");
    await sendReport();
    assert.match(await result(), /第 1 次合格回報/);
    assert.equal((await browser.state()).events[0].observations.at(-1).kind, "first");
  });

  await check("F06：照片新舊、可信度、聊天回覆／表情、逐照建議、共同經歷與雙向地圖", async () => {
    await browser.fresh();
    await event("E101");
    assert.match(await browser.text(".gallery"), /1／2/);
    await browser.click(button("photo-step", "1"));
    assert.match(await browser.text(".gallery"), /2／2/);
    await browser.click(button("photo-step", "-1"));
    await browser.click(".record summary");
    assert.match(await browser.text(".record"), /L4/);
    await browser.click(button("reply", "1"));
    await browser.field("#comment", "回覆：轉角建議可補拍。");
    await browser.click("#comment-submit");
    assert.match(await browser.text(".messages"), /回覆第 1 則/);
    await browser.click(button("react", "1"));
    assert.match(await browser.text(button("react", "1")), /1/);
    await browser.click(button("event-tab", "suggestions"));
    await browser.field("#comment", "逐照：建議補拍完整出口。");
    await browser.click("#comment-submit");
    assert.match(await browser.text(".messages"), /逐照：建議補拍完整出口/);
    assert.equal(await browser.eval("document.querySelectorAll('[data-action=reply]').length"), 0);
    await browser.click(button("experience"));
    assert.equal(await browser.eval("document.querySelector('[data-action=experience]').getAttribute('aria-pressed')"), "true");
    await browser.click(".head-block .place-link");
    await browser.wait('document.body.dataset.page === "map"');
    assert.match(await browser.text(".map-detail"), /E101/);
    await browser.click(".map-detail h3 a");
    await browser.wait('document.body.dataset.page === "event"');
    assert.equal(await browser.eval("location.hash"), "#event/E101");
  });

  await check("F07：影像熱點、待佐證獨立標示、地圖層級／指標／篩選、區域比較與缺值", async () => {
    await browser.fresh();
    await browser.route("#map", "map");
    assert.match(await browser.text(".map-footer"), /6 件有影像佐證 · 7 筆影像回報 · 1 件待影像佐證/);
    await browser.click('.map-list [data-value=E102]');
    assert.match(await browser.text(".map-detail"), /0 筆影像回報 · 0 件有影像佐證 · 1 件待影像佐證/);
    await browser.click(".map-detail a.button");
    await browser.wait('document.body.dataset.page === "report"');
    assert.equal(await browser.eval("location.hash"), "#report/E102");
    await browser.route("#map", "map");
    await browser.field("#map-level", "district");
    await browser.field("#map-metric", "severity");
    assert.match(await browser.text(".map-detail"), /／5/);
    await browser.field("#map-district", "後龍鎮");
    await browser.field("#map-category", "人行道未設置");
    await browser.field("#map-period", "morning");
    assert.match(await browser.text(".map-footer"), /1 件有影像佐證/);
    await browser.field("#map-district", "泰安鄉");
    assert.match(await browser.text(".map-detail"), /目前沒有事件/);
    await browser.route("#data", "data");
    assert.match(await browser.text("table"), /苗栗市/);
    assert.match(await browser.text("table"), /後龍鎮/);
    await browser.field("#compare-second", "泰安鄉");
    assert.match(await browser.text("table"), /泰安鄉/);
    assert.equal(await browser.eval('document.querySelectorAll("tbody td:nth-child(3).no-data").length'), 10);
  });

  await check("F08：持有重複、開箱、系列完成度、三種市集、前 5 次／第 6 次／達 1,000", async () => {
    await browser.fresh();
    await browser.route("#warehouse", "warehouse");
    assert.match(await browser.text(".inventory"), /持有 × 2/);
    await browser.click(button("warehouse-tab", "boxes"));
    await browser.click(button("open-box", "street"));
    assert.match(await browser.text("#box-result"), /走路鞋/);
    assert.match(await browser.text("#box-result"), /普通/);
    await browser.click(button("warehouse-tab", "collection"));
    assert.match(await browser.text(".warehouse-content"), /1／5/);
    assert.match(await browser.text(".warehouse-content"), /尚未取得/);
    await browser.click(button("warehouse-tab", "market"));
    for (const key of ["priced", "swap", "bid"]) {
      await browser.click(button("market-entry", key));
      assert.match(await browser.text(".market-note"), /展示/);
    }
    for (let number = 1; number <= 6; number++) {
      await report();
      await sample();
      await browser.field("#report-description", "固定示範：不同事件，合格回報 " + number);
      await sendReport();
      assert.match(await result(), number <= 5 ? new RegExp("第 " + number + " 次合格回報") : /獲得 50 點/);
      if (number < 6) await browser.click(button("new-report"));
    }
    for (const [preset, reward] of [["cap-near", /獲得 50 點.*1,000／1,000/], ["cap", /已達 1,000 點上限，本筆照常受理/]]) {
      await browser.route("#settings", "settings");
      await browser.field("#seed-choice", preset);
      await browser.click(button("reset"));
      assert.match(await browser.text("#settings-result"), /已重設/);
      await report();
      await sample();
      await sendReport();
      assert.match(await result(), reward);
    }
  });

  await check("F02：拍照入口、模擬定位、分類更正、模擬遮蔽／補遮、待比對、本機選檔重新編碼", async () => {
    await browser.fresh();
    await browser.click("#floating-camera");
    await browser.wait('document.body.dataset.page === "report"');
    await sample();
    assert.equal(await browser.eval('document.querySelectorAll(".mask-block").length'), 2);
    await browser.click(button("manual-mask"));
    await browser.click(button("add-mask"));
    assert.equal(await browser.eval('document.querySelectorAll(".mask-block").length'), 3);
    await browser.click(button("undo-mask"));
    assert.equal(await browser.eval('document.querySelectorAll(".mask-block").length'), 2);
    await browser.click(button("report-location"));
    await browser.field("#report-category", "其他");
    await sendReport();
    assert.match(await result(), /影像回報已受理/);
    assert.equal((await browser.state()).events.at(-1).category, "其他");
    await report("E101");
    await sample();
    await browser.field("#report-match", "uncertain");
    await sendReport();
    assert.match(await result(), /待比對/);
    await browser.route("#profile", "profile");
    assert.match(await browser.text("main"), /待比對／待審紀錄/);
    await report("E104");
    await browser.field("#report-person", "A");
    await browser.file("#photo-file", asset);
    await browser.wait("document.querySelector('#report-image')?.naturalWidth > 0");
    await browser.click(button("manual-mask"));
    await browser.click(button("add-mask"));
    await sendReport();
    await browser.wait('document.querySelector("#report-receipt")?.innerText.includes("影像回報已受理")');
    const saved = await browser.state();
    const row = saved.events.find(entry => entry.id === "E104").observations.at(-1);
    assert.match(row.image, /^data:image\/jpeg;base64,/);
    assert.match(row.photo, /^local-/);
    const center = await browser.eval("((async () => {const picture=new Image();picture.src=" + quote(row.image) +
      ";await picture.decode();const canvas=document.createElement('canvas');canvas.width=picture.naturalWidth;canvas.height=picture.naturalHeight;" +
      "const context=canvas.getContext('2d');context.drawImage(picture,0,0);return Array.from(context.getImageData(canvas.width>>1,canvas.height>>1,1,1).data);})())");
    assert.ok(center.slice(0, 3).every((value, index) => Math.abs(value - [54, 60, 66][index]) <= 5), "manual mask survives original-image preview");
  });

  await browser.viewport(390, 844, true);
  await check("F01／F02／F05／F06／F09 手機 390×844：實際觸控橫滑、垂直閱讀、相機貼邊與跨頁、補圖與照片串", async () => {
    await browser.fresh();
    assert.equal(await browser.eval("innerWidth"), 390);
    // 向右滑（手指左→右）在「最新」打開側欄
    await browser.touch([[55, 340], [150, 340], [266, 340], [330, 340]]);
    await browser.wait("document.querySelector('#drawer').open");
    await browser.eval("document.querySelector('#drawer').close()");
    // 向左滑：最新 → 今日熱門 → 附近 → 地圖
    const left = [[330, 340], [266, 340], [150, 340], [55, 340]];
    await browser.touch(left); await browser.wait("state.sort === 'popular'");
    await browser.touch(left); await browser.wait("state.sort === 'nearby'");
    await browser.touch(left); await browser.wait('document.body.dataset.page === "map"');
    // 地圖向右滑（在地圖以外的地方）回到附近
    await delay(400);
    const head = await browser.bounds(".map-page .page-heading");
    const hy = head.y + head.h / 2;
    await browser.touch([[40, hy], [140, hy], [250, hy], [340, hy]]);
    await browser.wait('document.body.dataset.page === "forum" && state.sort === "nearby"');
    // 整則貼文任一處可點
    await browser.click(button("sort", "latest"));
    await browser.eval("document.querySelector('.event-card .post-actions').parentElement.click()");
    await browser.wait('document.body.dataset.page === "event"');
    await browser.route("#forum", "forum");
    await browser.touch([[190, 690], [190, 610], [190, 534], [190, 410]]);
    assert.ok(await browser.eval("scrollY > 40"));
    await browser.eval("window.scrollTo(0,0)");
    await delay(400);
    const camera = await browser.bounds("#floating-camera");
    await browser.touch([[camera.x + 24, camera.y + 24], [240, 642], [110, 510], [13, 344]]);
    assert.equal(await browser.eval("document.querySelector('#floating-camera').classList.contains('left')"), true);
    await browser.click("#toggle-view");
    await browser.wait('document.body.dataset.page === "map"');
    assert.equal(await browser.eval("document.querySelector('#floating-camera').classList.contains('left')"), true);
    await browser.send("Page.reload");
    await browser.wait('document.body.dataset.page === "map"');
    assert.equal(await browser.eval("document.querySelector('#floating-camera').classList.contains('left')"), true);
    const dock = await browser.bounds("#floating-camera");
    await browser.touch([[dock.x + 13, dock.y + 24]]);
    assert.equal(await browser.eval("document.querySelector('#floating-camera').classList.contains('docked')"), false);
    await browser.route("#forum", "forum");
    await browser.click(button("sort", "nearby")); await browser.click(button("enable-location"));
    assert.equal(await browser.eval("document.querySelectorAll('[data-recommendation]').length"), 2);
    await browser.click('[data-recommendation=E102] a.button');
    await browser.wait('document.body.dataset.page === "report"');
    await browser.field("#report-person", "B");
    await sample();
    await sendReport();
    assert.match(await result(), /已補上影像佐證/);
    await browser.click('#report-receipt a[href="#event/E102"]');
    await browser.wait('document.body.dataset.page === "event"');
    assert.match(await browser.text(".gallery"), /1／1/);
    await event("E101");
    const gallery = await browser.bounds(".event-photo");
    const y = gallery.y + Math.min(50, gallery.h / 2);
    await browser.touch([[300, y], [240, y], [148, y], [62, y]]);
    assert.match(await browser.text(".gallery"), /2／2/);
    assert.equal(await browser.eval("document.documentElement.scrollWidth === innerWidth"), true);
  });

  await browser.viewport(320, 700, true);
  await check("B 320 座標推薦、拍照入口、補圖及重開",async()=>{
    await browser.fresh(); await browser.click(button("sort", "nearby"));
    await browser.click("#picker summary");
    await browser.click("#apply");
    assert.equal(await browser.eval("document.querySelectorAll('.recommendation').length"),2);
    await report("E102");
    await browser.field("#report-person","B");
    await sample();
    await sendReport();
    assert.match(await result(),/已補上影像佐證/);
    await browser.send("Page.navigate",{url:"about:blank"}); await delay(200);
    await browser.page(base+"#event/E102");
    assert.match(await browser.text(".gallery"),/1／1/);
  });
  await check("B 模擬裝置定位及失敗備援、儲存失敗重試",async()=>{
    await browser.fresh(); await browser.click(button("sort", "nearby"));
    await browser.send("Browser.grantPermissions",{permissions:["geolocation"]});
    await browser.send("Emulation.setGeolocationOverride",{latitude:24.57003,longitude:120.8234,accuracy:6});
    await browser.click("#gps");
    await browser.wait("document.querySelectorAll('.recommendation').length===2");
    assert.match(await browser.text(".geo"),/±6 m/);
    await browser.click(button("disable-location"));
    await browser.send("Emulation.setGeolocationOverride",{});
    await browser.click("#gps");
    await browser.wait("document.querySelector('#picker').open");
    await browser.click("#apply");
    await report("E102");
    await browser.field("#report-person","B");
    await sample();
    await browser.eval("window.originalWrite=Repository.write;Repository.write=()=>{throw new Error('quota')}");
    await sendReport();
    assert.match(await browser.text("#form-error"),/未保存/);
    await browser.eval("Repository.write=window.originalWrite");
    await sendReport();
    assert.match(await result(),/已補上影像佐證/);
    await browser.route("#forum","forum"); await browser.click(button("sort", "latest"));
    await browser.wait("document.querySelector('[data-event=E102] img')?.naturalWidth>0");
  });
  await check("F09 手機 320×700：論壇、回報、事件、地圖、數據、倉庫無頁面橫向溢出", async () => {
    for (const [hash, view] of [["forum","forum"],["report/new","report"],["event/E101","event"],["map","map"],["data","data"],["warehouse","warehouse"]]) {
      await browser.route("#" + hash, view);
      assert.equal(await browser.eval("document.documentElement.scrollWidth <= innerWidth"), true, view);
    }
  });

  await browser.viewport(1440, 900);
  await check("F09 桌面離線：直接開 index.html，以 file 來源載入圖、開定位及導覽", async () => {
    await browser.page(localFile);
    await browser.eval("Repository.write(JSON.stringify(P03.seed()))");
    await browser.send("Page.reload", { ignoreCache: true });
    await browser.wait('document.readyState === "complete" && document.body.dataset.page === "forum"');
    assert.equal(await browser.eval("location.protocol"), "file:");
    assert.ok(await browser.eval('document.querySelector(".public-photo img").naturalWidth > 0'));
    await browser.click(button("sort", "nearby")); await browser.click(button("enable-location"));
    assert.equal(await browser.eval("document.querySelectorAll('[data-recommendation]').length"), 2);
    await browser.click("#toggle-view");
    await browser.wait('document.body.dataset.page === "map"');
    assert.equal(await browser.eval('document.querySelectorAll(".map-marker").length'), 7);
  });
  if(process.env.P03_SECOND_ORIGIN)await check("DEP 雙來源加密匯入、清除及重開",async()=>{
    await browser.page(base+'#settings');
    await browser.wait("document.querySelector('#manage')");
    const key=crypto.randomUUID();
    const snapshot=await browser.eval(`(async()=>{
      const original=JSON.parse(await Repository.read());
      original.wallets.A.points=806;
      const data=await Backup.pack(JSON.stringify(original),${quote(key)});
      return new Promise(resolve=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(data);
      });
    })()`);
    await browser.page(process.env.P03_SECOND_ORIGIN+'#settings');
    await browser.wait("document.querySelector('#manage')");
    await browser.eval(`(()=>{
      const transfer=new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(${quote(snapshot)}),c=>c.charCodeAt(0))],'check.p03'));
      document.querySelector('#restore-file').files=transfer.files;
      document.querySelector('#passphrase').value=${quote(key)};
    })()`);
    await browser.click('[data-store=restore]');
    await delay(900);
    assert.equal((await browser.state()).wallets.A.points,806);
    await browser.click('[data-store=clear]');
    await delay(400);
    assert.equal((await browser.state()).wallets.A.points,120);
  });
  await check("F09：瀏覽器執行期間無未處理 JavaScript 例外", async () => assert.deepEqual(browser.errors, []));
} finally {
  browser.socket.close();
}

if (failures) process.exitCode = 1;

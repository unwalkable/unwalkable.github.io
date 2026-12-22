"use strict";

function taipeiNow(){
  return new Date(Date.now()+28800000).toISOString().slice(0,19);
}
const AIService={
  candidates(d){
    const origin=d.coords||Geo.origin;
    const score=e=>Geo.distance(origin,Geo.point(e))+(e.category===d.category?0:50);
    return state.events.filter(e=>e.district===d.district).sort((a,b)=>score(a)-score(b));
  }
};
function makeDraft(id, mode) {
  const existing = eventById(id);
  return {
    kind: mode === "text" ? "text" : "photo", eventId: existing?.id || "", selectEvent: "",
    district: existing?.district || P03.districts[0], category: existing?.category || P03.categories[1],
    place: existing?.place || "", description: existing ? say(mode === "text" ? "" : "補上現場照片。", "補充觀察當時的步行動線。") : "",
    coords: existing ? Geo.point(existing) : Geo.position, live: !SITE.demo || Boolean(Geo.position), time: !SITE.demo || Geo.position ? taipeiNow() : state.time,
    receivedAt: !SITE.demo || Geo.position ? taipeiNow() : state.time, timeConfirmed: !SITE.demo, photo: "", uploadUrl: "", uploadFile: null,
    mask: false, manual: false, masks: [], match: "same", flag: false, error: "", busy: false,
    source: mode === "album" ? "album" : "camera", more: [], tags: existing ? P03.tagsOf(existing).slice(0, 5) : [], hint: "",
    declined: false, peek: "", showGeo: mode === "text", tagInput: false
  };
}

function updateDraftFrom(field) {
  const name = field.name;
  if (!draft || !Object.hasOwn(draft, name)) return;
  draft[name] = field.type === "checkbox" ? field.checked : field.value;
  if (name === "time") {
    if (draft.time.length === 16) draft.time += ":00";
    draft.timeConfirmed = true;
  }
}

function sampleChoice() {
  const used = new Set(state.events.flatMap(event => event.observations.map(row => row.photo)));
  const next = Array.from({ length: 96 }, (_, index) => "p" + String(index + 4).padStart(2, "0"))
    .find(key => !used.has(key));
  return next || "p99";
}

function discardUpload() {
  if (draft?.uploadUrl) URL.revokeObjectURL(draft.uploadUrl);
  for (const extra of draft?.more || []) if (extra.url) URL.revokeObjectURL(extra.url);
  if (draft) {
    draft.uploadUrl = "";
    draft.uploadFile = null;
    draft.more = [];
  }
}

// 加入照片（第一張可遮蔽；最多 3 張）
function addFiles(files) {
  for (const file of files) {
    const count = (draft.uploadFile || draft.photo ? 1 : 0) + draft.more.length;
    if (count >= 3) { draft.error = "一次最多 3 張照片。"; break; }
    if (!draft.uploadFile && !draft.photo) {
      draft.uploadFile = file;
      draft.uploadUrl = URL.createObjectURL(file);
      draft.masks = []; draft.mask = false; draft.manual = false;
    } else draft.more.push({ file, url: URL.createObjectURL(file) });
  }
  draft.live = true;
  draft.time = draft.receivedAt = taipeiNow();
  draft.timeConfirmed = true;
  guessTags();
}

// 模擬 AI：依附近事件推測標籤，使用者可自行更改。
function guessTags() {
  if (draft.tags.length || draft.eventId) return;
  const near = similarEvent();
  draft.tags = near ? P03.tagsOf(near).slice(0, 3) : P03.suggestedTags(state).slice(0, 2);
}

function similarEvent() {
  if (draft.eventId || draft.declined) return null;
  const origin = draft.coords || Geo.position;
  if (origin) return state.events.map(event => [event, Geo.distance(origin, Geo.point(event))])
    .filter(([event, distance]) => distance <= 60 && !event.approx).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
  return SITE.demo ? AIService.candidates(draft)[0] || null : null;
}

function draftTown() {
  const attached = eventById(draft.eventId || draft.selectEvent);
  if (attached) return attached.district;
  if (draft.coords && !SITE.demo) return townAt(draft.coords) || draft.district;
  return draft.district;
}

function placeLabel() {
  const attached = eventById(draft.eventId || draft.selectEvent);
  if (attached) return attached.place;
  if (SITE.demo && draft.place) return draft.place;
  return draftTown() + (draft.hint ? "・" + draft.hint : "附近");
}

function useSample(duplicate = false) {
  discardUpload();
  draft.photo = duplicate ? "p02" : sampleChoice();
  draft.mask = true;
  draft.manual = false;
  draft.masks = [];
  draft.timeConfirmed = true;
  if (!draft.place) draft.place = P03.location + "・出口轉角";
  if (!draft.description) draft.description = "轉角的人行道中斷，步行時需短暫繞到車道。";
  draft.error = "";
  guessTags();
  render();
}

function applyReportPreset(value) {
  const record = eventById(draft.eventId || draft.selectEvent);
  const previous = record ? P03.lastAccepted(record, state.person) : undefined;
  const base = previous?.acceptedAt || previous?.time || P03.start;
  if (value === "next-day") draft.time = P03.shift(base.slice(0, 10) + "T08:45:00", 86400);
  else draft.time = value === "scene" ? P03.date + "T08:10:00" : P03.shift(base, Number(value));
  draft.live=false;
  draft.receivedAt = draft.time;
  draft.timeConfirmed = true;
  draft.error = "";
  render();
}

function sessionControls() {
  if (!SITE.demo) return "";
  return `<details class="demo-box"><summary>示範設定：帳號與測試時間</summary><div class="demo-controls">
    <label>示範帳號<select id="report-person" aria-label="示範帳號">${options(Object.entries(P03.people), state.person)}</select></label>
    <label>測試時間<select id="report-preset" aria-label="測試時間">
      <option value="">選擇情境</option>
      ${options([["scene", "本場景 08:10:00"], ["599", "上次後 09:59"], ["600", "上次後 10:00"], ["1799", "上次後 29:59"], ["1800", "上次後 30:00"], ["next-day", "隔日 08:45:00"]], "")}
    </select></label>
    <p class="meta clock-label">${draft.live?"裝置時間":"模擬受理時鐘"}　${timeLabel(draft.receivedAt, true)}</p>
  </div></details>`;
}

function maskTiles() {
  const automatic = draft.mask && !draft.uploadFile ? window.PHOTOS.of(draft.photo).masks : [];
  const boxes = draft.mask ? [...automatic, ...draft.masks.map(mask => mask.display ? [mask.display.x, mask.display.y, mask.display.width, mask.display.height] : [mask.x, mask.y, 10, 12])] : [];
  return boxes.map(([left, top, width, height]) =>
    `<span class="mask-block" style="left:${left}%;top:${top}%;width:${width}%;height:${height}%"></span>`).join("");
}

function reportPhoto() {
  const preview = draft.photo || draft.uploadUrl;
  const count = (preview ? 1 : 0) + draft.more.length;
  const thumbs = draft.more.map((extra, index) => `<span class="thumb"><img src="${escapeHtml(extra.url)}" alt="第 ${index + 2} 張照片">${btn("×", "remove-photo", `data-value="${index}" aria-label="移除第 ${index + 2} 張"`, "x")}</span>`).join("");
  return `<section class="r-sec photos-sec">
    ${preview ? `<div class="photo-stage ${draft.uploadFile ? "local-image" : "sample-image"}" id="photo-stage">
      <img id="report-image" src="${escapeHtml(draft.uploadUrl || window.PHOTOS.of(draft.photo).src)}" alt="${draft.uploadFile ? "選取的本機照片" : "實景示範照片，" + window.PHOTOS.of(draft.photo).place}">
      <span class="mask-layer" aria-hidden="true">${maskTiles()}</span>
      ${draft.manual ? '<button type="button" class="mask-target" data-action="add-mask" aria-label="在影像補上手動遮蔽"></button>' : ""}
      <span class="photo-time">${timeLabel(draft.time)}</span>
      <span class="stage-acts">${btn(draft.manual ? "完成遮蔽" : "遮蔽人臉車牌", "manual-mask", `aria-pressed="${draft.manual}"`, "chip-btn")}${draft.masks.length ? btn("復原", "undo-mask", "", "chip-btn") : ""}${btn("移除", "remove-main", "", "chip-btn")}</span>
    </div>` : ""}
    <div class="thumb-row">${thumbs}
      ${count < 3 ? `<label class="add-tile" aria-label="${draft.source === "album" ? "從相簿加入照片" : "再拍一張"}">＋<input id="camera-file" type="file" accept="image/*"${draft.source === "album" ? " multiple" : ' capture="environment"'}></label>
        ${draft.source === "album" ? "" : `<label class="add-tile alt" aria-label="從相簿選圖">${ICONS.stack}<input id="photo-file" type="file" accept="image/*" multiple></label>`}` : ""}
      ${say("", btn("示範照片", "sample", "", "small"))}${say("", btn("重用已受理圖", "duplicate-photo", "", "quiet small"))}
      <span class="count">${count}/3</span></div>
    ${draft.mask && !draft.uploadFile ? "" : ""}
  </section>`;
}

function tagPicker() {
  const list = [...new Set([...draft.tags, ...P03.suggestedTags(state).slice(0, 8)])];
  return `<section class="r-sec"><div class="r-k"><span>標籤</span></div><div class="chips" role="group" aria-label="標籤">
    ${list.map(tag => btn("#" + escapeHtml(tag), "tag", `data-value="${escapeHtml(tag)}" aria-pressed="${draft.tags.includes(tag)}"`, "chip")).join("")}
    ${draft.tagInput ? `<span class="tag-add"><input id="tag-new" maxlength="12" placeholder="新標籤" aria-label="新增標籤">${btn("加入", "tag-add", "", "small")}</span>` : btn("＋ 新增", "tag-open", "", "chip plus")}
  </div></section>`;
}

function similarCard() {
  const near = similarEvent();
  if (!near || draft.kind !== "photo") return "";
  const shots = P03.photos(near);
  const joined = draft.selectEvent === near.id;
  const src = shots[0] ? (shots[0].image || window.PHOTOS.of(shots[0].photo).src) : "";
  return `<section class="r-sec"><div class="r-k"><span>可能是同一件</span></div>
    <button type="button" class="match" data-action="peek" data-value="${near.id}">${src ? `<img src="${escapeHtml(src)}" alt="">` : '<span class="ph-empty"></span>'}
      <span><b>${escapeHtml(near.title)}</b><small>${draft.coords || Geo.position ? Math.round(Geo.distance(draft.coords || Geo.position, Geo.point(near))) + " 公尺・" : ""}${shots.length} 張照片</small></span><i>›</i></button>
    <div class="two">${btn("是同一件，加入", "join", `data-value="${near.id}" aria-pressed="${joined}"`)}${btn("不是，新回報", "decline", "", "")}</div></section>`;
}

function peekSheet() {
  const event = eventById(draft.peek);
  if (!event) return "";
  const shots = P03.photos(event);
  const savedTab = eventTab;
  const chat = event.comments.map(entry => `<div class="c-row"><span class="avatar">${initial(entry.person)}</span><div class="c-main"><div class="c-head"><strong>${who(entry.person)}</strong></div><p>${escapeHtml(entry.body)}</p></div></div>`).join("");
  const reports = [...event.observations].filter(row => row.kind !== "extra").sort((a, b) => a.time.localeCompare(b.time)).map((row, index) => `<div class="c-row"><span class="avatar">${initial(row.person)}</span>
    <div class="c-main"><div class="c-head"><strong>${who(row.person)}</strong><span class="meta">${timeLabel(row.time)}</span></div><p>${escapeHtml(index ? row.note || "補上一張照片。" : event.description)}</p></div><div class="c-side">${thumbFor(row)}</div></div>`).join("");
  const first = draft.photo || draft.uploadUrl;
  return `<div class="peek" role="dialog" aria-label="查看可能相同的事件"><div class="peek-sheet">
    <span class="grip"></span>
    <div class="mini-head"><div><b>${escapeHtml(event.title)}</b><a class="place-link" href="#map/${event.id}">${ICONS.pin}<span>${escapeHtml(event.place)}</span></a></div>
      ${shots.length ? `<span class="mini-stack">${shots.slice(0, 3).reverse().map(row => `<img src="${escapeHtml(row.image || window.PHOTOS.of(row.photo).src)}" alt="">`).join("")}</span>` : ""}</div>
    <div class="messages">${reports}${chat}</div></div>
    <div class="draft-bar"><div class="draft-sum">${first ? `<img src="${escapeHtml(draft.uploadUrl || window.PHOTOS.of(draft.photo).src)}" alt="">` : ""}<span><b>你的回報草稿</b> · ${(first ? 1 : 0) + draft.more.length} 張 · ${draft.tags.map(tag => "#" + escapeHtml(tag)).join(" ")}</span></div>
      <div class="two">${btn("是同一件，加入", "join", `data-value="${event.id}"`, "primary")}${btn("返回填寫", "peek-close", "", "")}</div></div></div>`;
}

function demoFields() {
  if (!SITE.demo) return "";
  const compareChoices = AIService.candidates(draft);
  return `<details class="demo-box"><summary>示範設定：帳號、時間與詳細欄位</summary>
    ${sessionControls().replace(/^<details[^>]*><summary>[^<]*<\/summary>/, "").replace(/<\/details>$/, "")}
    <div class="field-grid">
      <label>發現時間（台北）<input type="datetime-local" step="1" id="report-time" name="time" value="${draft.timeConfirmed ? escapeHtml(draft.time) : ""}"></label>
      <label>鄉鎮市<select id="report-district" name="district">${options(P03.districts, draft.district)}</select></label>
      <label>問題地點<input id="report-place" name="place" value="${escapeHtml(draft.place)}" maxlength="100"></label>
      <label>問題分類<select id="report-category" name="category">${options(P03.categories, draft.category)}</select></label>
    </div>
    ${draft.kind === "photo" && !draft.eventId ? `<label>事件比對<select id="match-event" name="selectEvent">${options([["", "建立新事件／同地不同問題"], ...compareChoices.map(event => [event.id, event.id + "・" + event.title])], draft.selectEvent)}</select></label>` : ""}
    ${draft.kind === "photo" ? `<label>模擬審核結果<select name="match" id="report-match">${options([["same", "依確認資料審查"], ["uncertain", "不確定，待比對"]], draft.match)}</select></label>
    <label class="checkbox"><input type="checkbox" name="flag"${draft.flag ? " checked" : ""}> 模擬疑似異常，送待審</label>` : ""}
    ${btn("使用模擬定位", "report-location", "", "quiet small")}
  </details>`;
}

function renderReport() {
  const attached = eventById(draft.eventId);
  const isPhoto = draft.kind === "photo";
  if (previousReceipt?.accepted) return renderDone(previousReceipt);
  const title = attached ? "補充照片" : isPhoto ? (draft.source === "album" ? "上傳相簿" : "拍照回報") : "文字回報・徵求照片";
  return `<section class="report-page">
    <nav class="event-bar"><a href="${attached ? "#event/" + attached.id : "#forum"}" class="back" aria-label="取消回報">✕</a><b>${title}</b><span></span></nav>
    <h1 class="visually-hidden">${attached ? "補充照片" : "記錄通行問題"}</h1>
    ${previousReceipt ? renderReceipt(previousReceipt) : ""}
    <form id="report-form" autocomplete="off" novalidate>
      ${isPhoto ? reportPhoto() : ""}
      <section class="r-sec"><div class="r-k"><span>${isPhoto ? "位置" : "大概位置（在地圖上選）"}</span>${attached ? "" : btn(draft.showGeo ? "收起地圖" : isPhoto ? "改位置" : "在地圖上選", "toggle-geo", "", "link-btn")}</div>
        <div class="loc">${ICONS.pin}<b>${escapeHtml(placeLabel())}</b>${draft.coords ? `<small>${draft.coords.accuracy != null ? "±" + Math.round(draft.coords.accuracy) + "m" : "已選點"}</small>` : ""}</div>
        <div id="geo-slot" ${draft.showGeo && !attached ? "" : "hidden"}></div></section>
      ${tagPicker()}
      ${isPhoto ? `<section class="r-sec"><div class="txt-box"><textarea id="report-description" name="description" rows="2" maxlength="240" placeholder="說明（選填）">${escapeHtml(draft.description)}</textarea>${btn("AI 填寫", "ai-fill", "", "chip-btn")}</div></section>`
        : `<section class="r-sec"><div class="r-k"><span>問題是什麼（必填）</span></div><textarea id="report-description" name="description" rows="3" maxlength="240" placeholder="例如：出站右轉的轉角沒有人行道，只能走到車道上">${escapeHtml(draft.description)}</textarea></section>
        <section class="r-sec"><div class="r-k"><span>怎麼找到（選填，幫助前往拍照的人）</span></div><input id="report-hint" name="hint" maxlength="40" value="${escapeHtml(draft.hint)}" placeholder="例如：便利商店對面、公車站旁"></section>
        <p class="note-box">送出後會以「徵求照片」顯示在論壇，有人補上照片後才算有影像佐證。</p>`}
      ${similarCard()}
      ${demoFields()}
      <div class="form-submit"><p id="form-error" class="error" role="alert">${escapeHtml(draft.error)}</p>
        <button id="report-submit" class="button primary" type="submit"${draft.busy ? " disabled" : ""}>${draft.busy ? "處理照片…" : isPhoto ? "送出" : "發出徵求"}</button></div>
    </form>
    ${draft.peek ? peekSheet() : ""}
  </section>`;
}

function renderDone(receipt) {
  const event = receipt.record;
  return `<section class="report-page"><div class="done" id="report-receipt" tabindex="-1" aria-live="polite">
    <span class="ok" aria-hidden="true">✓</span><h1>${receipt.title}</h1>
    <p class="muted">${event ? "「" + escapeHtml(event.title) + "」" : ""}<br>${say("目前只存在這台裝置", "本機模擬結果")}</p>
    ${receipt.reward && SITE.demo ? `<p id="receipt-reward"><strong>${receipt.reward}</strong></p>` : ""}
    <div class="done-btns">${event ? `<a class="button primary" href="#event/${event.id}">看這則事件</a>` : ""}<a class="button" href="#forum">回到論壇</a>${btn("再回報一筆", "new-report", "", "quiet")}</div>
  </div></section>`;
}

function renderReceipt(receipt) {
  const event = receipt.record;
  const nearby = event ? state.events.filter(other => other.id !== event.id
    && other.district === event.district
    && Math.hypot(other.x - event.x, other.y - event.y) <= 60)
    .sort((first, second) => Number(second.category === event.category) - Number(first.category === event.category)) : [];
  const dayCount = event ? state.events.filter(other => other.place === event.place &&
    other.observations.some(row => row.time.slice(0, 10) === draft.time.slice(0, 10))).length : 0;
  return `<section class="receipt ${receipt.accepted ? "success" : "issue"}" id="report-receipt" tabindex="-1" aria-live="polite">
    <div class="section-head"><h2>${receipt.title}</h2><span class="status">${receipt.accepted ? say("已存在這台裝置", "本機模擬結果") : "尚未受理"}</span></div>
    ${receipt.detail ? `<p>${receipt.detail}</p>` : ""}
    ${receipt.reward ? `<p id="receipt-reward"><strong>${receipt.reward}</strong></p>` : ""}
    ${event ? `<p class="meta">事件 ${event.id} · 當天同地點事件 ${dayCount} 件</p>${countsOf(event)}
      ${nearby.length ? `<p class="meta">附近案例　${nearby.slice(0, 3).map(other => `<a href="#event/${other.id}">${escapeHtml(other.title)}</a>`).join(" · ")}</p>` : ""}
      <div class="form-actions"><a class="button primary" href="#event/${event.id}">查看原貼文</a>
      <a class="button" href="#map/${event.id}">查看地圖</a>${btn("再做一筆回報", "new-report", "", "quiet")}</div>` : ""}
    ${storageError ? '<p class="meta">請檢查儲存權限。</p>' : ""}
  </section>`;
}

async function localPhoto(draftToProcess) {
  const file = draftToProcess.uploadFile;
  const image = new Image();
  image.src = draftToProcess.uploadUrl;
  await image.decode();
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 560 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  context.fillStyle = "#363c42";
  for (const box of draftToProcess.masks) {
    context.fillRect((box.x - 5) * canvas.width / 100, (box.y - 6) * canvas.height / 100,
      canvas.width * .1, canvas.height * .12);
  }
  const bytes = await file.arrayBuffer();
  let key;
  if (globalThis.crypto?.subtle) {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    key = Array.from(hash, value => value.toString(16).padStart(2, "0")).join("");
  } else {
    let hash = 2166136261;
    for (const byte of new Uint8Array(bytes)) hash = Math.imul(hash ^ byte, 16777619);
    key = file.size + "-" + (hash >>> 0).toString(16);
  }
  return { photo: "local-" + key, image: canvas.toDataURL("image/jpeg", .78) };
}

async function submitReport(form) {
  if (draft.busy || previousReceipt?.accepted || !form.isConnected) return;
  for (const field of form.elements) {
    if (field.name && field.name !== "time") updateDraftFrom(field);
  }
  const fail = (message, field) => {
    draft.error = message;
    $("#form-error").textContent = message;
    if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); }
    else $("#form-error").scrollIntoView({ block: "nearest" });
  };
  const attached = eventById(draft.eventId);
  if (SITE.demo) {
    // 示範模式沿用原本的逐項檢查（驗收 F03）
    const rawTime = $("#report-time").value;
    draft.timeConfirmed = Boolean(rawTime);
    if (rawTime) draft.time = rawTime.length === 16 ? rawTime + ":00" : rawTime;
    const missing = !draft.timeConfirmed ? $("#report-time") : !draft.place.trim() ? $("#report-place") :
      !draft.description.trim() ? $("#report-description") : null;
    if (missing) {
      $("#report-form .demo-box").open = true;
      return fail("請填寫發現時間、問題地點及具體描述。", missing);
    }
  } else {
    if (draft.kind === "text" && !draft.description.trim()) return fail("請寫下問題是什麼。", $("#report-description"));
    if (!attached && !draft.tags.length) return fail("請至少選一個標籤。");
    if (!attached && !draft.coords && !draft.selectEvent) {
      draft.showGeo = true;
      render();
      Locator.nudge();
      return fail("請開啟定位，或在地圖上選位置。");
    }
    const target = eventById(draft.selectEvent) || attached;
    draft.time = draft.receivedAt = taipeiNow();
    draft.timeConfirmed = true;
    draft.district = target?.district || draftTown();
    draft.place = target?.place || placeLabel();
    draft.category = target?.category || P03.categoryOf(draft.tags);
    if (!draft.description.trim()) draft.description = target ? "補上現場照片。" : draft.tags.join("、") + "，行人難以通行。";
  }
  if (draft.kind === "photo" && !draft.photo && !draft.uploadFile) return fail(say("請先拍照或從相簿選一張照片。", "請選擇示範照片或本機照片。"));
  if(SITE.demo&&draft.uploadFile&&!draft.coords&&!draft.selectEvent){
    draft.showGeo = true; render();
    $("#form-error").textContent="請先使用裝置定位或手動選點，再送出本機照片。";
    $("#picker")?.setAttribute("open", "");
    $("#picker")?.scrollIntoView();
    return;
  }
  if(draft.kind==='photo' && !await ask('照片裡的人臉和車牌都遮好了嗎？送出前也請確認地點和事件正確。','確認送出'))return;
  if(!form.isConnected||draft.busy||previousReceipt?.accepted)return;
  if(draft.live) draft.receivedAt=taipeiNow();
  const submitted = draft;
  const person = state.person;
  let photos = { photo: draft.kind === "photo" ? draft.photo : "" };
  if (draft.kind === "photo" && draft.uploadFile) {
    submitted.busy = true;
    for(const field of form.elements) field.disabled=true;
    Geo.request++;
    $("#report-submit").disabled = true;
    $("#report-submit").textContent = "處理照片…";
    try {
      photos = await localPhoto(submitted);
      photos.extras = [];
      for (const extra of submitted.more) photos.extras.push(await localPhoto({ uploadFile: extra.file, uploadUrl: extra.url, masks: [] }));
    } catch {
      if (draft !== submitted || currentView !== "report") return;
      draft.error = "無法讀取此影像，請改選 JPG 或 PNG。";
      draft.busy = false;
      render();
      return;
    }
    submitted.busy = false;
    if (draft !== submitted || currentView !== "report") return;
  }
  draft.error = "";
  const area = window.TOWNS.find(town => town.name === submitted.district);
  const rough = !SITE.demo && !submitted.coords ? { coords: unprojectTown(area.x, area.y), approx: true } : {};
  previousReceipt = P03.review(state, {
    ...submitted, ...photos, ...rough, eventId: submitted.eventId || (submitted.kind === "photo" ? submitted.selectEvent : ""), person,
    tags: submitted.tags, wanted: submitted.kind === "text", hint: submitted.hint
  });
  if (previousReceipt.accepted) {
    state.time = submitted.receivedAt;
  }
  if ((previousReceipt.accepted || previousReceipt.pending) && !(await save())){
    previousReceipt=null;
    draft.error='未保存，已保留輸入，請重試。';
    render();
    return;
  }
  if(previousReceipt.accepted) discardUpload();
  render();
  window.scrollTo(0, 0);
  const receipt = $("#report-receipt");
  receipt?.focus({ preventScroll: true });
}

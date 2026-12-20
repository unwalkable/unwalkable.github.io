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
    mask: false, manual: false, masks: [], match: "same", flag: false, error: "", busy: false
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
  if (draft) {
    draft.uploadUrl = "";
    draft.uploadFile = null;
  }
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
  return `<section class="form-section">
    <div class="section-head"><h2>現場照片</h2>${preview ? `<span class="status">${draft.uploadFile ? "已選照片" : "示範照片 " + draft.photo}</span>` : ""}</div>
    ${preview ? `<div class="photo-stage ${draft.uploadFile ? "local-image" : "sample-image"}" id="photo-stage">
      <img id="report-image" src="${escapeHtml(draft.uploadUrl || window.PHOTOS.of(draft.photo).src)}" alt="${draft.uploadFile ? "選取的本機照片" : "實景示範照片，" + window.PHOTOS.of(draft.photo).place}">
      <span class="mask-layer" aria-hidden="true">${maskTiles()}</span>
      ${draft.manual ? '<button type="button" class="mask-target" data-action="add-mask" aria-label="在影像補上手動遮蔽"></button>' : ""}
    </div>` : ""}
    <div class="form-actions">
      ${say("", btn("使用示範照片", "sample", "", "primary"))}
      <label class="button file-picker ${say("primary", "")}">拍照<input id="camera-file" type="file" accept="image/*" capture="environment"></label>
      <label class="button file-picker">相簿選圖<input id="photo-file" type="file" accept="image/*"></label>
      ${say("", btn("重用已受理示範圖", "duplicate-photo", "", "quiet"))}
    </div>
    ${preview ? `<div class="processing">
      <div><strong>${say("遮住人臉和車牌", "模擬 AI 判讀與遮蔽")}</strong><p class="muted">${draft.uploadFile ? "照片不會自動遮蔽。按「手動補遮」，再點照片上的人臉和車牌。" :
        "示範照片標出固定的遮蔽區域。請在下方確認或更正分類、位置與說明。"}</p></div>
      <div class="form-actions">
        ${btn(draft.mask ? "顯示原始預覽" : "預覽遮蔽", "mask")}
        ${btn(draft.manual ? "完成手動補遮" : "手動補遮", "manual-mask", `aria-pressed="${draft.manual}"`)}
        ${draft.masks.length ? btn("復原補遮", "undo-mask", "", "quiet") : ""}
      </div>
    </div>` : ""}
  </section>`;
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

function reportSteps(isPhoto) {
  const ready = !isPhoto || Boolean(draft.photo || draft.uploadFile);
  const filled = Boolean(draft.timeConfirmed && draft.place.trim() && draft.description.trim());
  const now = !ready ? 0 : filled ? 2 : 1;
  return `<ol class="steps" aria-label="回報步驟">${[isPhoto ? "選照片" : "選文字回報", "確認地點與說明", "送出"].map((label, index) =>
    `<li class="${index < now ? "done" : index === now ? "now" : ""}"${index === now ? ' aria-current="step"' : ""}><b>${index + 1}</b>${label}</li>`).join("")}</ol>`;
}

function renderReport() {
  const attached = eventById(draft.eventId);
  const isPhoto = draft.kind === "photo";
  const isDone = previousReceipt?.accepted;
  const compareChoices = AIService.candidates(draft);
  return `<section class="report-page">
    <nav class="breadcrumbs"><a href="#forum">論壇</a>${attached ? `<span>／</span><a href="#event/${attached.id}">事件 ${attached.id}</a>` : ""}</nav>
    ${pageHeading(attached ? "補充照片" : "記錄通行問題", attached ? escapeHtml(attached.title) : "回報只存在這台裝置，不會上傳。", say("", '<span class="status">離線示範</span>'))}
    ${isDone ? "" : reportSteps(isPhoto)}
    ${previousReceipt ? renderReceipt(previousReceipt) : ""}
    ${isDone ? "" : `<form id="report-form" autocomplete="off" novalidate>
      ${attached ? "" : `<div class="tabs" aria-label="選擇回報方式">
        ${btn("照片回報", "report-kind", `data-value="photo" aria-pressed="${isPhoto}"`)}
        ${btn("文字回報", "report-kind", `data-value="text" aria-pressed="${!isPhoto}"`)}
      </div>`}
      ${sessionControls()}
      ${isPhoto ? reportPhoto() : '<p class="notice-inline">沒有照片也可以先回報，之後再補。文字回報沒有獎勵。</p>'}
      <section class="form-section">
        <div class="section-head"><h2>確認時間、位置與分類</h2>${say("", btn("使用模擬定位", "report-location", "", "quiet"))}</div>
        <div class="field-grid">
          <label>發現時間（台北）<input type="datetime-local" step="1" id="report-time" name="time" value="${draft.timeConfirmed ? escapeHtml(draft.time) : ""}" required></label>
          <label>鄉鎮市<select id="report-district" name="district">${options(P03.districts, draft.district)}</select></label>
          <label>問題地點<input id="report-place" name="place" value="${escapeHtml(draft.place)}" placeholder="例如：出口轉角" maxlength="100" required></label>
          <label>問題分類<select id="report-category" name="category">${options(P03.categories, draft.category)}</select></label>
        </div>
        <label>具體描述<textarea id="report-description" name="description" rows="3" maxlength="240" required placeholder="請描述通行障礙及發現情形">${escapeHtml(draft.description)}</textarea></label>
      </section>
      ${isPhoto ? `<section class="form-section"><h2>${say("是不是同一個問題", "確認模擬事件比對")}</h2>
        ${attached ? `<p>事件 ${attached.id} · ${escapeHtml(attached.title)}</p>` :
          `<label>${say("如果下面已經有人回報，選它就會合併", "模擬 AI 依分類和距離排序，請確認同案或新事件")}<select id="match-event" name="selectEvent">
          ${options([["", "建立新事件／同地不同問題"], ...compareChoices.map(event => [event.id, event.id + "・" + event.title])], draft.selectEvent)}</select></label>`}
        ${!SITE.demo ? "" : `<label>模擬審核結果<select name="match" id="report-match">${options([["same", "依確認資料審查"], ["uncertain", "不確定，待比對"]], draft.match)}</select></label>
        <label class="checkbox"><input type="checkbox" name="flag"${draft.flag ? " checked" : ""}> 模擬疑似異常，送待審</label>
        <p class="meta">比對按確認後的事件、地點與類型。20 公尺只用於論壇推薦。</p>`}
      </section>` : ""}
      <div class="form-submit"><p class="meta">${draft.coords ? "位置 · "+draft.coords.lat.toFixed(6)+", "+draft.coords.lon.toFixed(6) : say(attached ? "會加到這則事件的位置" : "還沒選位置，會先標在鄉鎮市中間。按「裝置定位」會更準", "未選座標，使用示範位置")}</p>
        <p id="form-error" class="error" role="alert">${escapeHtml(draft.error)}</p>
        <button id="report-submit" class="button primary" type="submit"${draft.busy ? " disabled" : ""}>${draft.busy ? "處理照片…" : isPhoto ? "確認送出照片" : "刊登文字回報"}</button>
      </div>
    </form>`}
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
  const rawTime = $("#report-time").value;
  draft.timeConfirmed = Boolean(rawTime);
  if (rawTime) draft.time = rawTime.length === 16 ? rawTime + ":00" : rawTime;
  const missing = !draft.timeConfirmed ? $("#report-time") : !draft.place.trim() ? $("#report-place") :
    !draft.description.trim() ? $("#report-description") : null;
  if (missing) {
    draft.error = "請填寫發現時間、問題地點及具體描述。";
    $("#form-error").textContent = draft.error;
    missing.setAttribute("aria-invalid", "true");
    missing.focus();
    return;
  }
  if (draft.kind === "photo" && !draft.photo && !draft.uploadFile) {
    draft.error = say("請先拍照或從相簿選一張照片。", "請選擇示範照片或本機照片。");
    $("#form-error").textContent = draft.error;
    $("#form-error").scrollIntoView({ block: "nearest" });
    return;
  }
  if(SITE.demo&&draft.uploadFile&&!draft.coords&&!draft.selectEvent){
    $("#form-error").textContent="請先使用裝置定位或手動選點，再送出本機照片。";
    $("#picker").open=true;
    $("#picker").scrollIntoView();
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
    ...submitted, ...photos, ...rough, eventId: submitted.eventId || (submitted.kind === "photo" ? submitted.selectEvent : ""), person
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
  const receipt = $("#report-receipt");
  receipt.focus({ preventScroll: true });
  receipt.scrollIntoView({ block: "start" });
}

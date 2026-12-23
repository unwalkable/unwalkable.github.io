"use strict";

function taipeiNow(){
  return new Date(Date.now()+28800000).toISOString().slice(0,19);
}
// shots：照片清單，每張各自記錄遮蔽位置；current：畫面上正在看的那一張
function makeDraft(id, mode) {
  const existing = eventById(id);
  return {
    kind: mode === "text" ? "text" : "photo", eventId: existing?.id || "", selectEvent: "",
    district: existing?.district || "", place: existing?.place || "", category: existing?.category || "",
    coords: existing ? Geo.point(existing) : Geo.position, description: "", hint: "",
    shots: [], current: 0, manual: false, tags: existing ? P03.tagsOf(existing).slice(0, 5) : [], tagInput: false,
    source: mode === "album" ? "album" : "camera", declined: false, peek: "", showGeo: mode === "text",
    error: "", busy: false
  };
}

function updateDraftFrom(field) {
  if (["description", "hint"].includes(field.name) && draft) draft[field.name] = field.value;
}

function discardUpload() {
  if (!draft) return;
  for (const shot of draft.shots) URL.revokeObjectURL(shot.url);
  draft.shots = [];
}

// 加入照片（最多 3 張），並切到剛加入的那張
function addFiles(files) {
  for (const file of files) {
    if (draft.shots.length >= 3) { draft.error = "一次最多 3 張照片。"; break; }
    draft.shots.push({ file, url: URL.createObjectURL(file), masks: [] });
    draft.current = draft.shots.length - 1;
  }
  draft.manual = false;
}

function similarEvent() {
  if (draft.eventId || draft.declined) return null;
  const origin = draft.coords || Geo.position;
  if (origin) return state.events.map(event => [event, Geo.distance(origin, Geo.point(event))])
    .filter(([, distance]) => distance <= 60).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
  return null;
}

function draftTown() {
  const attached = eventById(draft.eventId || draft.selectEvent);
  if (attached) return attached.district;
  return draft.coords ? townAt(draft.coords) : "";
}

function placeLabel() {
  const attached = eventById(draft.eventId || draft.selectEvent);
  if (attached) return attached.place;
  const town = draftTown();
  return town ? town + (draft.hint ? "・" + draft.hint : "附近") : "還沒選位置";
}

function maskTiles(shot) {
  return shot.masks.map(({ display }) =>
    `<span class="mask-block" style="left:${display.x}%;top:${display.y}%;width:${display.width}%;height:${display.height}%"></span>`).join("");
}

function reportPhoto() {
  const shot = draft.shots[draft.current];
  const count = draft.shots.length;
  const thumbs = count < 2 ? "" : draft.shots.map((item, index) => `<button type="button" class="thumb" data-action="show-photo" data-value="${index}"
    aria-label="查看第 ${index + 1} 張照片，已遮蔽 ${item.masks.length} 處" aria-pressed="${index === draft.current}"><img src="${escapeHtml(item.url)}" alt=""></button>`).join("");
  return `<section class="r-sec photos-sec">
    ${shot ? `<div class="photo-stage local-image" id="photo-stage">
      <img id="report-image" src="${escapeHtml(shot.url)}" alt="第 ${draft.current + 1} 張照片">
      <span class="mask-layer" aria-hidden="true">${maskTiles(shot)}</span>
      ${draft.manual ? '<button type="button" class="mask-target" data-action="add-mask" aria-label="點選要遮蔽的位置"></button>' : ""}
      <span class="stage-acts">${btn(draft.manual ? "完成遮蔽" : "遮蔽人臉車牌", "manual-mask", `aria-pressed="${draft.manual}"`, "chip-btn")}${shot.masks.length ? btn("復原", "undo-mask", "", "chip-btn") : ""}${btn("移除", "remove-photo", "", "chip-btn")}</span>
    </div>` : ""}
    <div class="thumb-row">${thumbs}
      ${count < 3 ? `<label class="add-tile" aria-label="${draft.source === "album" ? "從相簿加入照片" : "再拍一張"}">＋<input id="camera-file" type="file" accept="image/*"${draft.source === "album" ? " multiple" : ' capture="environment"'}></label>
        ${draft.source === "album" ? "" : `<label class="add-tile alt" aria-label="從相簿選圖">${ICONS.stack}<input id="photo-file" type="file" accept="image/*" multiple></label>`}` : ""}
      <span class="count">${count}/3</span></div>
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
  const src = shots[0]?.image || "";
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
    <div class="c-main"><div class="c-head"><strong>${who(row.person)}</strong><span class="meta">${timeLabel(row.time)}</span></div><p>${escapeHtml(index ? row.note || "補上一張照片。" : event.description || "沒有填寫說明。")}</p></div><div class="c-side">${thumbFor(row)}</div></div>`).join("");
  const first = draft.shots[0];
  return `<div class="peek" role="dialog" aria-label="查看可能相同的事件"><div class="peek-sheet">
    <span class="grip"></span>
    <div class="mini-head"><div><b>${escapeHtml(event.title)}</b><a class="place-link" href="#map/${event.id}">${ICONS.pin}<span>${escapeHtml(event.place)}</span></a></div>
      ${shots.length ? `<span class="mini-stack">${shots.slice(0, 3).reverse().map(row => `<img src="${escapeHtml(row.image)}" alt="">`).join("")}</span>` : ""}</div>
    <div class="messages">${reports}${chat}</div></div>
    <div class="draft-bar"><div class="draft-sum">${first ? `<img src="${escapeHtml(first.url)}" alt="">` : ""}<span><b>你的回報草稿</b> · ${draft.shots.length} 張 · ${draft.tags.map(tag => "#" + escapeHtml(tag)).join(" ")}</span></div>
      <div class="two">${btn("是同一件，加入", "join", `data-value="${event.id}"`, "primary")}${btn("返回填寫", "peek-close", "", "")}</div></div></div>`;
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
      ${isPhoto ? `<section class="r-sec"><div class="txt-box"><textarea id="report-description" name="description" rows="2" maxlength="240" placeholder="說明（選填）">${escapeHtml(draft.description)}</textarea>${btn("套用範本", "fill-template", "", "chip-btn")}</div></section>`
        : `<section class="r-sec"><div class="r-k"><span>問題是什麼（必填）</span></div><textarea id="report-description" name="description" rows="3" maxlength="240" placeholder="例如：出站右轉的轉角沒有人行道，只能走到車道上">${escapeHtml(draft.description)}</textarea></section>
        <section class="r-sec"><div class="r-k"><span>怎麼找到（選填，幫助前往拍照的人）</span></div><input id="report-hint" name="hint" maxlength="40" value="${escapeHtml(draft.hint)}" placeholder="例如：便利商店對面、公車站旁"></section>
        <p class="note-box">送出後會以「徵求照片」顯示在論壇，有人補上照片後才算有影像佐證。</p>`}
      ${similarCard()}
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
    <p class="muted">${event ? "「" + escapeHtml(event.title) + "」" : ""}<br>目前只存在這台裝置</p>
    <div class="done-btns">${event ? `<a class="button primary" href="#event/${event.id}">看這則事件</a>` : ""}<a class="button" href="#forum">回到論壇</a>${btn("再回報一筆", "new-report", "", "quiet")}</div>
  </div></section>`;
}

function renderReceipt(receipt) {
  return `<section class="receipt issue" id="report-receipt" tabindex="-1" aria-live="polite">
    <div class="section-head"><h2>${receipt.title}</h2><span class="status">尚未受理</span></div>
    ${receipt.detail ? `<p>${receipt.detail}</p>` : ""}
  </section>`;
}

async function localPhoto({ file, url, masks }) {
  const image = new Image();
  image.src = url;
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
  for (const box of masks) {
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
  for (const field of form.elements) updateDraftFrom(field);
  const fail = (message, field) => {
    draft.error = message;
    $("#form-error").textContent = message;
    if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); }
    else $("#form-error").scrollIntoView({ block: "nearest" });
  };
  const target = eventById(draft.eventId || draft.selectEvent);
  const isPhoto = draft.kind === "photo";
  if (isPhoto && !draft.shots.length) return fail("請先拍照或從相簿選一張照片。");
  if (!isPhoto && !draft.description.trim()) return fail("請寫下問題是什麼。", $("#report-description"));
  if (!target && !draft.tags.length) return fail("請至少選一個標籤。");
  if (!target && !draftTown()) {
    draft.showGeo = true;
    render();
    Locator.nudge();
    return fail("請開啟定位，或在地圖上選位置。");
  }
  if (isPhoto && !await ask("每張照片裡的人臉和車牌都遮好了嗎？送出前也請確認地點和事件正確。", "確認送出")) return;
  if (!form.isConnected || draft.busy || previousReceipt?.accepted) return;
  const submitted = draft;
  submitted.time = submitted.receivedAt = taipeiNow();
  submitted.district = draftTown();
  submitted.place = placeLabel();
  submitted.category = target?.category || P03.categoryOf(submitted.tags);
  let photos = { photo: "" };
  if (isPhoto) {
    submitted.busy = true;
    for (const field of form.elements) field.disabled = true;
    Geo.request++;
    $("#report-submit").textContent = "處理照片…";
    try {
      const [first, ...extras] = await Promise.all(submitted.shots.map(localPhoto));
      photos = { ...first, extras };
    } catch {
      submitted.busy = false;
      if (draft !== submitted || currentView !== "report") return;
      draft.error = "無法讀取此影像，請改選 JPG 或 PNG。";
      render();
      return;
    }
    submitted.busy = false;
    if (draft !== submitted || currentView !== "report") return;
  }
  draft.error = "";
  previousReceipt = P03.review(state, {
    ...submitted, ...photos, eventId: isPhoto ? target?.id || "" : "", person: state.person, wanted: !isPhoto
  });
  if (previousReceipt.accepted) {
    state.time = submitted.receivedAt;
  }
  if (previousReceipt.accepted && !(await save())){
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

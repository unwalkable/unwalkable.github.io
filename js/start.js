"use strict";

function redrawFocus(selector) {
  render();
  $(selector)?.focus({ preventScroll: true });
}

function changePhoto(delta) {
  const next = photoIndex + delta;
  if (next < 0 || next >= P03.photos(eventById()).length) return;
  photoIndex = next;
  redrawFocus('[data-action="photo-step"][data-value="' + delta + '"]:not(:disabled)');
}

async function resetScene() {
  const preset = $("#seed-choice").value;
  if (!await ask("重設後會清除這個瀏覽器的新回報與留言。", "重設")) return;
  Geo.clear();
  state = P03.seed();
  state.scenario = preset;
  const progress = { fifth: [4, 0], sixth: [5, 0], "cap-near": [24, 950], cap: [25, 1000] }[preset];
  if (progress) state.wallets.A.days[P03.date] = { count: progress[0], points: progress[1] };
  mapFilter = { district: "", category: "", period: "all", metric: "count", level: "event", pending: true };
  mapSelection = "";
  compare = [...REGION.compare];
  warehouseTab = "items";
  openedItem = null;
  marketNote = "";
  draft = null;
  previousReceipt = null;
  if(!await save()) return;
  render();
  syncCamera();
  $("#settings-result").textContent = "已重設示範情境。";
}

function addMask(event) {
  const stage = $("#photo-stage");
  const image = $("#report-image");
  const rect = stage.getBoundingClientRect();
  let bounds = rect;
  if (draft.uploadFile && image.naturalWidth) {
    const scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    bounds = { width, height, left: rect.left + (rect.width - width) / 2, top: rect.top + (rect.height - height) / 2 };
  }
  const x = event.detail ? (event.clientX - bounds.left) / bounds.width * 100 : 50;
  const y = event.detail ? (event.clientY - bounds.top) / bounds.height * 100 : 50;
  if (x < 0 || y < 0 || x > 100 || y > 100) return;
  draft.masks.push({ x, y });
  if (draft.uploadFile) {
    draft.masks.at(-1).display = {
      x: (bounds.left - rect.left + x * bounds.width / 100) / rect.width * 100,
      y: (bounds.top - rect.top + y * bounds.height / 100) / rect.height * 100,
      width: 10 * bounds.width / rect.width,
      height: 12 * bounds.height / rect.height
    };
  }
  redrawFocus('[data-action="add-mask"]');
}

async function setPerson(value) {
  if (!P03.people[value]) return;
  state.person = value;
  openedItem = null;
  await save();
}

function shareLink() {
  const display = $("#share-result");
  const url = new URL("#event/" + currentId, location.href).href;
  display.hidden = false;
  display.replaceChildren();
  const label = document.createElement("label");
  label.textContent = eventById().demo ? "事件連結" : "事件連結（這則回報只有這台裝置看得到）";
  const input = document.createElement("input");
  input.value = url;
  input.readOnly = true;
  label.append(input);
  display.append(label);
  input.focus();
  input.select();
}

async function action(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || (currentView === "report" && draft.busy)) return;
  const key = button.dataset.action;
  const value = button.dataset.value;
  switch (key) {
    case "enable-location":
    case "disable-location":
      Geo.clear();
      state.locationEnabled = key === "enable-location";
      await save();
      redrawFocus('[data-action="' + (state.locationEnabled ? "disable-location" : "enable-location") + '"]');
      break;
    case "sort":
      state.sort = value;
      await save();
      redrawFocus('[data-action="sort"][aria-pressed="true"]');
      break;
    case "photo-step":
      changePhoto(Number(value));
      break;
    case "event-tab":
      eventTab = value;
      replyId = null;
      redrawFocus('[data-action="event-tab"][aria-pressed="true"]');
      break;
    case "reply":
      replyId = Number(value);
      redrawFocus("#comment");
      break;
    case "cancel-reply":
      replyId = null;
      redrawFocus("#comment");
      break;
    case "react": {
      const reactions = eventById().comments.find(comment => comment.id === Number(value)).reactions;
      const index = reactions.indexOf(state.person);
      if (index >= 0) reactions.splice(index, 1);
      else reactions.push(state.person);
      await save();
      redrawFocus('[data-action="react"][data-value="' + Number(value) + '"]');
      break;
    }
    case "experience": {
      const experiences = eventById().experiences;
      const index = experiences.indexOf(state.person);
      if (index >= 0) experiences.splice(index, 1);
      else experiences.push(state.person);
      await save();
      redrawFocus('[data-action="experience"]');
      break;
    }
    case "share":
      shareLink();
      break;
    case "report-kind":
      discardUpload();
      draft.kind = value;
      draft.photo = "";
      draft.masks = [];
      draft.mask = false;
      draft.manual = false;
      draft.error = "";
      previousReceipt = null;
      render();
      break;
    case "sample":
    case "duplicate-photo":
      if (!draft.busy) useSample(key === "duplicate-photo");
      break;
    case "report-location":
      draft.coords=eventById(draft.eventId)?Geo.point(eventById(draft.eventId)):null;
      draft.place = eventById(draft.eventId)?.place || P03.location + "・出口轉角";
      draft.district = eventById(draft.eventId)?.district || P03.districts[0];
      draft.selectEvent = "";
      render();
      break;
    case "mask":
      draft.mask = !draft.mask;
      draft.manual = false;
      redrawFocus('[data-action="mask"]');
      break;
    case "manual-mask":
      draft.manual = !draft.manual;
      if (draft.manual) draft.mask = true;
      redrawFocus(draft.manual ? '[data-action="add-mask"]' : '[data-action="manual-mask"]');
      break;
    case "add-mask":
      addMask(event);
      break;
    case "undo-mask":
      draft.masks.pop();
      redrawFocus('[data-action="manual-mask"]');
      break;
    case "tag": {
      const index = draft.tags.indexOf(value);
      if (index >= 0) draft.tags.splice(index, 1);
      else if (draft.tags.length < 5) draft.tags.push(value);
      else draft.error = "最多 5 個標籤。";
      redrawFocus('[data-action="tag"][data-value="' + CSS.escape(value) + '"]');
      break;
    }
    case "tag-open":
      draft.tagInput = true;
      redrawFocus("#tag-new");
      break;
    case "tag-add": {
      const tag = ($("#tag-new").value || "").trim().replace(/^#/, "").replace(/\s+/g, "");
      if (tag && !draft.tags.includes(tag) && draft.tags.length < 5) draft.tags.push(tag);
      draft.tagInput = false;
      redrawFocus('[data-action="tag-open"]');
      break;
    }
    case "ai-fill":
      draft.description = (draft.tags.length ? draft.tags.join("、") : "通行受阻") + "，行人難以通過。";
      redrawFocus("#report-description");
      break;
    case "toggle-geo":
      draft.showGeo = !draft.showGeo;
      redrawFocus('[data-action="toggle-geo"]');
      break;
    case "peek":
      draft.peek = value;
      render();
      break;
    case "peek-close":
      draft.peek = "";
      redrawFocus('[data-action="peek"]');
      break;
    case "join":
      draft.selectEvent = value;
      draft.peek = "";
      if (eventById(value)) { draft.tags = P03.tagsOf(eventById(value)).slice(0, 5); }
      redrawFocus("#report-submit");
      break;
    case "decline":
      draft.declined = true;
      draft.selectEvent = "";
      redrawFocus("#report-submit");
      break;
    case "remove-photo":
      URL.revokeObjectURL(draft.more[Number(value)]?.url || "");
      draft.more.splice(Number(value), 1);
      render();
      break;
    case "remove-main": {
      if (draft.uploadUrl) URL.revokeObjectURL(draft.uploadUrl);
      const next = draft.more.shift();
      draft.uploadFile = next?.file || null;
      draft.uploadUrl = next?.url || "";
      draft.photo = "";
      draft.masks = []; draft.mask = false; draft.manual = false;
      render();
      break;
    }
    case "new-report":
      draft = makeDraft("", "photo");
      previousReceipt = null;
      go("report", "new");
      break;
    case "map-marker":
      mapSelection = value;
      if (eventById(value)) Atlas.center = Geo.point(eventById(value));
      redrawFocus('.map-marker[aria-pressed="true"]');
      break;
    case "warehouse-tab":
      warehouseTab = value;
      marketNote = "";
      redrawFocus('[data-action="warehouse-tab"][aria-pressed="true"]');
      break;
    case "open-box": {
      const index = state.wallets[state.person].boxes.indexOf(value);
      const item = P03.openBox(state, state.person, index);
      if (item) {
        openedItem = await save()?item:null;
        render();
      }
      break;
    }
    case "box-market":
      warehouseTab = "market";
      render();
      break;
    case "market-entry": {
      const entry = marketEntries[value];
      marketNote = entry.label + "展示・" + entry.title + "・" + entry.detail + "。交易尚未開放。";
      redrawFocus('[data-action="market-entry"][data-value="' + value + '"]');
      break;
    }
    case "reset":
      resetScene();
      break;
  }
}

async function fieldChange(event) {
  const field = event.target;
  if (currentView === "report" && draft.busy) return;
  if (field.dataset.map) {
    mapFilter[field.dataset.map] = field.type === "checkbox" ? field.checked : field.value;
    mapSelection = "";
    redrawFocus("#" + field.id);
    return;
  }
  if (field.dataset.compare !== undefined) {
    compare[Number(field.dataset.compare)] = field.value;
    redrawFocus("#" + field.id);
    return;
  }
  switch (field.id) {
    case "setting-home":
      state.home = field.value;
      await save();
      break;
    case "setting-person":
      await setPerson(field.value);
      render();
      break;
    case "setting-time":
      if (field.value) {
        state.time = field.value.length === 16 ? field.value + ":00" : field.value;
        await save();
      }
      break;
    case "setting-location":
      Geo.clear();
      state.locationEnabled = field.checked;
      await save();
      break;
    case "report-person":
      await setPerson(field.value);
      draft.time = draft.live ? taipeiNow() : state.time;
      draft.receivedAt = draft.time;
      render();
      break;
    case "report-preset":
      if (field.value) applyReportPreset(field.value);
      break;
    case "report-district":
      updateDraftFrom(field);
      draft.selectEvent = "";
      redrawFocus("#" + field.id);
      break;
    case "match-event": {
      updateDraftFrom(field);
      const existing = eventById(field.value);
      if (existing) {
        draft.category = existing.category;
        draft.place = existing.place;
      }
      redrawFocus("#match-event");
      break;
    }
    case "camera-file":
    case "photo-file": {
      const files = [...field.files];
      if (!files.length || draft.busy) return;
      draft.error = "";
      addFiles(files);
      render();
      break;
    }
    default:
      if (field.closest("#report-form")) updateDraftFrom(field);
  }
}

async function formSubmit(event) {
  if (event.target.matches("#report-form")) {
    event.preventDefault();
    submitReport(event.target);
  }
  if (event.target.matches("#comment-form")) {
    event.preventDefault();
    const eventRecord = eventById();
    const field = $("#comment");
    const body = field.value.trim();
    if (!body) {
      field.setCustomValidity("請輸入具體留言。");
      field.reportValidity();
      return;
    }
    if (eventTab === "chat") {
      const max = Math.max(0, ...eventRecord.comments.map(entry => entry.id));
      eventRecord.comments.push({ id: max + 1, person: state.person, body, replyTo: replyId, reactions: [] });
      replyId = null;
    } else {
      const photo = P03.photos(eventRecord)[photoIndex].photo;
      (eventRecord.suggestions[photo] ??= []).push({ person: state.person, body });
    }
    if(await save()) redrawFocus("#comment");
  }
}

const camera = $("#floating-camera");
const cameraMark = '<span class="camera-mark" aria-hidden="true"></span>';
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
let cameraPress = null;
let ignoreCameraClickUntil = 0;
let cameraIdleTimer = 0;

function awakenCamera() {
  camera.classList.remove("idle");
  clearTimeout(cameraIdleTimer);
  cameraIdleTimer = setTimeout(() => camera.classList.add("idle"), 3200);
}

// 相機固定在右下；只能拖到左右邊緣收起（不自由移動）。
function syncCamera(drag) {
  if(!state)return;
  const edge = drag ? null : state.camera?.edge;
  const width = edge ? 29 : 56;
  camera.classList.toggle("docked", Boolean(edge));
  camera.classList.toggle("left", edge === "left");
  camera.setAttribute("aria-label", edge ? "展開懸浮相機" : "相機：點一下拍照，長按選擇回報方式");
  camera.title = edge ? "點按展開相機" : "點一下拍照 · 長按選擇";
  camera.innerHTML = edge ? '<span aria-hidden="true">' + (edge === "left" ? "›" : "‹") + '</span>' : cameraMark;
  const left = drag ? drag.x - 28 : edge === "left" ? 0 : edge === "right" ? innerWidth - width : innerWidth - width - 18;
  const top = drag ? drag.y - 28 : edge ? clamp(state.camera.y * innerHeight, 70, innerHeight - 70) : innerHeight - 80;
  camera.style.left = Math.round(left) + "px";
  camera.style.top = Math.round(top) + "px";
  Locator.place();
}

// 三扇形：0–30° 文字回報、30–60° 上傳相簿、60–90° 拍照（以相機為圓心，向左為 0°、向上為 90°）
const FAN = [["text", "文字回報", '<svg viewBox="0 0 24 24"><path d="M5 6h14M5 11h14M5 16h9"/></svg>'],
  ["album", "上傳相簿", '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4 17 5-5 4 4 3-3 4 4"/></svg>'],
  ["photo", "拍照", '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>']];
const fan = document.createElement("div");
fan.className = "fan";
fan.hidden = true;
fan.setAttribute("role", "menu");
fan.setAttribute("aria-label", "選擇回報方式");
document.body.append(fan);
function openFan() {
  const rect = camera.getBoundingClientRect();
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, R = Math.min(150, innerWidth * .42);
  fan.dataset.cx = cx; fan.dataset.cy = cy; fan.dataset.r = R;
  fan.innerHTML = `<svg class="fan-arc" width="100%" height="100%"><path d="M${cx - R},${cy} A${R},${R} 0 0 1 ${cx},${cy - R}"/></svg>` +
    FAN.map(([key, label, icon], index) => {
      const angle = (15 + index * 30) * Math.PI / 180;
      const x = cx - R * Math.cos(angle), y = cy - R * Math.sin(angle);
      const lx = cx - (R + 70) * Math.cos(angle), ly = cy - (R + 52) * Math.sin(angle);
      return `<button type="button" role="menuitem" class="fan-item" data-fan="${key}" style="left:${x}px;top:${y}px" aria-label="${label}">${icon}</button><span class="fan-label" style="left:${lx}px;top:${ly}px">${label}</span>`;
    }).join("");
  fan.hidden = false;
  document.body.classList.add("fan-open");
}
function closeFan() { fan.hidden = true; document.body.classList.remove("fan-open"); }
function fanPick(x, y) {
  const dx = Number(fan.dataset.cx) - x, dy = Number(fan.dataset.cy) - y;
  if (Math.hypot(dx, dy) < 40) return "";
  const angle = Math.atan2(Math.max(0, dy), Math.max(0, dx)) * 180 / Math.PI;
  return angle < 30 ? "text" : angle < 60 ? "album" : "photo";
}
function highlightFan(key) {
  $$(".fan-item", fan).forEach(item => item.classList.toggle("on", item.dataset.fan === key));
}
fan.addEventListener("click", event => {
  const item = event.target.closest("[data-fan]");
  closeFan();
  if (item) startReport(item.dataset.fan);
});

// 不經過回報頁，直接開相機／相簿
const pickers = {};
for (const [key, extra] of [["photo", { capture: "environment" }], ["album", { multiple: true }]]) {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", hidden: true, ...extra });
  if (extra.capture) input.setAttribute("capture", extra.capture);
  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    if (!files.length) return;
    if (currentView === "report") discardUpload();
    draft = makeDraft("", key === "album" ? "album" : "");
    previousReceipt = null;
    addFiles(files);
    pendingDraft = draft;
    if (currentView === "report") currentView = "";
    go("report", "new", key === "album" ? "album" : "");
  });
  document.body.append(input);
  pickers[key] = input;
}
function startReport(kind) {
  if (currentView === "report") { discardUpload(); previousReceipt = null; }
  if (kind === "text") { pendingDraft = makeDraft("", "text"); if (currentView === "report") currentView = ""; return go("report", "new", "text"); }
  if (!state.locationEnabled && !Geo.position) Locator.nudge();
  if (SITE.demo) { pendingDraft = makeDraft("", kind === "album" ? "album" : ""); if (currentView === "report") currentView = ""; return go("report", "new", kind === "album" ? "album" : ""); }
  pickers[kind].click();
}

camera.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0) return;
  ignoreCameraClickUntil = 0;
  awakenCamera();
  camera.setPointerCapture(event.pointerId);
  cameraPress = { id: event.pointerId, x: event.clientX, y: event.clientY, mode: "" };
  cameraPress.timer = setTimeout(() => {
    if (!cameraPress || cameraPress.mode || state.camera?.edge) return;
    cameraPress.mode = "fan";
    navigator.vibrate?.(12);
    openFan();
  }, 380);
});

camera.addEventListener("pointermove", event => {
  if (cameraPress?.id !== event.pointerId) return;
  if (cameraPress.mode === "fan") return highlightFan(fanPick(event.clientX, event.clientY));
  if (!cameraPress.mode && Math.hypot(event.clientX - cameraPress.x, event.clientY - cameraPress.y) > 12) {
    clearTimeout(cameraPress.timer);
    cameraPress.mode = "drag";
    camera.classList.add("dragging");
  }
  if (cameraPress.mode === "drag") syncCamera({ x: event.clientX, y: event.clientY });
});

async function stopCamera(event) {
  if (cameraPress?.id !== event.pointerId) return;
  clearTimeout(cameraPress.timer);
  const press = cameraPress;
  cameraPress = null;
  camera.classList.remove("dragging");
  if (press.mode) ignoreCameraClickUntil = performance.now() + 500;
  if (press.mode === "fan") {
    const key = event.type === "pointerup" ? fanPick(event.clientX, event.clientY) : "";
    if (key) { closeFan(); startReport(key); }
    else if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 20) closeFan();
    // 原地放開：扇形留著，可再點選
  } else if (press.mode === "drag") {
    const edge = event.clientX < 70 ? "left" : event.clientX > innerWidth - 70 && Math.abs(event.clientY - (innerHeight - 52)) > 90 ? "right" : null;
    state.camera = edge ? { edge, y: clamp(event.clientY / innerHeight, .12, .88) } : null;
    await save();
    syncCamera();
  }
  awakenCamera();
}

camera.addEventListener("pointerup", stopCamera);
camera.addEventListener("pointercancel", stopCamera);
camera.addEventListener("contextmenu", event => event.preventDefault());
camera.addEventListener("keydown", event => {
  if (event.key === "ArrowUp" || event.key === "ContextMenu") { event.preventDefault(); openFan(); $(".fan-item", fan).focus(); }
});
document.addEventListener("keydown", event => { if (event.key === "Escape" && !fan.hidden) { closeFan(); camera.focus(); } });
document.addEventListener("pointerdown", event => { if (!fan.hidden && !event.target.closest(".fan-item,#floating-camera")) closeFan(); });
camera.addEventListener("click", async event => {
  if (event.detail && performance.now() < ignoreCameraClickUntil) return;
  awakenCamera();
  if (state.camera?.edge) {
    state.camera = null;
    await save();
    syncCamera();
    return;
  }
  if (!fan.hidden) return closeFan();
  startReport("photo");
});
camera.addEventListener("focus", awakenCamera);
window.addEventListener("resize", () => syncCamera());

// 定位提醒鈕：開網站時沒開定位就出現 3 秒；需要定位時再跳出並閃爍。
const Locator = (() => {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "locate-fab";
  button.hidden = true;
  button.setAttribute("aria-label", "開啟定位");
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/><circle cx="12" cy="12" r="7.5"/></svg><span class="locate-tip">開啟定位，看附近回報</span>';
  document.body.append(button);
  let timer = 0;
  const has = () => state?.locationEnabled || Geo.position;
  const hide = () => { button.hidden = true; button.classList.remove("pulse", "tip"); };
  button.addEventListener("click", () => {
    hide();
    if (SITE.demo) { Geo.clear(); state.locationEnabled = true; save(); render(); return; }
    Geo.locate();
  });
  return {
    place() {
      if (!state) return;
      const rect = camera.getBoundingClientRect();
      button.style.left = (state.camera?.edge ? innerWidth - 74 : rect.left) + "px";
      button.style.top = ((state.camera?.edge ? innerHeight - 80 : rect.top) - 68) + "px";
    },
    show(seconds = 3, pulse = false) {
      if (has()) return hide();
      this.place();
      button.hidden = false;
      button.classList.toggle("pulse", pulse);
      button.classList.add("tip");
      clearTimeout(timer);
      timer = setTimeout(hide, seconds * 1000);
    },
    nudge() { this.show(6, true); },
    hide
  };
})();


let touch = null;
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "transform .26s cubic-bezier(.22,.8,.24,1)";

// 翻頁：目前這頁與下一頁並排，跟著手指一起移動，放開後接續滑到定位。
function pageGhost(target) {
  const ghost = document.createElement("div");
  ghost.className = "page-ghost";
  const top = $(".site-header").getBoundingClientRect().bottom;
  ghost.style.top = Math.max(0, top) + "px";
  const html = target === "map" ? renderMap() : target === "drawer" ? "" : renderForum(target);
  ghost.innerHTML = `<div class="ghost-inner ${target === "map" ? "map" : "forum"}">${html}</div>`;
  for (const node of ghost.querySelectorAll("[id]")) node.removeAttribute("id");
  document.body.append(ghost);
  return ghost;
}
function drawerGhost() {
  const ghost = document.createElement("div");
  ghost.className = "drawer-ghost";
  ghost.innerHTML = `<div class="drawer-ghost-panel">${$("#drawer").innerHTML}</div><div class="drawer-ghost-shade"></div>`;
  for (const node of ghost.querySelectorAll("[id]")) node.removeAttribute("id");
  document.body.append(ghost);
  return ghost;
}
function moveIndicator(dx) {
  const bar = $("#feed-tabs .tab-ind");
  if (!bar) return;
  bar.style.transition = dx === null ? EASE : "none";
  bar.style.transform = dx === null ? "" : `translateX(${-dx / innerWidth * 100}%)`;
}

$("#main").addEventListener("touchstart", event => {
  if (event.touches.length !== 1 || event.target.closest("button,input,select,textarea,label,[data-pull]")) {
    touch = null;
    return;
  }
  const finger = event.touches[0];
  touch = { x: finger.clientX, y: finger.clientY, gallery: Boolean(event.target.closest("[data-gallery]")),
    onMap: Boolean(event.target.closest(".map-surface,#atlas,.map-filters")), view: currentView, axis: "", dx: 0 };
}, { passive: true });

let frame = 0;
$("#main").addEventListener("touchmove", event => {
  if (!touch || touch.gallery || touch.onMap || !["forum", "map"].includes(currentView)) return;
  const finger = event.touches[0];
  const dx = finger.clientX - touch.x, dy = finger.clientY - touch.y;
  if (!touch.axis && Math.hypot(dx, dy) > 10) touch.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
  if (touch.axis !== "x" || reduceMotion()) return;
  const direction = dx > 0 ? "right" : "left";
  if (touch.direction !== direction) {
    touch.ghost?.remove();
    touch.ghost = null;
    touch.direction = direction;
    touch.target = currentView === "forum" ? swipeTarget(direction) : direction === "right" ? "nearby" : null;
    if (touch.target === "drawer") touch.ghost = drawerGhost();
    else if (touch.target) touch.ghost = pageGhost(touch.target);
  }
  touch.dx = touch.target ? dx : dx * .25;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!touch) return;
    const main = $("#main");
    main.style.transition = "none";
    if (touch.target === "drawer") {
      main.style.transform = "";
      const panel = touch.ghost.firstElementChild;
      const width = panel.offsetWidth;
      panel.style.transform = `translateX(${Math.min(0, touch.dx - width)}px)`;
      touch.ghost.lastElementChild.style.opacity = Math.min(1, touch.dx / width);
      return;
    }
    main.style.transform = `translateX(${touch.dx}px)`;
    if (touch.ghost) touch.ghost.style.transform = `translateX(${touch.dx + (direction === "left" ? innerWidth : -innerWidth)}px)`;
    if (currentView === "forum" && touch.target && touch.target !== "map") moveIndicator(touch.dx);
    if (touch.target === "map") $("#feed-tabs").style.transform = `translateX(${touch.dx}px)`;
  });
}, { passive: true });

function resetSwipe(start) {
  const main = $("#main");
  main.style.transition = EASE;
  main.style.transform = "";
  moveIndicator(null);
  const tabs = $("#feed-tabs");
  tabs.style.transition = EASE; tabs.style.transform = "";
  if (start?.ghost) {
    const ghost = start.ghost;
    if (start.target === "drawer") {
      ghost.firstElementChild.style.transition = EASE;
      ghost.firstElementChild.style.transform = "translateX(-100%)";
      ghost.lastElementChild.style.transition = "opacity .26s";
      ghost.lastElementChild.style.opacity = 0;
    } else {
      ghost.style.transition = EASE;
      ghost.style.transform = `translateX(${start.direction === "left" ? innerWidth : -innerWidth}px)`;
    }
    setTimeout(() => ghost.remove(), 280);
  }
}

async function finishSwipe(start) {
  const main = $("#main");
  const ghost = start.ghost;
  if (start.target === "drawer") {
    ghost.firstElementChild.style.transition = EASE;
    ghost.firstElementChild.style.transform = "translateX(0)";
    ghost.lastElementChild.style.transition = "opacity .26s";
    ghost.lastElementChild.style.opacity = 1;
    await new Promise(resolve => setTimeout(resolve, 260));
    main.style.transform = "";
    $("#drawer").classList.add("instant");
    $("#drawer").showModal();
    requestAnimationFrame(() => { ghost.remove(); $("#drawer").classList.remove("instant"); });
    return;
  }
  const out = start.direction === "left" ? -innerWidth : innerWidth;
  main.style.transition = EASE;
  main.style.transform = `translateX(${out}px)`;
  if (ghost) { ghost.style.transition = EASE; ghost.style.transform = "translateX(0)"; }
  if (currentView === "forum" && start.target !== "map") {
    const bar = $("#feed-tabs .tab-ind");
    bar.style.transition = EASE;
    bar.style.transform = `translateX(${start.direction === "left" ? 100 : -100}%)`;
  }
  if (start.target === "map") { const tabs = $("#feed-tabs"); tabs.style.transition = EASE; tabs.style.transform = `translateX(${out}px)`; }
  await new Promise(resolve => setTimeout(resolve, 260));
  // 換成真正的頁面，再把暫時的畫面拿掉（內容相同，不會閃）
  main.style.transition = "none";
  main.style.transform = "";
  const tabs = $("#feed-tabs");
  tabs.style.transition = "none"; tabs.style.transform = "";
  if (start.target === "map") go("map");
  else if (currentView === "map") { state.sort = "nearby"; save(false); go("forum"); }
  else { state.sort = start.target; save(false); render(); }
  window.scrollTo(0, 0);
  requestAnimationFrame(() => ghost?.remove());
}

$("#main").addEventListener("touchcancel", () => { const start = touch; touch = null; resetSwipe(start); }, { passive: true });
$("#main").addEventListener("touchend", async event => {
  if (!touch) return;
  const start = touch;
  touch = null;
  cancelAnimationFrame(frame);
  const finger = event.changedTouches[0];
  const x = finger.clientX - start.x;
  const y = finger.clientY - start.y;
  const swiped = !(Math.abs(x) < 50 || Math.abs(x) < Math.abs(y) * 1.4 || start.view !== currentView);
  if (start.gallery && currentView === "event") { if (swiped) changePhoto(x < 0 ? 1 : -1); return; }
  if (!["forum", "map"].includes(currentView)) return;
  const direction = x > 0 ? "right" : "left";
  const target = !swiped ? null : currentView === "forum" ? swipeTarget(direction) : direction === "right" && !start.onMap ? "nearby" : null;
  if (!target || start.onMap) return resetSwipe(start);
  if (reduceMotion() || !start.ghost || start.direction !== direction) {
    start.ghost?.remove();
    resetSwipe(null);
    if (target === "drawer") return $("#drawer").showModal();
    if (target === "map") return go("map");
    if (currentView === "map") { state.sort = "nearby"; save(false); return go("forum"); }
    state.sort = target; save(false); render(); window.scrollTo(0, 0); return;
  }
  finishSwipe({ ...start, target });
}, { passive: true });

// 向右滑＝手指由左往右。順序：側欄 ← 最新 ⇄ 今日熱門 ⇄ 附近 → 地圖
const FEED_ORDER = ["latest", "popular", "nearby"];
function swipeTarget(direction) {
  const index = Math.max(0, FEED_ORDER.indexOf(state.sort));
  if (direction === "right" && index === 0) return "drawer";
  if (direction === "left" && index === FEED_ORDER.length - 1) return "map";
  return FEED_ORDER[index + (direction === "left" ? 1 : -1)];
}

// 貼文詳情：拖曳「留言｜建議」那一列，上拉專注留言、下拉恢復
let pull = null;
$("#main").addEventListener("touchstart", event => {
  const bar = event.target.closest("[data-pull]");
  pull = bar ? { y: event.touches[0].clientY } : null;
}, { passive: true });
$("#main").addEventListener("touchend", event => {
  if (!pull) return;
  const dy = event.changedTouches[0].clientY - pull.y;
  pull = null;
  if (Math.abs(dy) < 30) return;
  setFocus(dy < 0);
}, { passive: true });
function setFocus(on) {
  if (currentView !== "event" || eventFocus === on) return;
  eventFocus = on;
  $(".event-detail")?.classList.toggle("focus", on);
  window.scrollTo(0, 0);
}
$("#main").addEventListener("click", event => {
  if (event.target.closest(".grip")) setFocus(!eventFocus);
});

// 論壇留言框：熱門與最新輪流（每 4 秒）
setInterval(() => {
  if (currentView !== "forum" || reduceMotion()) return;
  for (const box of $$('.quote[data-rotate="2"]')) {
    const items = $$(".quote-item", box);
    const shown = items.findIndex(item => !item.hidden);
    items.forEach((item, index) => { item.hidden = index !== (shown + 1) % items.length; });
  }
}, 4000);

// 整則貼文（上下兩條分隔線之間）都能點進事件；按鈕和連結維持自己的功能。
$("#main").addEventListener("click", event => {
  const card = event.target.closest(".event-card[data-event]");
  if (!card || event.target.closest("a,button,input,select,textarea,label")) return;
  if (getSelection()?.toString()) return;
  go("event", card.dataset.event);
});

// 選單與通知：開關都用滑動動畫；選單也可向左滑關閉。
function closeSheet(dialog) {
  if (!dialog.open || dialog.classList.contains("closing")) return;
  if (reduceMotion()) return dialog.close();
  dialog.style.transform = "";
  dialog.classList.add("closing");
  setTimeout(() => { dialog.classList.remove("closing"); dialog.close(); }, 190);
}
for (const [trigger, dialog] of [["#open-drawer", "#drawer"], ["#open-notices", "#notices"]]) {
  $(trigger).addEventListener("click", () => $(dialog).showModal());
  $(dialog).addEventListener("click", event => {
    if (event.target === $(dialog) || event.target.closest("[data-close]")) closeSheet($(dialog));
    else if (event.target.closest("a")) $(dialog).close();
  });
  $(dialog).addEventListener("cancel", event => { event.preventDefault(); closeSheet($(dialog)); });
}
{
  const drawer = $("#drawer");
  let drag = null;
  drawer.addEventListener("touchstart", event => { drag = { x: event.touches[0].clientX, y: event.touches[0].clientY, dx: 0 }; }, { passive: true });
  drawer.addEventListener("touchmove", event => {
    if (!drag) return;
    const dx = event.touches[0].clientX - drag.x, dy = event.touches[0].clientY - drag.y;
    if (!drag.axis && Math.hypot(dx, dy) > 10) drag.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (drag.axis !== "x") return;
    drag.dx = Math.min(0, dx);
    drawer.style.transition = "none";
    drawer.style.transform = `translateX(${drag.dx}px)`;
  }, { passive: true });
  drawer.addEventListener("touchend", () => {
    if (!drag) return;
    const far = drag.dx < -60;
    drag = null;
    drawer.style.transition = "";
    if (far) closeSheet(drawer);
    else drawer.style.transform = "";
  }, { passive: true });
}

{
  const entries = [...PAGES.filter(page => page.menu), ...COMING];
  const list = group => entries.filter(entry => entry.group === group).sort((a, b) => a.order - b.order).map(entry => entry.id
    ? `<a href="#${entry.id}">${entry.menu}</a>`
    : `<button type="button" class="coming" data-note="${escapeHtml(entry.note)}">${entry.menu}<span class="soon">維修中</span></button>`).join("");
  $("#drawer-nav").innerHTML = `<div class="drawer-group">${list("main")}</div><div class="drawer-group foot">${list("foot")}</div>`;
  $("#drawer-nav").addEventListener("click", event => {
    const item = event.target.closest(".coming");
    if (!item) return;
    $("#drawer").close();
    ask(item.firstChild.textContent + "・維修中\n" + item.dataset.note, "知道了");
  });
}
$("#toggle-view").addEventListener("click", () => go(currentView === "map" ? "forum" : "map"));
$(".brand strong").textContent = SITE.name;
$(".brand small").textContent = SITE.tagline;
$("#open-drawer").innerHTML = '<span class="menu-mark" aria-hidden="true"></span>';
$("#open-notices").innerHTML = '<span class="bell-mark" aria-hidden="true"></span>';
$(".skip").addEventListener("click", event => { event.preventDefault(); $("#main").focus(); });
$("#main").addEventListener("click", action);
$("#feed-tabs").addEventListener("click", action);
$("#main").addEventListener("change", fieldChange);
$("#main").addEventListener("submit", formSubmit);
$("#main").addEventListener("input", event => {
  if (event.target.closest("#report-form") && !draft.busy) {
    event.target.removeAttribute("aria-invalid");
    updateDraftFrom(event.target);
  } else if (event.target.id === "comment") event.target.setCustomValidity("");
});

window.addEventListener("hashchange", () => {
  Geo.request++;
  Geo.message="";
  const [view, id = "", mode = ""] = location.hash.slice(1).split("/");
  if (currentView === "report" && pendingDraft !== draft && (view !== "report" || currentId !== id || currentMode !== mode)) discardUpload();
  if (view === "map" && id) {
    mapSelection = "";
    if(eventById(id)) Atlas.center=Geo.point(eventById(id));
    if (id !== currentId) mapFilter = { district: "", category: "", period: "all", metric: "count", level: "event", pending: true };
  }
  if(state) displayRoute(true);
  if (state && view === "map") Locator.nudge();
});

document.body.inert=true;
Repository.open().then(data=>{
  state=data;
  displayRoute();
  syncCamera();
  awakenCamera();
  document.body.inert=false;
  if (!SITE.demo && navigator.permissions?.query) navigator.permissions.query({ name: "geolocation" })
    .then(status => status.state === "granted" ? Geo.locate() : Locator.show()).catch(() => Locator.show());
  else Locator.show();
}).catch(()=>{
  document.body.inert=false;
  document.body.textContent='無法開啟這台裝置上的資料。請關閉無痕模式或其他分頁，確認空間足夠後重新整理。';
});

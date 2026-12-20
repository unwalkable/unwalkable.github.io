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
      const file = field.files[0];
      if (!file || draft.busy) return;
      discardUpload();
      draft.photo = "";
      draft.uploadFile = file;
      draft.live=true;
      draft.time=draft.receivedAt=taipeiNow();
      draft.uploadUrl = URL.createObjectURL(file);
      draft.masks = [];
      draft.mask = false;
      draft.manual = false;
      draft.timeConfirmed = true;
      draft.error = "";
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

function syncCamera(custom) {
  if(!state)return;
  const position = custom || state.camera;
  const edge = position?.edge;
  const width = edge ? 29 : 48;
  camera.classList.toggle("docked", Boolean(edge));
  camera.classList.toggle("left", edge === "left");
  camera.setAttribute("aria-label", edge ? "展開懸浮相機" : "相機：開啟回報");
  camera.title = edge ? "點按展開相機" : "回報 · 長按可移動";
  camera.innerHTML = edge ? '<span aria-hidden="true">' + (edge === "left" ? "›" : "‹") + '</span>' : cameraMark;
  const left = edge === "left" ? 0 : edge === "right" ? innerWidth - width :
    position ? clamp(position.x * innerWidth - width / 2, 8, innerWidth - width - 8) : innerWidth - width - 18;
  const top = position ? clamp(position.y * innerHeight - 24, 66, innerHeight - 56) : innerHeight - 72;
  camera.style.left = Math.round(left) + "px";
  camera.style.top = Math.round(top) + "px";
}

camera.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0) return;
  ignoreCameraClickUntil = 0;
  const rect = camera.getBoundingClientRect();
  awakenCamera();
  camera.setPointerCapture(event.pointerId);
  cameraPress = {
    id: event.pointerId, x: event.clientX, y: event.clientY, started: false,
    dx: event.clientX - rect.left - rect.width / 2, dy: event.clientY - rect.top - 24
  };
  cameraPress.timer = setTimeout(() => {
    if (!cameraPress) return;
    cameraPress.started = true;
    camera.classList.add("dragging");
  }, 350);
});

camera.addEventListener("pointermove", event => {
  if (cameraPress?.id !== event.pointerId || !cameraPress.started) return;
  const x = (event.clientX - cameraPress.dx) / innerWidth;
  const y = (event.clientY - cameraPress.dy) / innerHeight;
  cameraPress.position = { x, y };
  syncCamera(cameraPress.position);
});

async function stopCamera(event) {
  if (cameraPress?.id !== event.pointerId) return;
  clearTimeout(cameraPress.timer);
  if (cameraPress.started) {
    ignoreCameraClickUntil = performance.now() + 500;
    const position = cameraPress.position;
    if (position && event.type === "pointerup") {
      const x = position.x * innerWidth;
      state.camera = { x: clamp(position.x, 0, 1), y: clamp(position.y, 0, 1),
        edge: x < 36 ? "left" : x > innerWidth - 36 ? "right" : null };
      await save();
    }
    syncCamera();
  }
  cameraPress = null;
  camera.classList.remove("dragging");
  awakenCamera();
}

camera.addEventListener("pointerup", stopCamera);
camera.addEventListener("pointercancel", stopCamera);
camera.addEventListener("click", async event => {
  if (event.detail && performance.now() < ignoreCameraClickUntil) return;
  awakenCamera();
  if (state.camera?.edge) {
    const edge = state.camera.edge;
    state.camera = { x: edge === "left" ? 54 / innerWidth : 1 - 54 / innerWidth, y: state.camera.y, edge: null };
    await save();
    syncCamera();
    return;
  }
  if (currentView === "report") {
    discardUpload();
    draft = makeDraft("", "photo");
    previousReceipt = null;
  }
  go("report", "new");
});
camera.addEventListener("focus", awakenCamera);
window.addEventListener("resize", () => syncCamera());

let touch = null;
$("#main").addEventListener("touchstart", event => {
  if (event.touches.length !== 1 || event.target.closest("button,input,select,textarea,label")) {
    touch = null;
    return;
  }
  const finger = event.touches[0];
  touch = { x: finger.clientX, y: finger.clientY, gallery: Boolean(event.target.closest("[data-gallery]")), view: currentView };
}, { passive: true });

$("#main").addEventListener("touchcancel", () => { touch = null; }, { passive: true });
$("#main").addEventListener("touchend", event => {
  if (!touch) return;
  const start = touch;
  touch = null;
  const finger = event.changedTouches[0];
  const x = finger.clientX - start.x;
  const y = finger.clientY - start.y;
  if (Math.abs(x) < 60 || Math.abs(x) < Math.abs(y) * 1.6 || start.view !== currentView) return;
  if (start.gallery && currentView === "event") changePhoto(x < 0 ? 1 : -1);
  else if (currentView === "forum" && x > 0) go("map");
  else if (currentView === "map" && x < 0) go("forum");
}, { passive: true });

for (const [trigger, dialog] of [["#open-drawer", "#drawer"], ["#open-notices", "#notices"]]) {
  $(trigger).addEventListener("click", () => $(dialog).showModal());
  $(dialog).addEventListener("click", event => {
    if (event.target === $(dialog) || event.target.closest("[data-close],a")) $(dialog).close();
  });
}

$("#drawer-nav").innerHTML = PAGES.filter(page => page.menu).map(page => `<a href="#${page.id}">${page.menu}</a>`).join("");
$(".brand strong").textContent = SITE.name;
$(".brand small").textContent = SITE.tagline;
$("#open-drawer").innerHTML = '<span class="menu-mark" aria-hidden="true"></span>';
$("#open-notices").innerHTML = '<span class="bell-mark" aria-hidden="true"></span>';
$(".skip").addEventListener("click", event => { event.preventDefault(); $("#main").focus(); });
$("#main").addEventListener("click", action);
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
  if (currentView === "report" && (view !== "report" || currentId !== id || currentMode !== mode)) discardUpload();
  if (view === "map" && id) {
    mapSelection = "";
    if(eventById(id)) Atlas.center=Geo.point(eventById(id));
    if (id !== currentId) mapFilter = { district: "", category: "", period: "all", metric: "count", level: "event", pending: true };
  }
  if(state) displayRoute(true);
});

document.body.inert=true;
Repository.open().then(data=>{
  state=data;
  displayRoute();
  syncCamera();
  awakenCamera();
  document.body.inert=false;
}).catch(()=>{
  document.body.inert=false;
  document.body.textContent='無法開啟這台裝置上的資料。請關閉無痕模式或其他分頁，確認空間足夠後重新整理。';
});

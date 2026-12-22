"use strict";

// 展示模式與一般模式用不同文字時使用。
const say = (normal, demo) => SITE.demo ? demo : normal;
const who = id => SITE.demo ? "匿名觀察者 " + id : id === "A" ? "我" : "示範觀察者";
const initial = id => SITE.demo ? id : id === "A" ? "我" : "示";
const demoTag = event => event.demo && !SITE.demo ? '<span class="status demo-tag">示範</span>' : "";
const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));
let storageError=false;
let state;
let currentView = "forum";
let currentId = "";
let currentMode = "";
let eventTab = "chat";
let photoIndex = 0;
let replyId = null;
let warehouseTab = "items";
let openedItem = null;
let mapFilter = { district: "", category: "", period: "all", metric: "count", level: "event", pending: true };
let compare = [...REGION.compare];
let previousReceipt = null;
let draft = null;
let pendingDraft = null; // 已準備好的回報草稿（例如剛拍好的照片），進回報頁時沿用

async function save(lock = true) {
  try {
    // lock=false：只存畫面偏好（例如分頁），不鎖住畫面，連續滑動不會被吃掉
    if (lock) document.body.inert=true;
    const next=JSON.stringify({...state,locationEnabled:state.locationEnabled&&!Geo.position});
    await Repository.write(next);
    storageError = false;
    return true;
  } catch(error) {
    storageError = true;
    state=committed?JSON.parse(committed):P03.seed();
    alert(error.message==='changed'?'另一分頁已更新資料，請重載後再操作。':'未能保存，本次操作已撤回。請檢查瀏覽器儲存權限及剩餘空間後重試。');
    return false;
  } finally {if (lock) document.body.inert=false}
}

function ask(message, label = "確定") {
  const dialog = $("#ask");
  const locked = document.body.inert;
  document.body.inert = false;
  $("#ask-text").textContent = message;
  $('[data-answer="yes"]', dialog).textContent = label;
  return new Promise(resolve => {
    const finish = answer => {
      dialog.onclick = dialog.oncancel = null;
      if (dialog.open) dialog.close();
      document.body.inert = locked;
      resolve(answer);
    };
    dialog.onclick = event => {
      const answer = event.target.closest("[data-answer]")?.dataset.answer;
      if (answer) finish(answer === "yes");
    };
    dialog.oncancel = event => { event.preventDefault(); finish(false); };
    dialog.showModal();
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function options(values, active) {
  return values.map(value => {
    const [id, label] = Array.isArray(value) ? value : [value, value];
    return `<option value="${escapeHtml(id)}"${id === active ? " selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
}

function btn(label, action, extra = "", kind = "") {
  return `<button type="button" class="button ${kind}" data-action="${action}" ${extra}>${label}</button>`;
}

function pageHeading(title, description = "", extra = "") {
  return `<div class="page-heading"><div><h1>${title}</h1>${description ? `<p class="muted">${description}</p>` : ""}</div>${extra}</div>`;
}

function timeLabel(time, full = false) {
  if (!time) return "—";
  return full ? time.replace("T", " ") : time.slice(11, 16);
}

function shortTime(time) {
  return (time.slice(0, 10) === state.time.slice(0, 10) ? "今天 " : time.slice(5, 10).replace("-", "/") + " ") + time.slice(11, 16);
}

function showTime(time) {
  return `<time datetime="${escapeHtml(time)}+08:00">${timeLabel(time, true)}</time>`;
}

function eventById(id = currentId) {
  return state.events.find(event => event.id === id);
}

function statusOf(event) {
  const count = P03.metrics(event);
  return count.photos ? { label: "已有影像佐證", style: "verified", level: count.reporters > 1 ? "L2" : "L1" }
    : { label: "待影像佐證", style: "pending", level: "L0" };
}

function statusLabel(event) {
  const status = statusOf(event);
  return `<span class="status ${status.style}">${status.label}</span>`;
}

function countsOf(event) {
  const count = P03.metrics(event);
  return `<ul class="counts" aria-label="事件統計">
    <li><b>${count.reports}</b> 回報／觀察</li><li><b>${count.reporters}</b> 獨立影像回報者</li>
    <li><b>${count.experiences}</b> 共同經歷</li></ul>`;
}

function photoHtml(row, extraClass = "") {
  if (!row?.photo) return "";
  const sample = !row.image;
  const photo = sample ? window.PHOTOS.of(row.photo) : null;
  const src = sample ? photo.src : row.image;
  return `<div class="public-photo ${extraClass} ${sample ? "sample" : "user-image"}">
    <img src="${escapeHtml(src)}" alt="${sample ? photo.place + "實景，作為示意" : "使用者拍攝的照片"}" draggable="false">
    ${sample ? (row.sampleMasks || []).map(mask => `<i class="mask-block" aria-hidden="true" style="left:${Number(mask.x)}%;top:${Number(mask.y)}%;width:10%;height:12%"></i>`).join("") : ""}
    <span class="photo-credit">${sample ? "實景示意 · " + escapeHtml(photo.author) + " " + photo.year + " · " + photo.license : "使用者照片"}</span></div>`;
}

function linkFor(view, id = "", mode = "") {
  return "#" + [view, id, mode].filter(Boolean).join("/");
}

function go(view, id = "", mode = "") {
  const next = linkFor(view, id, mode);
  if (location.hash === next) displayRoute(true);
  else location.hash = next;
}

function displayRoute(scroll = false) {
  const [wanted, id = "", mode = ""] = location.hash.slice(1).split("/");
  if (!SITE.demo) state.time = taipeiNow();
  const view = hasPage(wanted) ? wanted : hasPage(state.home) ? state.home : "forum";
  if (view === "event" && !eventById(id)) {
    go("forum");
    return;
  }
  if (view !== currentView || id !== currentId || mode !== currentMode) {
    photoIndex = 0;
    eventTab = "chat";
    replyId = null;
    if (view === "report") {
      draft = pendingDraft || makeDraft(id, mode);
      previousReceipt = null;
    }
    eventFocus = false;
  }
  currentView = view;
  currentId = id;
  currentMode = mode;
  if (view === "report" && !draft) draft = pendingDraft || makeDraft(id, mode);
  pendingDraft = null;
  render();
  if (scroll) {
    window.scrollTo(0, 0);
    $("#main").focus({ preventScroll: true });
  }
}

function render() {
  document.body.dataset.page = currentView;
  const toMap = currentView !== "map";
  const toggle = $("#toggle-view");
  if (toggle.dataset.to !== (toMap ? "map" : "forum")) {
    if (toggle.dataset.to) toggle.classList.toggle("turned");
    toggle.dataset.to = toMap ? "map" : "forum";
    $(".toggle-text", toggle).textContent = toMap ? "地圖" : "論壇";
    toggle.setAttribute("aria-label", toMap ? "切換至地圖" : "切換至今日論壇");
  }
  $("#drawer-account").textContent = say("資料存在這台裝置", P03.people[state.person] + "・本機示範帳號");
  $("#main").innerHTML = PAGES.find(page => page.id === currentView).render();
  const tabsBar = $("#feed-tabs");
  tabsBar.hidden = currentView !== "forum";
  if (currentView === "forum") {
    const before = $(".tab-ind", tabsBar)?.style.getPropertyValue("--i");
    tabsBar.innerHTML = feedTabs();
    const bar = $(".tab-ind", tabsBar);
    if (before !== undefined && before !== bar.style.getPropertyValue("--i")) {
      const after = bar.style.getPropertyValue("--i");
      bar.style.transition = "none";
      bar.style.setProperty("--i", before);
      bar.getBoundingClientRect();
      bar.style.transition = "";
      bar.style.setProperty("--i", after);
    }
  }
  Geo.controls();
  if (currentView === "map") { paintMap(); spreadMarkers(); }
}

function recommendations() {
  // 附近分頁：沒開定位時只放一顆示範用按鈕（一般模式改用右下定位鈕）。
  if (!state.locationEnabled) return say("", `<div class="location-panel">${btn("示範定位", "enable-location", "", "small primary")}</div>`);
  const visible = P03.nearby(state.events);
  return `<div class="near-head"><span>${Geo.position ? "依你的位置" : "模擬定位"} · 20 公尺內 ${visible.length} 則</span>${btn("關閉定位", "disable-location", "", "quiet small")}</div>
    <div class="recommendations" hidden>${visible.map(event => `<div class="recommendation" data-recommendation="${event.id}">
      <div><a href="#event/${event.id}">${escapeHtml(event.title)}</a><div class="meta">${P03.distance(event).toFixed(1)} 公尺 · ${statusOf(event).label}</div></div>
      <a class="button small" href="#report/${event.id}">補充照片</a></div>`).join("")}</div>`;
}

const ICONS = {
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>',
  people: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3.4 2.7-5.2 5.5-5.2s4.9 1.8 5.5 5.2"/><circle cx="16.5" cy="9" r="2.4"/><path d="M15.5 13.9c2.6.1 4.3 1.8 4.9 5.1"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5H4.5z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  map: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 13v6h14v-6"/></svg>',
  stack: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="3.5" width="13" height="13" rx="2"/><path d="M4 7.5v11a2 2 0 0 0 2 2h11"/></svg>'
};

function commenters(event) {
  return new Set(event.comments.map(entry => entry.person)).size;
}

function shortPlace(event) {
  return escapeHtml(event.place.split("・")[0]);
}

function tagChips(event) {
  return `<div class="tag-row">${event.demo && !SITE.demo ? '<span class="tag demo">示範</span>' : ""}${event.wanted ? '<span class="tag demo">徵求照片</span>' : ""}${P03.tagsOf(event).slice(0, 4).map(tag => `<span class="tag">#${escapeHtml(tag)}</span>`).join("")}</div>`;
}

// 論壇留言框：最熱門與最新兩則輪流顯示（同一則就只顯示一則）。
function quoteBox(event) {
  const list = event.comments.filter(entry => !entry.replyTo);
  if (!list.length) return event.wanted ? `<div class="quote wanted"><span class="quote-k">徵求照片</span>${escapeHtml(event.hint || "需要有人到現場補一張照片")}</div>` : "";
  const top = [...list].sort((a, b) => b.reactions.length - a.reactions.length || b.id - a.id)[0];
  const newest = list.at(-1);
  const items = top === newest ? [["留言", top]] : [["最熱門留言", top], ["最新留言", newest]];
  return `<div class="quote" data-rotate="${items.length}">${items.map(([label, entry], index) => `<div class="quote-item"${index ? " hidden" : ""}>
    <span class="quote-k"><span>${label}</span>${items.length > 1 ? `<span class="dots">${items.map((_, dot) => `<i${dot === index ? ' class="on"' : ""}></i>`).join("")}</span>` : ""}</span>
    <b>${initial(entry.person)}</b> ${escapeHtml(entry.body)}</div>`).join("")}</div>`;
}

function eventCard(event) {
  const shots = P03.photos(event);
  const latest = shots[0];
  const people = commenters(event);
  return `<article class="event-card" data-event="${event.id}">
    <span class="avatar" aria-hidden="true">${initial(event.author)}</span>
    <div class="post-body">
      <div class="post-head"><strong>${who(event.author)}</strong><span class="meta">${say(shortTime(latest?.time || event.created), timeLabel(latest?.time || event.created))} · ${shortPlace(event)}</span></div>
      <h2><a href="#event/${event.id}">${escapeHtml(event.title)}</a></h2>
      ${tagChips(event)}
      ${latest ? `<a class="photo-link" href="#event/${event.id}" aria-label="查看 ${escapeHtml(event.title)} 的 ${shots.length} 張照片">${photoHtml(latest, "feed-photo")}
        ${shots.length > 1 ? `<span class="photo-count">1 / ${shots.length}</span>` : ""}</a>` : ""}
      ${quoteBox(event)}
      <div class="post-actions">
        <a class="round" href="#report/${event.id}" aria-label="有效照片 ${shots.length} 張，補充照片">${ICONS.camera}<b>${shots.length}</b></a>
        <a class="round" href="#event/${event.id}" aria-label="共同經歷 ${event.experiences.length} 人，查看事件">${ICONS.people}<b>${event.experiences.length}</b></a>
        <a class="round" href="#event/${event.id}" aria-label="留言 ${people} 人，查看留言">${ICONS.chat}<b>${people}</b></a>
      </div>
    </div>
  </article>`;
}

const FEED_TABS = [["latest", "最新"], ["popular", "今日熱門"], ["nearby", "附近"]];
// 分頁列放在頂欄裡，翻頁時不跟著內容移動；底下的指示塊會跟著手指滑。
function feedTabs(sort = state.sort) {
  const near = state.locationEnabled && P03.nearby(state.events).length;
  const index = Math.max(0, FEED_TABS.findIndex(([key]) => key === sort));
  return `<span class="tab-ind" style="--i:${index}"></span>` + FEED_TABS.map(([key, title]) =>
    btn(title + (key === "nearby" && near ? '<i class="red-dot" aria-label="附近有回報"></i>' : ""), "sort", `data-value="${key}" aria-pressed="${sort === key}"`)).join("");
}

function renderForum(sort = state.sort) {
  const all = state.events.filter(event => !SITE.demo || event.created.slice(0, 10) === state.time.slice(0, 10)
    || event.observations.some(row => row.time.slice(0, 10) === state.time.slice(0, 10)));
  const latest = event => event.observations.reduce((time, row) => row.time > time ? row.time : time, event.created);
  let feed = [...all];
  if (sort === "nearby") feed = state.locationEnabled ? P03.nearby(feed) : [];
  else feed.sort((a, b) => latest(b).localeCompare(latest(a)) || a.id.localeCompare(b.id));
  // 今日熱門的正式算法還沒定，先用共同經歷＋留言＋觀察數排序，畫面上標示「模擬」。
  if (sort === "popular") feed.sort((a, b) =>
    (b.experiences.length + b.comments.length + b.observations.length) -
    (a.experiences.length + a.comments.length + a.observations.length));
  const shown = new Set(all);
  const earlier = sort === "nearby" ? [] : state.events.filter(event => !shown.has(event)).sort((a, b) => latest(b).localeCompare(latest(a))).slice(0, 6);
  return `<section class="feed-column" aria-labelledby="forum-title">
    <h1 id="forum-title" class="visually-hidden">今日論壇</h1>
    ${sort === "popular" ? '<p class="meta feed-note">熱門排序為示範模擬，正式算法尚未定案</p>' : ""}
    ${sort === "nearby" ? recommendations() : ""}
    <div class="feed">${feed.map(eventCard).join("") ||
      `<p class="empty">${sort === "nearby" && !state.locationEnabled ? say("按右下的定位鈕開啟定位，就能看附近的回報。", "開啟模擬定位後可查看附近事件。") : say("目前沒有回報。", "今天還沒有符合條件的事件。")}</p>`}</div>
    ${earlier.length ? `<h2 class="earlier">更早的回報</h2><div class="feed">${earlier.map(eventCard).join("")}</div>` : ""}
    <p class="meta feed-foot">${say("標示「示範」的是虛構例子 · ", "")}照片與道路為授權素材，<a href="#about">查看來源</a></p>
  </section>`;
}

function durationLabel(seconds) {
  return Math.floor(seconds / 60) + " 分 " + seconds % 60 + " 秒";
}

function observationList(event) {
  const valid = P03.photos(event);
  const seconds = valid.length > 1 ? (P03.stamp(valid[0].time) - P03.stamp(valid.at(-1).time)) / 1000 : 0;
  return `<section class="event-block"><h2>觀察紀錄</h2>
    <div class="meta">影像觀察跨度　${valid.length > 1 ? durationLabel(seconds) : "資料不足"}　／　證實持續時間　資料不足</div>
    <ol class="observations">${[...event.observations].sort((a, b) => b.time.localeCompare(a.time)).map(row => `
      <li>${showTime(row.time)} <strong>${row.kind === "repeat" ? "再次觀察" : row.kind === "text" ? "文字回報" : "有效照片"}</strong>
      <span>${who(row.person)}</span></li>`).join("")}</ol>
  </section>`;
}

const ICON_REPLY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5H4.5z"/></svg>';

function thumbFor(row) {
  if (!row?.photo) return "";
  const src = row.image || window.PHOTOS.of(row.photo).src;
  return `<img class="c-thumb" src="${escapeHtml(src)}" alt="${row.image ? "使用者照片" : "實景示意照片"}" loading="lazy">`;
}

// 留言區：先放每位回報者的回報（附照片縮圖），再放一般留言。
function renderComments(event, row) {
  const isChat = eventTab === "chat";
  const allSuggestions = Object.entries(event.suggestions).flatMap(([photo, list]) => list.map(entry => ({ ...entry, photo })));
  const reports = [...event.observations].sort((a, b) => a.time.localeCompare(b.time))
    .filter((entry, index, list) => entry.kind !== "extra" || !list.slice(0, index).some(other => other.person === entry.person && other.time === entry.time));
  const replies = id => event.comments.filter(entry => entry.replyTo === id).length;
  const reportRows = reports.map((entry, index) => {
    const extra = event.observations.filter(other => other.kind === "extra" && other.person === entry.person && other.time === entry.time && other !== entry);
    return `<div class="c-row">
    <span class="avatar" aria-hidden="true">${initial(entry.person)}</span>
    <div class="c-main"><div class="c-head"><strong>${who(entry.person)}</strong><span class="meta">${timeLabel(entry.time)}</span>${index === 0 ? '<span class="c-tag first">首位回報</span>' : '<span class="c-tag">事件貢獻者</span>'}</div>
      <p>${escapeHtml(index === 0 ? event.description : entry.note || (entry.photo ? "補上一張照片。" : "文字回報"))}</p></div>
    <div class="c-side">${thumbFor(entry)}${extra.length ? `<span class="c-more">+${extra.length}</span>` : ""}</div></div>`;
  }).join("");
  const commentRows = event.comments.map(entry => `<div class="c-row ${entry.replyTo ? "reply" : ""}">
    <span class="avatar" aria-hidden="true">${initial(entry.person)}</span>
    <div class="c-main"><div class="c-head"><strong>${who(entry.person)}</strong>${entry.replyTo ? `<span class="meta">回覆第 ${entry.replyTo} 則</span>` : ""}</div>
      <p>${escapeHtml(entry.body)}</p>
      <div class="c-acts">
        ${btn(ICON_REPLY + "<b>" + replies(entry.id) + "</b>", "reply", `data-value="${entry.id}" aria-label="回覆第 ${entry.id} 則留言"`, "icon-act")}
        ${btn("👍 <b>" + entry.reactions.length + "</b>", "react", `data-value="${entry.id}" aria-label="對第 ${entry.id} 則留言按讚" aria-pressed="${entry.reactions.includes(state.person)}"`, "icon-act")}
      </div></div></div>`).join("");
  const suggestionRows = allSuggestions.map(entry => `<div class="c-row"><span class="avatar" aria-hidden="true">${initial(entry.person)}</span>
    <div class="c-main"><div class="c-head"><strong>${who(entry.person)}</strong></div><p>${escapeHtml(entry.body)}</p></div></div>`).join("");
  return `<section class="discussion" id="discussion">
    <div class="tabs pull-tabs" role="group" aria-label="討論分類" data-pull>
      <span class="grip" aria-hidden="true"></span>
      ${btn("留言<small>" + (reports.length + event.comments.length) + "</small>", "event-tab", `data-value="chat" aria-pressed="${isChat}"`)}
      ${btn("建議<small>" + allSuggestions.length + "</small>", "event-tab", `data-value="suggestions" aria-pressed="${!isChat}"`)}
    </div>
    <div class="messages">${isChat ? reportRows + commentRows : suggestionRows || '<p class="muted pad">目前沒有建議。</p>'}</div>
    <details class="record"><summary>事件紀錄・可信度說明</summary>${observationList(event)}
      <p class="muted">可信度 ${statusOf(event).level}${say("", "（模擬）")}：L0 待影像佐證、L1 單人影像、L2 多人觀察、L3 人工審核、L4 現地查證（L3、L4 尚未開放）。</p></details>
    <form id="comment-form" class="comment-form">
      ${isChat && replyId ? `<div class="meta">回覆第 ${replyId} 則留言 ${btn("取消", "cancel-reply", "", "quiet small")}</div>` : ""}
      <label for="comment" class="visually-hidden">${isChat ? "發表留言" : "提出建議"}</label>
      <div class="comment-bar"><a class="cam-in" href="#report/${event.id}" aria-label="拍照或加入相片">${ICONS.camera}</a>
        <input id="comment" name="comment" required maxlength="180" placeholder="${isChat ? "分享你的通行經歷…" : "提出改善建議…"}">
        <button id="comment-submit" class="button primary small" type="submit">送出</button></div>
    </form>
  </section>`;
}

let eventFocus = false;

function renderEvent() {
  const event = eventById();
  const valid = P03.photos(event);
  photoIndex = Math.max(0, Math.min(photoIndex, valid.length - 1));
  const row = valid[photoIndex];
  const experienced = event.experiences.includes(state.person);
  const stackSrc = valid.slice(0, 3).map(item => item.image || window.PHOTOS.of(item.photo).src);
  const where = `<a class="place-link" href="#map/${event.id}">${ICONS.pin}<span>${escapeHtml(event.place)}</span></a>`;
  return `<article class="event-detail ${eventFocus ? "focus" : ""}">
    <nav class="event-bar" aria-label="事件路徑"><a href="#forum" class="back" aria-label="回到今日論壇">‹</a><b>事件 ${event.id}</b>${btn(ICONS.share, "share", 'aria-label="分享事件連結"', "icon-act")}</nav>
    <div id="share-result" class="share-result" hidden></div>
    <div class="mini-head"><div><h1 class="mini-title">${escapeHtml(event.title)}</h1>${where}</div>
      ${stackSrc.length ? `<span class="mini-stack" aria-hidden="true">${stackSrc.slice().reverse().map(src => `<img src="${escapeHtml(src)}" alt="">`).join("")}</span>` : ""}</div>
    <div class="event-top">
    <div class="head-block"><h1>${escapeHtml(event.title)}</h1>${where} ${demoTag(event)}</div>
    ${row ? `<section class="gallery" aria-label="事件照片串" data-gallery>
      <div class="stack">${valid.slice(photoIndex + 1, photoIndex + 3).reverse().map((item, index, list) => `<div class="behind b${list.length - index}">${photoHtml(item)}</div>`).join("")}
        <div class="front">${photoHtml(row, "event-photo")}<span class="photo-time">${shortTime(row.time)} 拍攝</span><span class="photo-count">${photoIndex + 1}／${valid.length}</span></div></div>
      <div class="gallery-controls visually-hidden">${btn("‹", "photo-step", `data-value="-1" aria-label="較新照片" ${photoIndex === 0 ? "disabled" : ""}`, "quiet small")}
        <span class="dots">${valid.map((_, index) => `<i${index === photoIndex ? ' class="on"' : ""}></i>`).join("")}</span>
        ${btn("›", "photo-step", `data-value="1" aria-label="較早照片" ${photoIndex === valid.length - 1 ? "disabled" : ""}`, "quiet small")}</div>
    </section>` : '<div class="no-photo">待影像佐證・還沒有照片</div>'}
    <div class="pill-row">
      <a class="pill" href="#report/${event.id}">${ICONS.camera}<b>${valid.length}</b>補照片</a>
      ${btn(ICONS.people + "<b>" + event.experiences.length + "</b>" + (experienced ? "已記錄" : "我也遇過"), "experience", `aria-pressed="${experienced}"`, "pill")}
      <a class="pill" href="#map/${event.id}">${ICONS.map}地圖</a>
    </div>
    </div>
    ${renderComments(event, row)}
  </article>`;
}

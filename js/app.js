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

async function save() {
  try {
    document.body.inert=true;
    const next=JSON.stringify({...state,locationEnabled:state.locationEnabled&&!Geo.position});
    await Repository.write(next);
    storageError = false;
    return true;
  } catch(error) {
    storageError = true;
    state=committed?JSON.parse(committed):P03.seed();
    alert(error.message==='changed'?'另一分頁已更新資料，請重載後再操作。':'未能保存，本次操作已撤回。請檢查瀏覽器儲存權限及剩餘空間後重試。');
    return false;
  } finally {document.body.inert=false}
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
      draft = makeDraft(id, mode);
      previousReceipt = null;
    }
  }
  currentView = view;
  currentId = id;
  currentMode = mode;
  if (view === "report" && !draft) draft = makeDraft(id, mode);
  render();
  if (scroll) {
    window.scrollTo(0, 0);
    $("#main").focus({ preventScroll: true });
  }
}

function render() {
  document.body.dataset.page = currentView;
  $$(".top-nav a").forEach(link => {
    if (link.dataset.top === currentView || (currentView === "event" && link.dataset.top === "forum")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  $("#drawer-account").textContent = say("資料存在這台裝置", P03.people[state.person] + "・本機示範帳號");
  $("#main").innerHTML = PAGES.find(page => page.id === currentView).render();
  Geo.controls();
  if (currentView === "map") paintMap();
}

function recommendations() {
  if (!state.locationEnabled) return `<section class="location-panel">
    <div><h2>附近的回報</h2><p class="muted">${say("按下方的「裝置定位」，查看 20 公尺內的回報。", "開啟模擬定位後，查看 20 公尺內可補圖的事件。")}</p></div>
    ${say("", btn("示範定位", "enable-location", "", "primary"))}
  </section>`;
  const visible = P03.nearby(state.events);
  return `<section class="location-panel active">
    <div class="section-head"><div><h2>20 公尺內的事件</h2><p class="muted">${Geo.position ? "依你的位置" : "固定模擬定位"}</p></div>${btn("關閉定位", "disable-location", "", "quiet")}</div>
    <div class="recommendations">${visible.map(event => `<div class="recommendation" data-recommendation="${event.id}">
      <div><a href="#event/${event.id}">${escapeHtml(event.title)}</a><div class="meta">${P03.distance(event).toFixed(1)} 公尺 · ${statusOf(event).label}</div></div>
      <a class="button small" href="#report/${event.id}">補充照片</a></div>`).join("") || '<p class="muted">20 公尺內目前沒有回報。</p>'}</div>
  </section>`;
}

function eventCard(event) {
  const latest = P03.photos(event)[0];
  const status = statusOf(event);
  return `<article class="event-card" data-event="${event.id}">
    <div class="event-title-row"><span class="avatar" aria-hidden="true">${initial(event.author)}</span><div>
      <div class="meta">${who(event.author)} · ${say(shortTime(latest?.time || event.created), timeLabel(latest?.time || event.created))}${say("", " · " + status.level + "（模擬）")} ${demoTag(event)}</div>
      <h2><a href="#event/${event.id}">${escapeHtml(event.title)}</a></h2>
    </div></div>
    <div class="card-body"><p>${escapeHtml(event.description)}</p>
    <div class="meta card-meta">${statusLabel(event)} <span>${escapeHtml(event.category)} · ${escapeHtml(event.place)}</span></div>
    ${latest ? `<a class="photo-link" href="#event/${event.id}" aria-label="查看 ${escapeHtml(event.title)} 的照片串">${photoHtml(latest, "feed-photo")}</a>` : ""}
    <div class="event-actions">${countsOf(event)}<a class="button small" href="#report/${event.id}">補充照片</a></div>
    </div>
  </article>`;
}

function renderForum() {
  const all = state.events.filter(event => !SITE.demo || event.created.slice(0, 10) === state.time.slice(0, 10)
    || event.observations.some(row => row.time.slice(0, 10) === state.time.slice(0, 10)));
  const latest = event => event.observations.reduce((time, row) => row.time > time ? row.time : time, event.created);
  let feed = [...all];
  if (state.sort === "nearby") feed = state.locationEnabled ? P03.nearby(feed) : [];
  if (state.sort === "latest") feed.sort((a, b) => latest(b).localeCompare(latest(a)));
  if (state.sort === "popular") feed.sort((a, b) =>
    (b.experiences.length + b.comments.length + b.observations.length) -
    (a.experiences.length + a.comments.length + a.observations.length));
  const date = state.time.slice(0, 10).replaceAll("-", " / ");
  const shown = new Set(all);
  const earlier = state.sort === "nearby" ? [] : state.events.filter(event => !shown.has(event)).sort((a, b) => latest(b).localeCompare(latest(a))).slice(0, 6);
  return `<section class="hero" aria-label="網站用途"><div>
      <p class="hero-title">${SITE.heroTitle}</p>
      <p>${SITE.heroText}</p>
      <div class="form-actions"><a class="button primary" href="#report/new">拍照回報</a><a class="button" href="#map">看地圖</a></div>
    </div></section>
    <div class="forum-layout"><section class="feed-column" aria-label="當日論壇">
    ${pageHeading(say("最新回報", "今日論壇"), say("標示「示範」的是虛構例子", date + " · 示範日期"), '<a class="button" href="#report/new/text">文字回報</a>')}
    ${recommendations()}
    <div class="tabs" aria-label="論壇排序">${[["popular", say("熱門", "今日熱門")], ["latest", "最新"], ["nearby", "附近"]].map(([key, title]) =>
      btn(title, "sort", `data-value="${key}" aria-pressed="${state.sort === key}"`)).join("")}</div>
    <div class="feed">${feed.map(eventCard).join("") ||
      `<p class="empty">${state.sort === "nearby" && !state.locationEnabled ? say("先按「裝置定位」，就能看附近的回報。", "開啟模擬定位後可查看附近事件。") : say("目前沒有回報。", "今天還沒有符合條件的事件。")}</p>`}</div>
    ${earlier.length ? `<h2 class="earlier">近期回報</h2><div class="feed">${earlier.map(eventCard).join("")}</div>` : ""}
  </section><aside class="forum-side">
    <section class="panel"><h2>探索回報</h2>
      <a class="side-link" href="#map"><strong>${REGION.name}行人熱點</strong><span>地圖、點位與待佐證事件</span></a>
      ${hasPage("data") ? `<a class="side-link" href="#data"><strong>區域數據</strong><span>比較${REGION.compare.join("和")}</span></a>` : ""}
    </section>
    ${say(`<section class="panel"><h2>你的回報存在哪裡</h2><p class="muted">目前只存在你自己的裝置，其他人還看不到。</p><a href="#about">了解更多</a></section>`,
      `<section class="panel"><h2>示範情境</h2><p class="muted">${P03.people[state.person]} · ${timeLabel(state.time, true)}</p>
      <a href="#settings">切換帳號、時間或重設情境</a></section>`)}
    <p class="meta">照片與道路為授權素材。<a href="#about">查看來源</a></p>
  </aside></div>`;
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

function renderComments(event, row) {
  const isChat = eventTab === "chat";
  const entries = isChat ? event.comments : event.suggestions[row?.photo] || [];
  return `<section class="event-block discussion">
    <div class="tabs" aria-label="討論分類">
      ${btn("聊天", "event-tab", `data-value="chat" aria-pressed="${isChat}"`)}
      ${btn("逐照建議", "event-tab", `data-value="suggestions" aria-pressed="${!isChat}"`)}
    </div>
    ${!isChat && !row ? '<p class="muted">此事件補上照片後，可逐張提出建議。</p>' :
      `${!isChat ? '<p class="meta">對目前這張照片的獨立建議</p>' : ""}
      <div class="messages">${entries.map(entry => `<div class="message ${entry.replyTo ? "reply" : ""}">
        <span class="avatar" aria-hidden="true">${initial(entry.person)}</span>
        <div><strong>${who(entry.person)}</strong>
        ${entry.replyTo ? `<small class="meta"> · 回覆第 ${entry.replyTo} 則</small>` : ""}
        <p>${escapeHtml(entry.body)}</p>
        ${isChat ? `<div class="message-actions">
          ${btn("回覆", "reply", `data-value="${entry.id}"`, "quiet small")}
          ${btn("👍 " + entry.reactions.length, "react", `data-value="${entry.id}" aria-label="對第 ${entry.id} 則留言按讚" aria-pressed="${entry.reactions.includes(state.person)}"`, "quiet small")}
        </div>` : ""}</div></div>`).join("") || '<p class="muted">目前沒有留言。</p>'}</div>
      <form id="comment-form" class="comment-form">
        ${isChat && replyId ? `<div class="meta">回覆第 ${replyId} 則留言 ${btn("取消", "cancel-reply", "", "quiet small")}</div>` : ""}
        <label for="comment">${isChat ? "發表留言" : "補拍或畫面建議"}</label>
        <div><input id="comment" name="comment" required maxlength="180" placeholder="${isChat ? "分享通行經歷" : "說明這張照片可如何補充"}"><button id="comment-submit" class="button primary" type="submit">送出</button></div>
      </form>`}
  </section>`;
}

function renderEvent() {
  const event = eventById();
  const valid = P03.photos(event);
  photoIndex = Math.max(0, Math.min(photoIndex, valid.length - 1));
  const row = valid[photoIndex];
  const status = statusOf(event);
  const experienced = event.experiences.includes(state.person);
  return `<article class="event-detail">
    <nav class="breadcrumbs" aria-label="事件路徑"><a href="#forum">論壇</a><span>／</span><span>事件 ${event.id}</span></nav>
    ${pageHeading(escapeHtml(event.title), "", statusLabel(event))}
    <div class="meta detail-meta">${showTime(event.created)} · ${escapeHtml(event.category)} ·
      <a href="#map/${event.id}">${escapeHtml(event.place)}・看地圖</a>${event.approx ? "（約略位置）" : ""} ${demoTag(event)}</div>
    <p class="event-description">${escapeHtml(event.description)}</p>
    <div class="event-actions">${countsOf(event)}<a class="button primary" href="#report/${event.id}">補充照片</a></div>
    <div class="experience-bar">
      ${btn(experienced ? "已記錄共同經歷" : "我有共同經歷", "experience", `aria-pressed="${experienced}"`)}
      ${btn("分享事件連結", "share", "", "quiet")}
    </div>
    <div id="share-result" class="share-result" hidden></div>
    ${row ? `<section class="event-block gallery" aria-label="事件照片串" data-gallery>
      <div class="section-head"><h2>照片串</h2><span class="meta">${photoIndex + 1}／${valid.length} · ${photoIndex === 0 ? "最新有效照片" : "較早的照片"}</span></div>
      ${photoHtml(row, "event-photo")}
      <div class="gallery-controls">${btn("較新照片", "photo-step", `data-value="-1" ${photoIndex === 0 ? "disabled" : ""}`, "quiet")}
        <span class="meta">${showTime(row.time)}</span>
        ${btn("較早照片", "photo-step", `data-value="1" ${photoIndex === valid.length - 1 ? "disabled" : ""}`, "quiet")}</div>
    </section>` : '<div class="empty outline">目前只有文字回報。你可以加入聊天或提供照片。</div>'}
    <details class="confidence"><summary>可信度 ${status.level}${say("", "（模擬）")}</summary>
      <p class="muted">L0 待影像佐證、L1 單人影像、L2 多人觀察、L3 人工審核、L4 現地查證。L3 和 L4 尚未開放。</p></details>
    ${observationList(event)}
    ${renderComments(event, row)}
  </article>`;
}

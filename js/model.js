"use strict";

const P03 = (() => {
  const version = SITE.version;
  // 展示模式用固定日期；平常用真實日期，並確保示範事件都落在過去。
  const date = SITE.demo ? "2026-12-18" : new Date(Date.now() - 3600000).toISOString().slice(0, 10);
  const start = date + "T08:00:00";
  // A 是目前使用這台裝置的人，B、C 是示範資料裡的人。
  const people = SITE.demo ? { A: "觀察者 A", B: "觀察者 B" } : { A: "我" };
  const categories = [
    "人行道未設置", "人行道中斷", "人行道淨寬不足", "車輛停放占用",
    "攤販及商家占用", "雜物阻礙", "無障礙設施問題", "其他"
  ];
  const districts = window.TOWNS.map(area => area.name);
  // 預設標籤：前面是問題，後面是地點類型。使用者可另外新增；推薦依這台裝置的使用次數排序。
  const tagCategory = {
    "沒有人行道": "人行道未設置", "人行道中斷": "人行道中斷", "人行道太窄": "人行道淨寬不足",
    "機車占用": "車輛停放占用", "汽車占用": "車輛停放占用", "攤販占用": "攤販及商家占用", "商家占用": "攤販及商家占用",
    "雜物": "雜物阻礙", "無障礙": "無障礙設施問題"
  };
  const baseTags = ["機車占用", "人行道中斷", "人行道太窄", "攤販占用", "雜物", "沒有人行道", "無障礙", "騎樓", "路口", "轉角"];
  const categoryTag = Object.fromEntries(Object.entries(tagCategory).map(([tag, category]) => [category, tag]).reverse());
  function tagsOf(event) {
    if (event.tags?.length) return event.tags;
    const tags = [categoryTag[event.category] || "其他"];
    if (/騎樓/.test(event.place + event.title)) tags.push("騎樓");
    if (/路口/.test(event.place)) tags.push("路口");
    if (/轉角/.test(event.place)) tags.push("轉角");
    return tags;
  }
  function categoryOf(tags) {
    return tags.map(tag => tagCategory[tag]).find(Boolean) || "其他";
  }
  function suggestedTags(state) {
    const count = new Map(baseTags.map((tag, index) => [tag, -index / 100]));
    for (const event of state.events) for (const tag of tagsOf(event)) count.set(tag, (count.get(tag) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);
  }
  const location = REGION.centerName;
  const series = [
    { id: "street", name: "街道夥伴", box: "街道寶箱", items: [
      ["🚦", "紅綠燈隊長"], ["🛑", "路口守衛"], ["🦺", "反光背心"], ["🚧", "三角錐"], ["👟", "走路鞋"]
    ] },
    { id: "travel", name: "出行日常", box: "出行寶箱", items: [
      ["🚉", "迷你車站"], ["🦽", "輪行夥伴"], ["🎒", "通勤背包"], ["☂️", "小雨傘"], ["🧢", "散步帽"]
    ] }
  ];
  const odds = [5, 10, 15, 30, 40];
  const rarity = ["傳奇", "史詩", "稀有", "優良", "普通"];

  function stamp(value) {
    return Date.parse(value + "+08:00");
  }

  function shift(value, seconds) {
    return new Date(stamp(value) + (seconds + 8 * 3600) * 1000).toISOString().slice(0, 19);
  }

  function eventRecord(values) {
    return { comments: [], suggestions: {}, experiences: [], observations: [], ...values };
  }

  function seedEvent(row) {
    const who = id => !SITE.demo && id === "A" ? "C" : id;
    const at = time => date + "T" + time;
    const spot = row.lat === undefined ? null : window.projectTown(row.lat, row.lon);
    return eventRecord({
      id: row.id, title: row.title, description: row.description, place: row.place, district: row.district, category: row.category,
      x: row.x ?? 12000, y: row.y ?? 2700, coords: spot ? { lat: row.lat, lon: row.lon } : undefined,
      mapX: row.map?.[0] ?? spot.x, mapY: row.map?.[1] ?? spot.y, severity: row.severity ?? null,
      created: at(row.time), author: who(row.author), demo: true,
      observations: row.observations.map(item => ({ person: who(item.person), time: at(item.time),
        ...(item.photo ? { photo: item.photo, kind: "first" } : { kind: "text" }) })),
      comments: (row.comments || []).map((item, index) => ({ id: index + 1, person: who(item.person), body: item.body, reactions: [] })),
      suggestions: Object.fromEntries(Object.entries(row.suggestions || {}).map(([photo, list]) =>
        [photo, list.map(item => ({ person: who(item.person), body: item.body }))])),
      experiences: Array.from({ length: row.experiences || 0 }, (_, index) => "seed" + (index + 1))
    });
  }

  function seed() {
    const events = SITE.seedEvents || SITE.demo ? REGION.events.map(seedEvent) : [];
    const wallet = () => ({ boxes: [], items: {}, points: 0, days: {}, draws: 0 });
    return {
      events, nextId: Math.max(100, ...events.map(event => Number(event.id.slice(1)))) + 1, person: "A", time: date + "T08:10:00",
      locationEnabled: false, home: "forum", camera: null, sort: "latest", scenario: "normal", pendingReviews: [],
      wallets: SITE.demo ? {
        A: { boxes: ["street", "travel"], items: { "street-4": 2 }, points: 120, days: {}, draws: 0 },
        B: { boxes: ["travel"], items: {}, points: 50, days: {}, draws: 0 }
      } : { A: wallet(), B: wallet() }
    };
  }

  function photos(event) {
    return event.observations.filter(row => row.photo)
      .sort((first, second) => second.time.localeCompare(first.time) || event.observations.indexOf(second)-event.observations.indexOf(first));
  }

  function metrics(event) {
    const valid = photos(event);
    return { reports: event.observations.length, photos: valid.length,
      reporters: new Set(valid.map(row => row.person)).size, experiences: event.experiences.length };
  }

  function distance(event) {
    return Geo.distance(Geo.position || Geo.origin, Geo.point(event));
  }

  function nearby(events) {
    // 只有大概位置（鄉鎮中心）的回報不能拿來算 20 公尺。
    return events.filter(event => !event.approx && distance(event) <= 20 + 1e-8)
      .sort((first, second) => distance(first) - distance(second));
  }

  function lastAccepted(event, person) {
    const acceptedAt = row => row.acceptedAt || row.time;
    return photos(event).filter(row => row.person === person)
      .sort((first, second) => acceptedAt(second).localeCompare(acceptedAt(first)))[0];
  }

  function award(state, person, time) {
    const wallet = state.wallets[person];
    const day = time.slice(0, 10);
    const progress = (wallet.days[day] ??= { count: 0, points: 0 });
    progress.count++;
    if (progress.count <= 5) {
      const type = series[(progress.count - 1) % series.length];
      wallet.boxes.push(type.id);
      return "獲得 1 個" + type.box + "（今日第 " + progress.count + " 次合格回報）";
    }
    const amount = Math.min(50, 1000 - progress.points);
    progress.points += amount;
    wallet.points += amount;
    return amount ? "獲得 " + amount + " 點（今日回報點數 " + progress.points.toLocaleString("zh-TW") + "／1,000）" :
      "今日回報點數已達 1,000 點上限，本筆照常受理";
  }

  function queueReview(state, input, code, title, detail) {
    (state.pendingReviews ??= []).push({
      eventId: input.eventId, person: input.person, time: input.time,
      place: input.place.trim(), category: input.category, description: input.description.trim(), code
    });
    return { accepted: false, pending: true, code, title, detail };
  }

  function review(state, input) {
    const { person, time, photo, timeConfirmed, place, description, category, district } = input;
    const acceptedAt = input.receivedAt || time;
    const event = state.events.find(entry => entry.id === input.eventId);
    if (!timeConfirmed || !Number.isFinite(stamp(time)) || !place.trim() || !description.trim()) {
      return { accepted: false, code: "missing", title: "請填寫發現時間、問題地點及具體描述" };
    }
    if (input.eventId && !event) {
      return { accepted: false, code: "missing-event", title: "找不到指定事件" };
    }
    if (event && !photo) {
      return { accepted: false, code: "no-photo", title: "補充佐證需要選擇照片" };
    }
    if (input.flag && photo) {
      return queueReview(state, input, "review", "模擬審核暫緩", "已標記疑似異常，可從個人紀錄查看。");
    }
    if (photo && state.events.some(entry => entry.observations.some(row => row.photo === photo))) {
      return { accepted: false, code: "duplicate", title: "相同照片已受理", detail: "這張照片已經用過，請換一張。" };
    }
    if (SITE.demo && event && photo && !photos(event).length && event.author === person) {
      return { accepted: false, code: "author-pending", title: "原作者的首張佐證待裁決",
        detail: "此入口仍可開啟。固定示範請換 B 觀察者補圖。" };
    }
    if (SITE.demo && photo && (input.match === "uncertain" ||
      (event && (district !== event.district || place.trim() !== event.place || category !== event.category)))) {
      return queueReview(state, input, "uncertain", "已標示待比對",
        "位置或類型待確認，可從個人紀錄查看。本次暫不併入事件或發獎。");
    }
    let kind = photo ? "first" : "text";
    if (event && photo) {
      const previous = lastAccepted(event, person);
      if (previous) {
        const previousTime = previous.acceptedAt || previous.time;
        const elapsed = (stamp(acceptedAt) - stamp(previousTime)) / 1000;
        if (elapsed < 0) return { accepted: false, code: "before", title: "受理時間早於上次回報，請檢查裝置時間" };
        if (acceptedAt.slice(0, 10) === previousTime.slice(0, 10)) {
          if (elapsed < 600) return { accepted: false, code: "too-soon", title: "未滿 10 分鐘，拒收本次回報" };
          if (elapsed < 1800) return { accepted: false, code: "later", title: "滿 10 分鐘至未滿 30 分鐘，暫不受理", detail: "請滿 30 分鐘再試。" };
          kind = "repeat";
        } else if (elapsed < 1800) {
          return { accepted: false, code: "midnight", title: SITE.demo ? "跨日且未滿 30 分鐘，待裁決" : "距離上次回報不到 30 分鐘，請稍後再試" };
        }
      }
    }
    const wasPending = event && !photos(event).length;
    const samePlace = state.events.find(entry => entry.place === place.trim() && entry.district === district);
    const area = window.TOWNS.find(entry => entry.name === district);
    const reference = samePlace || (district === districts[0]
      ? { x: 0, y: 20, mapX: 436, mapY: 222 }
      : { x: 12000 + districts.indexOf(district) * 100, y: 2700, mapX: area.x, mapY: area.y + 20 });
    const projected = input.coords && window.projectTown(input.coords.lat, input.coords.lon);
    const onMap = projected && projected.x > 0 && projected.x < 940 && projected.y > 0 && projected.y < 650 ? projected : null;
    const record = event || eventRecord({
      id: "E" + state.nextId++, title: description.trim().slice(0, 27),
      description: description.trim(), place: place.trim(), district, category, author: person,
      coords: input.coords || null, approx: input.approx || undefined, created: time, tags: input.tags?.length ? input.tags.slice(0, 5) : undefined, wanted: input.wanted || undefined, hint: input.hint || undefined, x: reference.x, y: reference.y, mapX: onMap?.x ?? reference.mapX, mapY: onMap?.y ?? reference.mapY,
      severity: null
    });
    record.observations.push({ person, time, acceptedAt, photo, image: input.image,
      sampleMasks: input.image ? undefined : input.masks, kind, note: description.trim() });
    for (const extra of input.extras || []) {
      if (state.events.some(entry => entry.observations.some(row => row.photo === extra.photo))) continue;
      record.observations.push({ person, time, acceptedAt, photo: extra.photo, image: extra.image, kind: "extra" });
    }
    if (!event) state.events.push(record);
    const reward = kind === "first" ? award(state, person, acceptedAt) :
      kind === "repeat" ? "再次觀察無獎勵，今日合格回報序次不變" : "文字回報無獎勵";
    return { accepted: true, record, code: kind, reward,
      title: kind === "text" ? "已刊登・待影像佐證" : kind === "repeat" ? "已受理・再次觀察" : wasPending ? "已補上影像佐證" : "影像回報已受理" };
  }

  function openBox(state, person, index) {
    const wallet = state.wallets[person];
    const type = series.find(entry => entry.id === wallet.boxes[index]);
    if (!type) return null;
    wallet.boxes.splice(index, 1);
    const rolls = [86, 6, 49, 3, 38];
    const roll = SITE.demo ? rolls[wallet.draws++ % rolls.length] : 1 + crypto.getRandomValues(new Uint32Array(1))[0] % 100;
    let total = 0;
    const item = odds.findIndex(chance => (total += chance) >= roll);
    const key = type.id + "-" + item;
    wallet.items[key] = (wallet.items[key] || 0) + 1;
    return { icon: type.items[item][0], name: type.items[item][1], rarity: rarity[item] };
  }

  return { version, date, start, people, categories, districts, location, series, odds, rarity,
    seed, stamp, shift, photos, metrics, distance, nearby, lastAccepted, review, openBox,
    baseTags, tagsOf, categoryOf, suggestedTags };
})();

"use strict";
// 實景照片皆取自 Wikimedia Commons。已裁切、縮小，並遮蔽車牌與可辨識人臉。
window.PHOTOS = (() => {
  const by = "https://creativecommons.org/licenses/by/3.0/deed.zh_TW";
  const sa3 = "https://creativecommons.org/licenses/by-sa/3.0/deed.zh_TW";
  const sa4 = "https://creativecommons.org/licenses/by-sa/4.0/deed.zh_TW";
  const page = id => "https://commons.wikimedia.org/wiki/Special:Redirect/page/" + id;
  const row = (file, place, author, year, license, link, id, masks) =>
    ({ file, src: "regions/miaoli/photos/" + file + ".jpg", place, author, year, license, link, page: page(id), masks });
  const list = [
    row("weigong-2008", "苗栗市為公路", "Tianmu peter", "2008", "CC BY 3.0", by, 46612068, [[49.8, 64.1, 5, 7], [81.3, 62.4, 4, 6.5]]),
    row("station-front-2012", "苗栗車站前街道", "susan curry", "2012", "CC BY 3.0", by, 55137820, [[61.7, 80.8, 5.1, 7.9], [47.8, 74.4, 4.4, 6.9]]),
    row("zhongzheng-2012", "苗栗車站前商店街", "susan curry", "2012", "CC BY 3.0", by, 55137867, [[12.6, 93.2, 5, 8], [45.4, 84, 4, 7]]),
    row("houlong", "後龍鎮街道", "Tianmu peter", "2008", "CC BY 3.0", by, 47988260, [[70, 51.9, 8, 9], [69.8, 59.3, 5, 7]]),
    row("nanzhuang-2015", "南庄鄉中正路", "Ckbubutp", "2015", "CC BY-SA 4.0", sa4, 38456433, [[31.1, 50.9, 5, 7], [54.4, 38.7, 3, 6]]),
    row("toufen-2015", "頭份市區", "Foxy Who", "2015", "CC BY-SA 3.0", sa3, 59513816, [[4.6, 79.8, 5, 7], [18.7, 73.3, 4, 7]]),
    row("tongxiao", "通霄鎮中正路口", "Foxy Who", "2013 上傳", "CC BY-SA 3.0", sa3, 56445982, [[38.8, 57.1, 4, 8], [51.9, 66.9, 4, 7]]),
    row("station-corner-a", "苗栗車站前路口", "susan curry", "2012", "CC BY 3.0", by, 55137847, [[61.5, 64.3, 6, 7], [90.5, 76.1, 5, 7]]),
    row("station-corner-b", "苗栗車站前路口", "susan curry", "2012", "CC BY 3.0", by, 55137856, [[60.5, 74.1, 4, 6], [23.1, 72.4, 3, 6]]),
    row("station-corner-c", "苗栗車站前路口", "susan curry", "2012", "CC BY 3.0", by, 55137861, [[26.3, 64.6, 4, 7], [82.1, 68.8, 4, 6]])
  ];
  return {
    list,
    // p01 至 p07 固定給示範事件，之後的新回報輪流使用車站前三張路口照片。
    of(key) {
      const number = Number(String(key).slice(1));
      return number >= 1 && number <= 7 ? list[number - 1] : list[7 + number % 3];
    }
  };
})();

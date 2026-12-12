// Runs in X's own page (MAIN world) before its code loads.
// X plays videos from blob: streams, so the page has no file to save. Every
// MP4 X offers for a video is listed in the data it loads (the first page's
// inline scripts, then its API answers), and each link carries the video's
// media id in its path, e.g.
//   https://video.twimg.com/ext_tw_video/<media id>/pu/vid/avc1/1280x720/abc.mp4
// This keeps the largest MP4 per media id and hands it to content.js, which
// matches it to the video on screen through the same id in its poster image.
(() => {
  if (window.__instaFrameXHook) return;
  window.__instaFrameXHook = true;

  const best = new Map(); // media id -> { id, url, area }
  // Progressive files only: an HLS init piece looks like .../vid/avc1/0/0/1280x720/x.mp4.
  const VIDEO = /https:\/\/video\.twimg\.com\/(?:ext_tw_video|amplify_video)\/(\d+)\/(?:\w+\/)?vid\/(?:[a-z0-9]+\/)?(\d+)x(\d+)\/[\w-]+\.mp4(?:\?[\w=&%.-]*)?/g;
  const GIF = /https:\/\/video\.twimg\.com\/tweet_video\/([\w-]+)\.mp4/g;

  const emit = (items) => {
    if (!items.length) return;
    try { window.postMessage({ __instaframe: true, items }, location.origin); } catch {}
  };
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || !e.data.__instaframeReplay) return;
    if (best.size) emit([...best.values()].map(({ id, url }) => ({ id, code: id, url })));
  });

  function ingest(text) {
    if (!text || typeof text !== "string" || text.indexOf("video.twimg.com") === -1) return;
    const s = text.replace(/\\\//g, "/");
    const changed = [];
    const keep = (id, url, area) => {
      const old = best.get(id);
      if (old && old.area >= area) return;
      const it = { id, url, area };
      best.set(id, it);
      changed.push(it);
    };
    let m;
    VIDEO.lastIndex = 0;
    while ((m = VIDEO.exec(s))) keep(m[1], m[0], Number(m[2]) * Number(m[3]));
    GIF.lastIndex = 0;
    while ((m = GIF.exec(s))) keep(m[1], m[0], 1);
    while (best.size > 3000) best.delete(best.keys().next().value);
    emit(changed.map(({ id, url }) => ({ id, code: id, url })));
  }
  // Whatever goes wrong in here must never reach X's own code.
  const safe = (t) => { try { ingest(t); } catch {} };

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const ct = res.headers.get("content-type") || "";
      if (res.ok && res.body && !res.bodyUsed && /json|javascript|text\/plain|text\/html/.test(ct) && !/event-stream/.test(ct))
        res.clone().text().then(safe, () => {});
    } catch {}
    return res;
  };

  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    if (!this.__instaFrameSeen) {
      this.__instaFrameSeen = true;
      this.addEventListener("load", function () {
        try {
          if (this.responseType === "" || this.responseType === "text") safe(this.responseText);
          else if (this.responseType === "json" && this.response) safe(JSON.stringify(this.response));
        } catch {}
      });
    }
    return origSend.apply(this, args);
  };

  // The first page's data arrives in inline scripts that delete themselves
  // once they have run, so read each one as it is added.
  const seen = new WeakSet();
  const readScript = (n) => {
    if (n.nodeName !== "SCRIPT" || seen.has(n) || n.src) return;
    seen.add(n);
    safe(n.textContent);
  };
  new MutationObserver((recs) => {
    for (const r of recs) for (const n of r.addedNodes) {
      if (n.nodeName === "SCRIPT") readScript(n);
      else if (n.querySelectorAll) for (const s of n.querySelectorAll("script")) readScript(s);
    }
  }).observe(document, { childList: true, subtree: true });
  for (const s of document.scripts) readScript(s);
})();

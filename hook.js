// Runs in Instagram's own page (MAIN world) before its code loads.
// Instagram plays videos from blob: URLs, so the real MP4 link is only found
// in the JSON the site downloads. This watches that JSON (fetch, XHR and the
// <script type="application/json"> blocks in the first page load), pulls out
// every "video_versions" entry and hands it to content.js.
(() => {
  if (window.__instaFrameHook) return;
  window.__instaFrameHook = true;

  // Everything found is kept here, because the first page's data is read
  // before content.js has loaded. content.js asks for this list when it starts.
  const found = new Map();
  const emit = (items) => {
    if (!items.length) return;
    for (const it of items) found.set(it.url.split("?")[0] + "|" + (it.code || ""), it);
    while (found.size > 3000) found.delete(found.keys().next().value);
    try { window.postMessage({ __instaframe: true, items }, location.origin); } catch {}
  };
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || !e.data.__instaframeReplay) return;
    if (found.size) window.postMessage({ __instaframe: true, items: [...found.values()] }, location.origin);
  });

  const bestUrl = (versions) => {
    let best = null;
    for (const v of versions) {
      if (!v || typeof v.url !== "string") continue;
      const area = (v.width || 0) * (v.height || 0);
      if (!best || area > best.area) best = { url: v.url, area };
    }
    return best && best.url;
  };

  function walk(o, out, depth, parentCode, slide) {
    if (!o || typeof o !== "object" || depth > 60) return;
    if (Array.isArray(o)) {
      for (const x of o) walk(x, out, depth + 1, parentCode, null);
      return;
    }
    const code = typeof o.code === "string" ? o.code : parentCode;
    if (Array.isArray(o.video_versions) && o.video_versions.length) {
      const url = bestUrl(o.video_versions);
      if (url) {
        out.push({
          code: code || null,
          id: String(o.pk || o.id || ""),
          url,
          duration: typeof o.video_duration === "number" ? o.video_duration : null,
          slide: slide || null,
        });
      }
    }
    // Carousel items carry their slide number (1-based, images included),
    // which matches Instagram's ?img_index= in the post URL.
    if (Array.isArray(o.carousel_media))
      o.carousel_media.forEach((item, i) => walk(item, out, depth + 1, code, i + 1));
    for (const k in o) {
      if (k === "carousel_media") continue;
      const v = o[k];
      if (v && typeof v === "object") walk(v, out, depth + 1, code, null);
    }
  }

  function ingestText(text) {
    if (!text || text.indexOf("video_versions") === -1) return;
    const s = text.replace(/^for \(;;\);/, "");
    const out = [];
    try {
      walk(JSON.parse(s), out, 0, null, null);
    } catch {
      for (const line of s.split("\n")) {
        if (line.indexOf("video_versions") === -1) continue;
        try { walk(JSON.parse(line), out, 0, null, null); } catch {}
      }
    }
    emit(out);
  }

  // Whatever goes wrong in here must never reach Instagram's own code.
  const safeIngest = (text) => {
    try { ingestText(text); } catch {}
  };
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const ct = res.headers.get("content-type") || "";
      // Only finished text answers. An event stream never ends, so a copy of
      // it would be held in memory for as long as the page is open.
      if (res.ok && res.body && !res.bodyUsed && /json|javascript|text\/plain|text\/html/.test(ct) && !/event-stream/.test(ct))
        res.clone().text().then(safeIngest, () => {});
    } catch {}
    return res;
  };

  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    if (!this.__instaFrameSeen) {
      this.__instaFrameSeen = true; // a reused request object gets one listener, not one per send
      this.addEventListener("load", function () {
        try {
          if (this.responseType === "" || this.responseType === "text") ingestText(this.responseText);
          else if (this.responseType === "json" && this.response) {
            const out = [];
            walk(this.response, out, 0, null, null);
            emit(out);
          }
        } catch {}
      });
    }
    return origSend.apply(this, args);
  };

  const scanScripts = () => {
    for (const s of document.querySelectorAll('script[type="application/json"]')) {
      if (s.__instaFrameSeen) continue;
      s.__instaFrameSeen = true;
      ingestText(s.textContent);
    }
  };
  document.addEventListener("DOMContentLoaded", scanScripts);
  window.addEventListener("load", scanScripts);
  setInterval(scanScripts, 4000);
})();

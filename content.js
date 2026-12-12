// InstaFrame panel: a floating playhead for Instagram and YouTube videos.
(() => {
  if (window.__instaFrame) return;
  window.__instaFrame = true;

  // chrome.runtime.id goes away when the extension is reloaded or removed
  // while this page stays open. Every extension call checks it first, so the
  // panel keeps working for everything that doesn't need the extension.
  const alive = () => {
    try { return typeof chrome !== "undefined" && !!(chrome.runtime && chrome.runtime.id); } catch { return false; }
  };
  const lastError = () => {
    try { return chrome.runtime.lastError ? chrome.runtime.lastError.message || "error" : null; } catch { return "error"; }
  };
  const GONE = "InstaFrame was reloaded. Reload this page.";
  const store = {
    get: (k) =>
      new Promise((r) => {
        if (!alive()) return r({});
        try { chrome.storage.local.get(k, (v) => r((!lastError() && v) || {})); } catch { r({}); }
      }),
    set: (o) => {
      try { if (alive()) chrome.storage.local.set(o, lastError); } catch {}
    },
  };
  const send = (msg) =>
    new Promise((r) => {
      if (!alive()) return r({ ok: false, error: GONE });
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          const err = lastError();
          r(res || { ok: false, error: err || "no reply" });
        });
      } catch {
        r({ ok: false, error: GONE });
      }
    });

  const host_ = location.hostname;
  const yt = host_.endsWith("youtube.com");
  const xs = host_ === "x.com" || host_.endsWith(".x.com") || host_.endsWith("twitter.com");
  const li = host_.endsWith("linkedin.com");
  const site = yt ? "youtube" : xs ? "x" : li ? "linkedin" : "instagram";
  const SITE_NAME = { youtube: "YouTube", x: "X", linkedin: "LinkedIn", instagram: "Instagram" }[site];
  // YouTube enforces Trusted Types, so markup goes through a named policy.
  let ttPolicy = null;
  try {
    if (window.trustedTypes && trustedTypes.createPolicy) ttPolicy = trustedTypes.createPolicy("instaframe", { createHTML: (x) => x });
  } catch {}
  const html = (x) => (ttPolicy ? ttPolicy.createHTML(x) : x);

  // ---------- video URLs caught by hook.js ----------
  // Keyed by media id, so the same video seen again (often with a fresh link
  // on another server) updates its entry instead of adding a second one.
  const media = new Map(); // media id, or url-without-query -> item
  const MAX_MEDIA = 3000;
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || !e.data.__instaframe || !Array.isArray(e.data.items)) return;
    for (const it of e.data.items) {
      if (!it || typeof it.url !== "string" || !it.url.startsWith("https://")) continue;
      const key = it.id ? "id:" + it.id : it.url.split("?")[0];
      const old = media.get(key) || {};
      const merged = { ...old };
      for (const k in it) if (it[k] !== null && it[k] !== undefined) merged[k] = it[k];
      media.set(key, merged);
    }
    while (media.size > MAX_MEDIA) media.delete(media.keys().next().value);
  });
  // Ask hook.js for everything it found before this script loaded.
  window.postMessage({ __instaframeReplay: true }, location.origin);

  // Post links can be /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE, optionally
  // after a username (/name/p/CODE) or followed by /liked_by, /c/123, /embed.
  const postCode = (href) => {
    if (!href) return null;
    let u;
    try { u = new URL(href, location.href); } catch { return null; }
    if (u.origin !== location.origin) return null;
    const m = u.pathname.match(/^\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)(?:\/(?:embed|liked_by|c\/\d+))?\/?$/);
    return m && m[1] !== "audio" ? m[1] : null;
  };
  const ytId = (href) => {
    if (!href) return null;
    let u;
    try { u = new URL(href, location.href); } catch { return null; }
    if (!/(^|\.)youtube\.com$|^youtu\.be$/.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/) || (u.hostname === "youtu.be" && u.pathname.match(/^\/([\w-]{11})/));
    if (m) return m[1];
    const q = u.pathname === "/watch" && u.searchParams.get("v");
    return q && /^[\w-]{11}$/.test(q) ? q : null;
  };
  function ytIdFor(v) {
    // Hover previews on the home page and search carry their own link.
    const prev = v.closest("ytd-video-preview, #video-preview, ytd-rich-item-renderer, ytd-video-renderer");
    if (prev) {
      for (const a of prev.querySelectorAll('a[href*="watch?v="], a[href*="/shorts/"]')) {
        const id = ytId(a.getAttribute("href"));
        if (id) return id;
      }
    }
    // Shorts: the active short is the one in the address bar.
    if (v.closest("ytd-reel-video-renderer, ytd-shorts")) return ytId(location.href);
    // Main player: the address bar names the video (the player's title link is
    // often missing there, and points at the advert while one plays). The
    // miniplayer and channel trailers only have the title link.
    const player = v.closest(".html5-video-player");
    const link = player && player.querySelector("a.ytp-title-link[href]");
    const fromLink = ytId(link && link.getAttribute("href"));
    return v.closest("ytd-miniplayer") ? fromLink || ytId(location.href) : ytId(location.href) || fromLink;
  }
  // X: the poster image names the video's media id, the same id that is in
  // every MP4 link x-hook.js catches. GIFs use a name instead of a number.
  const xMediaId = (v) => {
    const m = (v.poster || "").match(/\/(?:ext_tw_video_thumb|amplify_video_thumb)\/(\d+)\/|\/tweet_video_thumb\/([\w-]+)\./);
    return m ? m[1] || m[2] : null;
  };
  const xTweetId = (v) => {
    const box = v.closest("article");
    const t = box && box.querySelector("a[href*='/status/'] time");
    const a = t && t.closest("a[href]");
    const m = (a && a.getAttribute("href") || "").match(/\/status\/(\d+)/) || location.pathname.match(/\/status\/(\d+)/);
    return m ? m[1] : null;
  };
  // LinkedIn: the post's activity id, from the post box or the address bar.
  const liActivityId = (v) => {
    const box = v.closest("[data-urn*='activity:'], [data-id*='activity:']");
    const urn = box && (box.getAttribute("data-urn") || box.getAttribute("data-id"));
    const m = (urn || "").match(/activity:(\d+)/) || location.pathname.match(/activity[-:](\d+)/);
    if (m) return m[1];
    const a = (v.currentSrc || "").match(/\/vid\/v2\/([\w-]+)\//);
    return a ? a[1] : null;
  };
  // LinkedIn lists its MP4s on the video (data-sources); the largest wins.
  // Their names carry the frame rate too: mp4-720p-30fp-crf28.
  const liSources = (v) => {
    let list = [];
    try { list = JSON.parse(v.getAttribute("data-sources") || "[]"); } catch {}
    if (!Array.isArray(list)) list = [];
    const out = list.filter((x) => x && typeof x.src === "string" && x.src.startsWith("https://"));
    if (!out.length && v.currentSrc && v.currentSrc.startsWith("https://")) out.push({ src: v.currentSrc });
    const p = (x) => Number(((x.src.match(/mp4-(\d+)p/) || [])[1]) || 0);
    return out.sort((a, b) => p(b) - p(a));
  };
  const liFps = (v) => {
    const m = (v.currentSrc || "").match(/mp4-\d+p-(\d+(?:\.\d+)?)fp/) || (liSources(v)[0] || { src: "" }).src.match(/mp4-\d+p-(\d+(?:\.\d+)?)fp/);
    const f = m ? Number(m[1]) : 0;
    return f > 0 && f <= 240 ? f : 0;
  };
  function codeFor(v) {
    if (yt) return ytIdFor(v);
    if (xs) return xTweetId(v) || xMediaId(v);
    if (li) return liActivityId(v);
    const box = v.closest("article");
    if (box) {
      // The post's timestamp always links to the post itself.
      const t = box.querySelector("time");
      const code = postCode(t && t.closest("a[href]") && t.closest("a[href]").getAttribute("href"));
      if (code) return code;
      for (const a of box.querySelectorAll('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/liked_by/"]')) {
        const c = postCode(a.getAttribute("href"));
        if (c) return c;
      }
    }
    return postCode(location.pathname);
  }
  // Which slide of a carousel is showing (only known on the post's own page).
  const slideFor = (v, code) => {
    const n = Number(new URL(location.href).searchParams.get("img_index"));
    return code && code === postCode(location.pathname) && Number.isSafeInteger(n) && n > 0 ? n : null;
  };
  function findMedia(v) {
    if (xs) {
      const id = xMediaId(v);
      return (id && media.get("id:" + id)) || null;
    }
    const all = [...media.values()];
    const code = codeFor(v);
    const dur = isFinite(v.duration) ? v.duration : null;
    const byDur = (list) => {
      if (!dur) return list.length === 1 ? list[0] : null;
      const close = list.filter((m) => m.duration && Math.abs(m.duration - dur) < 0.25);
      return close.length === 1 ? close[0] : null;
    };
    const same = code ? all.filter((m) => m.code === code) : [];
    if (same.length === 1) return same[0];
    if (same.length > 1) {
      const slide = slideFor(v, code);
      const atSlide = slide && same.find((m) => m.slide === slide);
      return atSlide || byDur(same) || same[0];
    }
    return byDur(all);
  }

  // ---------- panel ----------
  const host = document.createElement("div");
  host.id = "instaframe-host";
  host.style.cssText = "position:fixed;top:72px;right:20px;z-index:2147483647;display:none;";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = html(`
<style>
  :host { all: initial; }
  * { box-sizing: border-box; margin: 0; }
  .p {
    --label: rgba(255,255,255,.92); --label2: rgba(235,235,245,.6); --label3: rgba(235,235,245,.32);
    --fill: rgba(120,120,128,.24); --fill2: rgba(120,120,128,.36); --sep: rgba(255,255,255,.09);
    --accent: #f57c00; --red: #ff453a; --green: #30d158;
    width: 296px; color: var(--label);
    font: 13px/1.3 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased; letter-spacing: -.005em;
    background: rgba(28,28,30,.9);
    -webkit-backdrop-filter: blur(40px) saturate(180%); backdrop-filter: blur(40px) saturate(180%);
    border-radius: 14px; overflow: hidden;
    box-shadow: 0 0 0 .5px rgba(255,255,255,.14) inset, 0 0 0 .5px rgba(0,0,0,.6), 0 22px 60px rgba(0,0,0,.38), 0 4px 14px rgba(0,0,0,.18);
  }
  button, select, input { font: inherit; color: inherit; }
  button { cursor: default; }
  svg { display: block; }

  .hd { height: 38px; display: flex; align-items: center; padding: 0 10px 0 14px; cursor: grab; user-select: none; }
  .hd:active { cursor: grabbing; }
  .ttl { flex: 1; font-weight: 600; font-size: 13px; }
  .wb { width: 22px; height: 22px; border: 0; border-radius: 50%; background: transparent; color: var(--label2);
        display: grid; place-items: center; margin-left: 2px; }
  .wb:hover { background: var(--fill); color: var(--label); }

  .bd { padding: 2px 14px 14px; display: grid; gap: 14px; max-height: calc(100vh - 130px); overflow-y: auto; scrollbar-width: none; }
  .p.min .bd { display: none; }

  .pop { appearance: none; -webkit-appearance: none; border: 0; border-radius: 7px; background-color: var(--fill);
         padding: 5px 26px 5px 10px; font-size: 12px; outline: none; text-overflow: ellipsis; white-space: nowrap; overflow: hidden;
         background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='12' viewBox='0 0 8 12'%3E%3Cpath d='M1 4.5 4 1.5 7 4.5M1 7.5 4 10.5 7 7.5' fill='none' stroke='rgba(235,235,245,.6)' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
         background-repeat: no-repeat; background-position: right 9px center; }
  .pop:hover { background-color: var(--fill2); }
  .pop:focus-visible, .fld:focus-visible, button:focus-visible { box-shadow: 0 0 0 3px rgba(245,124,0,.5); outline: none; }
  .pop option { background: #2c2c2e; color: #fff; }
  #sel { width: 100%; }

  .clock { display: flex; align-items: baseline; gap: 6px; font-variant-numeric: tabular-nums; }
  .tc { font-size: 28px; font-weight: 500; letter-spacing: -.02em; }
  .td { font-size: 13px; color: var(--label2); }
  .info { margin-top: 2px; font-size: 11px; color: var(--label2); font-variant-numeric: tabular-nums; }

  input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 18px; background: transparent; display: block; --p: 0%; }
  input[type=range]::-webkit-slider-runnable-track { height: 4px; border-radius: 2px;
    background: linear-gradient(to right, rgba(255,255,255,.92) var(--p), rgba(255,255,255,.18) var(--p)); }
  input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; margin-top: -5px; border-radius: 50%;
    background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.4), 0 0 0 .5px rgba(0,0,0,.2); transition: transform .12s; }
  input[type=range]:active::-webkit-slider-thumb { transform: scale(1.15); }

  .tr { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; margin-top: 2px; }
  .tr .l { justify-self: start; } .tr .r { justify-self: end; }
  .mid { display: flex; align-items: center; gap: 6px; }
  .ic { width: 32px; height: 32px; border: 0; border-radius: 50%; background: transparent; color: var(--label); display: grid; place-items: center; }
  .ic:hover { background: var(--fill); }
  .ic:active { background: var(--fill2); }
  .play { width: 40px; height: 40px; background: rgba(255,255,255,.92); color: #1c1c1e; }
  .play:hover { background: #fff; }
  .play:active { transform: scale(.96); }
  .play .pa { display: none; } .play.on .pl { display: none; } .play.on .pa { display: block; }
  .sm { font-size: 11px; padding: 4px 22px 4px 8px; background-position: right 7px center; }

  .grp { background: rgba(255,255,255,.05); border-radius: 10px; overflow: hidden; }
  .grp .row { width: 100%; border: 0; background: transparent; display: flex; align-items: center; gap: 10px;
              padding: 9px 12px; text-align: left; position: relative; }
  .grp .row + .row::before { content: ""; position: absolute; top: 0; left: 38px; right: 0; height: .5px; background: var(--sep); }
  .grp .row:hover { background: rgba(255,255,255,.05); }
  .grp .row:active { background: rgba(255,255,255,.09); }
  .grp .row svg { color: var(--accent); flex: none; }
  .grp .row span { flex: 1; }
  .grp .row small { color: var(--label3); font-size: 11px; }

  details summary { list-style: none; display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600;
                    color: var(--label2); text-transform: uppercase; letter-spacing: .04em; user-select: none; padding: 2px 0; }
  details summary::-webkit-details-marker { display: none; }
  details summary svg { transition: transform .18s ease; }
  details[open] summary svg { transform: rotate(90deg); }
  .gif { display: grid; gap: 10px; margin-top: 10px; }
  .io { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .io label { display: block; font-size: 11px; color: var(--label2); margin: 0 0 4px 2px; }
  .ff { display: flex; background: var(--fill); border-radius: 7px; overflow: hidden; }
  .fld { width: 100%; min-width: 0; border: 0; background: transparent; padding: 5px 8px; font-size: 13px;
         font-variant-numeric: tabular-nums; outline: none; -moz-appearance: textfield; }
  .fld::-webkit-inner-spin-button, .fld::-webkit-outer-spin-button { -webkit-appearance: none; }
  .set { border: 0; border-left: .5px solid var(--sep); background: transparent; color: var(--accent); font-size: 12px; font-weight: 500;
         padding: 0 9px; white-space: nowrap; }
  .set:hover { background: rgba(255,255,255,.06); }
  .seg { display: grid; grid-template-columns: repeat(4, 1fr); background: var(--fill); border-radius: 7px; padding: 2px; }
  .seg button { border: 0; background: transparent; border-radius: 5px; font-size: 12px; padding: 3px 0; color: var(--label2); }
  .seg button.on { background: rgba(255,255,255,.22); color: var(--label); box-shadow: 0 1px 2px rgba(0,0,0,.25); font-weight: 500; }
  .segl { font-size: 11px; color: var(--label2); margin: 0 0 4px 2px; }
  .acts { display: flex; gap: 8px; justify-content: flex-end; }
  .btn { border: 0; border-radius: 7px; padding: 6px 14px; font-size: 13px; font-weight: 500; background: var(--fill); }
  .btn:hover { background: var(--fill2); }
  .btn.pri { background: var(--accent); color: #fff; }
  .btn.pri:hover { background: #ff8f1f; }
  .btn:disabled, .set:disabled { opacity: .45; }

  .st { font-size: 11px; color: var(--label2); min-height: 14px; margin-top: -4px; }
  .st.err { color: var(--red); }
  .st.ok { color: var(--green); }
</style>
<div class="p" id="p">
  <div class="hd" id="hd">
    <span class="ttl">InstaFrame</span>
    <button class="wb" id="min" title="Minimize"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M1.5 5h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
    <button class="wb" id="x" title="Close (Alt+Shift+F)"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 2l6 6M8 2 2 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
  </div>
  <div class="bd">
    <select class="pop" id="sel" title="Which video the controls act on"></select>

    <div>
      <div class="clock"><span class="tc" id="tc">0:00.00</span><span class="td" id="td">/ 0:00.00</span></div>
      <div class="info" id="info">No video in view</div>
    </div>

    <div>
      <input type="range" id="seek" min="0" max="1" step="0.001" value="0" aria-label="Playhead">
      <div class="tr">
        <select class="pop sm l" id="rate" title="Playback speed">
          <option value="0.1">0.1&times;</option><option value="0.25">0.25&times;</option><option value="0.5">0.5&times;</option>
          <option value="0.75">0.75&times;</option><option value="1" selected>1&times;</option><option value="1.25">1.25&times;</option>
          <option value="1.5">1.5&times;</option><option value="2">2&times;</option>
        </select>
        <div class="mid">
          <button class="ic" id="back" title="Previous frame ( , )  &middot;  Shift: 1 second" aria-label="Previous frame">
            <svg width="16" height="16" viewBox="0 0 16 16"><rect x="2" y="3" width="2" height="10" rx="1" fill="currentColor"/><path d="M13 3.6v8.8a.6.6 0 0 1-.92.5L5.4 8.5a.6.6 0 0 1 0-1l6.68-4.4a.6.6 0 0 1 .92.5Z" fill="currentColor"/></svg>
          </button>
          <button class="ic play" id="play" title="Play / Pause (K)" aria-label="Play">
            <svg class="pl" width="16" height="16" viewBox="0 0 16 16"><path d="M4.5 2.9v10.2a.7.7 0 0 0 1.06.6l8.3-5.1a.7.7 0 0 0 0-1.2l-8.3-5.1a.7.7 0 0 0-1.06.6Z" fill="currentColor"/></svg>
            <svg class="pa" width="16" height="16" viewBox="0 0 16 16"><rect x="3.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/><rect x="9.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/></svg>
          </button>
          <button class="ic" id="fwd" title="Next frame ( . )  &middot;  Shift: 1 second" aria-label="Next frame">
            <svg width="16" height="16" viewBox="0 0 16 16"><rect x="12" y="3" width="2" height="10" rx="1" fill="currentColor"/><path d="M3 3.6v8.8a.6.6 0 0 0 .92.5l6.68-4.4a.6.6 0 0 0 0-1L3.92 3.1a.6.6 0 0 0-.92.5Z" fill="currentColor"/></svg>
          </button>
        </div>
        <select class="pop sm r" id="fps" title="Frame rate used for frame steps and GIFs">
          <option value="auto">Auto (30)</option><option value="23.976">23.976 fps</option><option value="24">24 fps</option>
          <option value="25">25 fps</option><option value="29.97">29.97 fps</option><option value="30">30 fps</option>
          <option value="50">50 fps</option><option value="59.94">59.94 fps</option><option value="60">60 fps</option>
        </select>
      </div>
    </div>

    <div class="grp">
      <button class="row" id="copy"><svg width="16" height="16" viewBox="0 0 16 16"><rect x="5" y="5" width="8.5" height="8.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.2A1.7 1.7 0 0 0 9 2.5H4.2A1.7 1.7 0 0 0 2.5 4.2V9A1.7 1.7 0 0 0 3.2 10.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg><span>Copy Frame</span><small>PNG</small></button>
      <button class="row" id="save"><svg width="16" height="16" viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6" cy="6.6" r="1.2" fill="currentColor"/><path d="m3 12 3.6-3.4 2.4 2.2 1.6-1.4L13.5 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg><span>Save Frame</span><small>Full size</small></button>
      <button class="row" id="dl"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13h10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Download Video</span><small>MP4</small></button>
    </div>

    <details id="fv" open>
      <summary><svg width="8" height="8" viewBox="0 0 8 8"><path d="M2.5 1 5.5 4 2.5 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Animated GIF</summary>
      <div class="gif">
        <div class="io">
          <div><label for="gs">Start frame</label><div class="ff"><input class="fld" type="number" id="gs" min="1" value="1"><button class="set" id="setS" title="Use the current frame">Set</button></div></div>
          <div><label for="ge">End frame</label><div class="ff"><input class="fld" type="number" id="ge" min="1" value="1"><button class="set" id="setE" title="Use the current frame">Set</button></div></div>
        </div>
        <div>
          <div class="segl">Width</div>
          <div class="seg" id="seg"><button data-w="320">320</button><button data-w="480" class="on">480</button><button data-w="640">640</button><button data-w="0">Full</button></div>
          <input type="hidden" id="gw" value="480">
        </div>
        <div class="acts">
          <button class="btn" id="gsave">Save&hellip;</button>
          <button class="btn pri" id="gcopy">Copy GIF</button>
        </div>
      </div>
    </details>

    <div class="st" id="st" role="status"></div>
  </div>
</div>`);
  // A dragged panel stays reachable when the window gets smaller.
  const clampPos = () => {
    if (!host.style.left) return;
    const x = Math.min(Math.max(0, innerWidth - 60), Math.max(0, parseFloat(host.style.left) || 0));
    const y = Math.min(Math.max(0, innerHeight - 30), Math.max(0, parseFloat(host.style.top) || 0));
    host.style.left = x + "px";
    host.style.top = y + "px";
  };
  // In fullscreen only the fullscreen element is drawn, so the panel moves into it.
  const place = () => {
    const fs = document.fullscreenElement;
    const parent = fs && !/^(VIDEO|IFRAME)$/.test(fs.tagName) ? fs : document.documentElement;
    if (host.parentNode !== parent) parent.appendChild(host);
    clampPos();
  };
  place();
  document.addEventListener("fullscreenchange", place);
  window.addEventListener("resize", clampPos);
  const $ = (id) => root.getElementById(id);
  const ui = {
    p: $("p"), hd: $("hd"), sel: $("sel"), play: $("play"), tc: $("tc"), td: $("td"), rate: $("rate"), seek: $("seek"),
    back: $("back"), fwd: $("fwd"), fps: $("fps"), copy: $("copy"), save: $("save"), dl: $("dl"), st: $("st"),
    info: $("info"), gs: $("gs"), ge: $("ge"), setS: $("setS"), setE: $("setE"), gw: $("gw"),
    gcopy: $("gcopy"), gsave: $("gsave"), fv: $("fv"), seg: $("seg"),
  };
  if (yt) {
    ui.dl.querySelector("span").textContent = "Copy Download Command";
    ui.dl.querySelector("small").textContent = "yt-dlp";
    ui.dl.title = "YouTube can't be saved from the browser. This copies a yt-dlp command (1080p H.264 MP4).";
  }
  if (xs) ui.dl.title = "Saves the original MP4 at the highest resolution X offers.";
  if (li) ui.dl.title = "Saves the MP4 at the highest resolution LinkedIn offers.";
  ui.seg.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-w]");
    if (!b) return;
    for (const x of ui.seg.children) x.classList.toggle("on", x === b);
    ui.gw.value = b.dataset.w;
  });
  // Keep the site's own handlers from reacting to clicks and keys inside the panel.
  // (In fullscreen the panel sits inside the player: a double click that got
  // through would leave fullscreen, a right click would open the player's menu.
  // Button releases are let through, so a drag the site started still ends.)
  for (const ev of ["click", "dblclick", "auxclick", "contextmenu", "mousedown", "pointerdown", "touchstart",
                    "keydown", "keypress", "keyup", "wheel"])
    host.addEventListener(ev, (e) => e.stopPropagation());

  let open = false;
  let statusTimer = 0;
  const status = (text, kind = "") => {
    ui.st.textContent = text;
    ui.st.className = "st " + kind;
    clearTimeout(statusTimer);
    if (text) statusTimer = setTimeout(() => status(""), 5000);
  };

  // ---------- video choice ----------
  let videos = [];
  let chosen = "auto"; // "auto" or index into videos
  // How much of the video you can actually see: clipped by the window and by
  // every scrolling or overflow-hidden box around it (Reels feed, carousels).
  const visibleArea = (v) => {
    if (v.checkVisibility && !v.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return 0;
    const r = v.getBoundingClientRect();
    let left = Math.max(0, r.left), right = Math.min(innerWidth, r.right);
    let top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
    for (let el = v.parentElement; el && el !== document.body && right > left && bottom > top; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      const c = el.getBoundingClientRect();
      if (cs.overflowX !== "visible") { left = Math.max(left, c.left); right = Math.min(right, c.right); }
      if (cs.overflowY !== "visible") { top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom); }
    }
    return Math.max(0, right - left) * Math.max(0, bottom - top);
  };
  // An open post window sits on top of the feed, so its video wins.
  const openDialog = () =>
    [...document.querySelectorAll('dialog[open], [role="dialog"]')]
      .reverse()
      .find((d) => d.getClientRects().length && d.querySelector("video"));
  // Measuring every video is slow, and the panel asks many times a second.
  let pickAt = -1e9, pickV = null;
  function autoPick() {
    const now = performance.now();
    if (now - pickAt < 120 && (!pickV || pickV.isConnected)) return pickV;
    const dialog = openDialog();
    const pool = dialog ? videos.filter((v) => dialog.contains(v)) : videos;
    let best = null, score = 0;
    for (const v of pool) {
      const area = visibleArea(v);
      if (area > score || (area > 0 && area === score && !v.paused)) { score = area; best = v; }
    }
    pickAt = now;
    pickV = best;
    return best;
  }
  const current = () => (chosen === "auto" ? autoPick() : videos[chosen] && videos[chosen].isConnected ? videos[chosen] : autoPick());

  const videoLabel = (v) => {
    const i = videos.indexOf(v);
    const c = codeFor(v);
    return `Video ${i + 1}${c ? " \u00b7 " + c : ""}`;
  };
  // YouTube keeps one <video> across pages, so every label is kept current.
  const updateLabels = () => {
    const opts = ui.sel.options;
    const set = (o, text) => { if (o && o.text !== text) o.text = text; };
    const v = autoPick();
    set(opts[0], v ? `Auto \u00b7 ${videoLabel(v)}` : "Auto \u00b7 no video in view");
    videos.forEach((x, i) => set(opts[i + 1], videoLabel(x)));
  };
  function refreshList() {
    const list = [...document.querySelectorAll("video")];
    const same = list.length === videos.length && list.every((v, i) => v === videos[i]);
    if (same) return;
    const prev = chosen === "auto" ? null : videos[chosen];
    videos = list;
    pickAt = -1e9;
    chosen = prev && videos.includes(prev) ? videos.indexOf(prev) : "auto";
    ui.sel.replaceChildren();
    ui.sel.add(new Option("Auto", "auto"));
    videos.forEach((v, i) => ui.sel.add(new Option(videoLabel(v), String(i))));
    ui.sel.value = String(chosen);
    updateLabels();
  }
  ui.sel.addEventListener("change", () => {
    chosen = ui.sel.value === "auto" ? "auto" : Number(ui.sel.value);
    const v = current();
    if (v && chosen !== "auto") v.scrollIntoView({ block: "center", behavior: "smooth" });
  });

  // ---------- time ----------
  const fmt = (t) => {
    // Whole hundredths first, so 59.996 s reads 1:00.00 and never 0:60.00.
    const c = isFinite(t) && t > 0 ? Math.round(t * 100) : 0;
    const m = Math.floor(c / 6000);
    return `${m}:${((c - m * 6000) / 100).toFixed(2).padStart(5, "0")}`;
  };

  // Frame-rate detection from the real frames the browser paints.
  // Film and TV rates, including the NTSC ones (23.976 = 24000/1001 and so on).
  const RATES = [24000 / 1001, 24, 25, 30000 / 1001, 30, 48, 50, 60000 / 1001, 60];
  const snapRate = (raw) => RATES.reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a));
  const fmtFps = (f) => (Number.isInteger(f) ? String(f) : f.toFixed(3).replace(/\.?0+$/, ""));
  const fpsSeen = new WeakMap();
  function watchFps(v) {
    if (!v.requestVideoFrameCallback || fpsSeen.has(v)) return;
    const st = { last: null, deltas: [], fps: null, raw: 0, n: 0 };
    fpsSeen.set(v, st);
    // The same <video> gets a new film (next reel, next YouTube page): measure again.
    v.addEventListener("loadstart", () => { st.last = null; st.deltas.length = 0; st.fps = null; st.raw = 0; st.n = 0; });
    const cb = (_, meta) => {
      // Above 1x the browser skips frames, which would read as a lower frame rate.
      if (st.last !== null && !v.paused && v.playbackRate <= 1) {
        const dm = meta.mediaTime - st.last;
        if (dm > 0.005 && dm < 0.2) {
          st.deltas.push(dm);
          if (st.deltas.length > 120) st.deltas.shift();
          // The median throws out skipped frames; the mean of the rest is
          // precise enough to tell 23.976 from 24, even when the file's
          // timestamps are whole milliseconds (41, 42, 42, 41... ms).
          const sorted = [...st.deltas].sort((a, b) => a - b);
          const med = sorted[Math.floor(sorted.length / 2)];
          const kept = st.deltas.filter((d) => d > med * 0.5 && d < med * 1.5);
          if (kept.length >= 8) {
            st.raw = kept.length / kept.reduce((a, b) => a + b, 0);
            st.n = kept.length;
            st.fps = snapRate(st.raw);
          }
        }
      }
      st.last = meta.mediaTime;
      v.requestVideoFrameCallback(cb);
    };
    v.requestVideoFrameCallback(cb);
  }
  // Auto frame rate and where it came from. On YouTube the player itself says
  // (yt-fps.js), but only in whole numbers: frame timing measured while the
  // video plays decides whether "24" is really 23.976.
  const autoFps = (v) => {
    const st = fpsSeen.get(v);
    const hinted = (Number(v.dataset && v.dataset.ifYtFps) || 0) || (li ? liFps(v) : 0);
    const from = yt ? "from YouTube" : "from LinkedIn";
    const yt_ = hinted;
    if (yt_) {
      const ntsc = (yt_ * 1000) / 1001;
      if (Number.isInteger(yt_) && yt_ % 6 === 0 && st && st.n >= 40 && Math.abs(st.raw - ntsc) < Math.abs(st.raw - yt_))
        return { fps: ntsc, how: from };
      return { fps: yt_, how: from };
    }
    if (st && st.fps) return { fps: st.fps, how: "detected" };
    return { fps: 30, how: "estimated" };
  };
  const fpsOf = (v) => (ui.fps.value !== "auto" ? Number(ui.fps.value) : autoFps(v).fps);
  // Frames are numbered from 1. Seeking lands in the middle of a frame so the
  // browser always shows that exact frame, never its neighbour.
  // A live stream has no length (Infinity) and a video still loading has NaN:
  // both count as "unknown", and then the frame count has no upper limit.
  const durOf = (v) => (isFinite(v.duration) && v.duration > 0 ? v.duration : 0);
  const endOf = (v) => {
    if (durOf(v)) return v.duration;
    try { return v.seekable.length ? v.seekable.end(v.seekable.length - 1) : 0; } catch { return 0; }
  };
  const totalFrames = (v) => (durOf(v) ? Math.max(1, Math.round(durOf(v) * fpsOf(v))) : Infinity);
  const frameOf = (v) => Math.min(totalFrames(v), Math.floor(v.currentTime * fpsOf(v) + 1e-4) + 1);
  // Never the very end of the video: that would end it (and on YouTube start the next one).
  const frameTime = (v, n) => {
    const t = (n - 0.5) / fpsOf(v);
    return durOf(v) ? Math.min(t, Math.max(0, durOf(v) - 0.001)) : t;
  };
  const clampFrame = (v, n) => Math.min(totalFrames(v), Math.max(1, Math.round(n) || 1));
  const goToFrame = (v, n) => {
    v.currentTime = frameTime(v, clampFrame(v, n));
  };

  // The start and end frames belong to one video. They are remembered per
  // video and put back when it is on screen again; a new video starts at 1.
  const ranges = new WeakMap();
  let rangeV = null, rangeSrc = "";
  function syncRange(v) {
    const src = v ? v.currentSrc : "";
    if (v === rangeV && src === rangeSrc) return;
    if (rangeV) ranges.set(rangeV, { src: rangeSrc, s: ui.gs.value, e: ui.ge.value });
    rangeV = v;
    rangeSrc = src;
    const r = v && ranges.get(v);
    const keep = r && r.src === src;
    ui.gs.value = keep ? r.s : 1;
    ui.ge.value = keep ? r.e : 1;
  }

  let dragging = false;
  ui.seek.addEventListener("input", () => {
    const v = current();
    if (!v) return;
    dragging = true;
    v.currentTime = Number(ui.seek.value);
    ui.seek.style.setProperty("--p", (100 * Number(ui.seek.value)) / (Number(ui.seek.max) || 1) + "%");
  });
  ui.seek.addEventListener("change", () => (dragging = false));

  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  let ticking = false, labelsAt = -1e9;
  function tick(now) {
    if (!open) { ticking = false; return; }
    try {
      draw(now);
    } catch {}
    requestAnimationFrame(tick);
  }
  function draw(now) {
    const v = current();
    syncRange(v);
    if (now - labelsAt > 250 || now < labelsAt) { labelsAt = now; updateLabels(); }
    if (v) {
      watchFps(v);
      const d = endOf(v);
      setText(ui.tc, fmt(v.currentTime));
      setText(ui.td, v.duration === Infinity ? "/ live" : "/ " + fmt(d));
      if (!dragging) {
        ui.seek.max = String(d || 1);
        ui.seek.value = String(v.currentTime);
        ui.seek.style.setProperty("--p", (d ? Math.min(100, (100 * v.currentTime) / d) : 0) + "%");
      }
      ui.play.classList.toggle("on", !v.paused);
      ui.play.setAttribute("aria-label", v.paused ? "Play" : "Pause");
      const rate = String(v.playbackRate);
      if (rate !== ui.rate.value && root.activeElement !== ui.rate) {
        // YouTube has speeds the list doesn't (1.75x, custom): add them.
        if (![...ui.rate.options].some((o) => o.value === rate)) ui.rate.add(new Option(Number(v.playbackRate.toFixed(2)) + "\u00d7", rate));
        ui.rate.value = rate;
      }
      const af = autoFps(v);
      const auto = `Auto (${fmtFps(af.fps)})`;
      if (ui.fps.options[0].text !== auto) ui.fps.options[0].text = auto;
      {
        const fps = fpsOf(v);
        const total = totalFrames(v);
        const how = ui.fps.value === "auto" ? "\u00b7 " + af.how : "";
        setText(ui.info, `Frame ${frameOf(v)}${isFinite(total) ? " of " + total : ""} \u00b7 ${fmtFps(fps)} fps ${how}`.trim());
      }
    } else {
      setText(ui.tc, "\u2013:\u2013\u2013");
      setText(ui.td, "");
      setText(ui.info, "No video in view");
    }
  }

  const togglePlay = () => {
    const v = current();
    if (!v) return status("No video on screen.", "err");
    v.paused ? v.play().catch(() => {}) : v.pause();
  };
  const step = (dir, bySecond) => {
    const v = current();
    if (!v) return status("No video on screen.", "err");
    v.pause();
    if (bySecond) {
      const end = endOf(v);
      const max = end ? Math.max(0, end - 0.001) : Infinity;
      v.currentTime = Math.min(max, Math.max(0, v.currentTime + dir));
    } else {
      goToFrame(v, frameOf(v) + dir);
    }
  };
  ui.play.addEventListener("click", togglePlay);
  ui.back.addEventListener("click", () => step(-1, false));
  ui.fwd.addEventListener("click", () => step(1, false));
  ui.rate.addEventListener("change", () => {
    const v = current();
    if (v) v.playbackRate = Number(ui.rate.value);
  });

  // Keyboard, while the panel is open and a video is on screen:
  //   Left / Right or , / .           one frame back / forward
  //   Shift + Left / Right or , / .   one second back / forward
  //   Space or K                      play / pause
  // These win over the site's own keys (YouTube's 5-second arrow jumps,
  // Instagram's carousel arrows) until the panel is hidden again.
  const KEYS = { ArrowLeft: -1, ArrowRight: 1, Comma: -1, Period: 1 };
  const TEXT_INPUT = /^(text|search|number|email|url|password|tel)$/i;
  const isTyping = (t) => {
    if (!t || t.nodeType !== 1) return false;
    if (t.isContentEditable || t.tagName === "TEXTAREA") return true;
    if (t.tagName === "INPUT") return TEXT_INPUT.test(t.type || "text");
    // The panel's own menus and scrub bar don't keep the keys; the site's do.
    if (t.tagName === "SELECT") return !root.contains(t);
    return !!t.closest('[role="textbox"], [role="searchbox"], [role="combobox"]');
  };
  window.addEventListener(
    "keydown",
    (e) => {
      if (!open || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const dir = KEYS[e.code];
      const isPlay = (e.code === "KeyK" || e.code === "Space") && !e.shiftKey;
      if (!dir && !isPlay) return;
      // Never while typing: search boxes, comment and message boxes, the panel's frame fields.
      if (isTyping(e.composedPath()[0]) || document.designMode === "on") return;
      // With no video to act on, the key is left to the site.
      if (!current()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (dir) step(dir, e.shiftKey);
      else if (!e.repeat) togglePlay();
    },
    true
  );
  // YouTube also reacts on keyup/keypress for some keys: swallow those too.
  for (const ev of ["keyup", "keypress"])
    window.addEventListener(
      ev,
      (e) => {
        if (!open || e.metaKey || e.ctrlKey || e.altKey) return;
        if (!(e.code in KEYS) && e.code !== "KeyK" && e.code !== "Space") return;
        if (isTyping(e.composedPath()[0]) || !current()) return;
        // Space on a focused panel button would also "click" it on release.
        if (e.code === "Space") e.preventDefault();
        e.stopImmediatePropagation();
      },
      true
    );
  // A menu or the scrub bar keeps keyboard focus after use; hand it back so
  // the arrow keys step frames again instead of changing the menu.
  for (const el of [ui.rate, ui.fps, ui.sel, ui.seek])
    el.addEventListener("change", () => el.blur());

  // ---------- frames ----------
  const nextPaint = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  let tookShot = false; // the last frameBlob() was a screenshot, not the real frame
  // Can the panel read this video's pixels? A video from another server
  // (LinkedIn's MP4s) can be drawn but not read back.
  const readable = (v) => {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const g = c.getContext("2d");
      g.drawImage(v, 0, 0, 1, 1);
      g.getImageData(0, 0, 1, 1);
      return true;
    } catch { return false; }
  };
  // For such a video, a hidden second copy of the same file loaded with CORS
  // (which LinkedIn's video server allows) can be read. It is seeked to the
  // same time as the one on screen, so the frame is exact and nothing of the
  // page gets into it.
  const twins = new WeakMap();
  function twinFor(v) {
    const src = v.currentSrc;
    if (!src || !src.startsWith("https://")) return Promise.resolve(null);
    const old = twins.get(v);
    if (old && old.src === src) return old.ready;
    const t = document.createElement("video");
    t.crossOrigin = "anonymous";
    t.muted = true;
    t.preload = "auto";
    t.playsInline = true;
    const ready = new Promise((res) => {
      const done = (ok) => { clearTimeout(to); res(ok && readable(t) ? t : null); };
      t.addEventListener("loadeddata", () => done(true), { once: true });
      t.addEventListener("error", () => done(false), { once: true });
      const to = setTimeout(() => done(false), 15000);
    });
    t.src = src;
    twins.set(v, { src, ready });
    return ready;
  }
  // The frame on screen, or the same frame from the readable copy.
  async function readableSource(v) {
    if (readable(v)) return v;
    const t = await twinFor(v);
    if (!t) return null;
    if (!(await seekTo(t, v.currentTime, 0.5 / fpsOf(v), true))) return null;
    return t;
  }
  async function frameBlob(v) {
    tookShot = false;
    if (!v.videoWidth || !v.videoHeight) throw new Error("the video has not loaded yet");
    const src = (await readableSource(v)) || v;
    const c = document.createElement("canvas");
    c.width = src.videoWidth;
    c.height = src.videoHeight;
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    try {
      return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("empty"))), "image/png"));
    } catch {
      // Canvas was blocked (cross-origin). Fall back to a screenshot of the
      // video's area on screen, with the panel hidden for the shot.
      const r = v.getBoundingClientRect();
      const x = Math.max(0, r.left), y = Math.max(0, r.top);
      const w = Math.min(innerWidth, r.right) - x, h = Math.min(innerHeight, r.bottom) - y;
      if (w < 1 || h < 1) throw new Error("the video is off screen");
      let res;
      host.style.visibility = "hidden";
      try {
        await nextPaint();
        res = await send({ type: "capture" });
      } finally {
        host.style.visibility = "";
      }
      if (!res.ok) {
        // Chrome only allows a screenshot after the extension was used on this tab.
        if (/activeTab|all_urls/i.test(res.error || ""))
          throw new Error("this frame can't be read directly. Press Alt+Shift+F twice (that lets Chrome take a screenshot), then try again");
        throw new Error(res.error || "screenshot failed");
      }
      const img = new Image();
      img.src = res.dataUrl;
      await img.decode();
      const k = img.width / innerWidth;
      const c2 = document.createElement("canvas");
      c2.width = Math.max(1, Math.round(w * k));
      c2.height = Math.max(1, Math.round(h * k));
      c2.getContext("2d").drawImage(img, x * k, y * k, w * k, h * k, 0, 0, c2.width, c2.height);
      const shot = await new Promise((res2) => c2.toBlob(res2, "image/png"));
      if (!shot) throw new Error("screenshot failed");
      tookShot = true;
      return shot;
    }
  }
  const stamp = (v) => fmt(v.currentTime).replace(":", "-");
  const SHOT_NOTE = " This is a screenshot of the video area: the frame could not be read directly.";
  const safeName = (x) => String(x || "").replace(/[^\w-]/g, "") || "video";
  ui.copy.addEventListener("click", async () => {
    const v = current();
    if (!v) return status("No video on screen.", "err");
    v.pause();
    try {
      const blob = await frameBlob(v);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      status(`Frame at ${fmt(v.currentTime)} copied.` + (tookShot ? SHOT_NOTE : ""), "ok");
    } catch (err) {
      status("Copy failed: " + err.message, "err");
    }
  });
  ui.save.addEventListener("click", async () => {
    const v = current();
    if (!v) return status("No video on screen.", "err");
    v.pause();
    try {
      const blob = await frameBlob(v);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${site}_${safeName(codeFor(v))}_${stamp(v)}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status(`Saved frame at ${fmt(v.currentTime)}.` + (tookShot ? SHOT_NOTE : ""), "ok");
    } catch (err) {
      status("Save failed: " + err.message, "err");
    }
  });

  // ---------- frame range + GIF ----------
  ui.setS.addEventListener("click", () => {
    const v = current();
    if (!v) return status("No video on screen.", "err");
    v.pause();
    ui.gs.value = frameOf(v);
    if (Number(ui.ge.value) < Number(ui.gs.value)) ui.ge.value = ui.gs.value;
  });
  ui.setE.addEventListener("click", () => {
    const v = current();
    if (!v) return status("No video on screen.", "err");
    v.pause();
    ui.ge.value = frameOf(v);
    if (Number(ui.gs.value) > Number(ui.ge.value)) ui.gs.value = ui.ge.value;
  });
  // Typing a frame number jumps the video there, so you can see the frame.
  for (const inp of [ui.gs, ui.ge])
    inp.addEventListener("change", () => {
      const v = current();
      if (!v) return;
      v.pause();
      inp.value = clampFrame(v, Number(inp.value));
      goToFrame(v, Number(inp.value));
    });

  // Seeks and waits until the frame at time t is the one on screen. `tol` is
  // how far a painted frame's own time may be from t and still be that frame.
  // Gives false if the video never got there (that part hasn't loaded).
  // `quick`: a hidden copy never paints, so "seeked" alone means it's there.
  const seekTo = (v, t, tol, quick) =>
    new Promise((resolve) => {
      let done = false, seeked = false, painted = false, soon = 0;
      const finish = (ok) => {
        if (done) return;
        done = true;
        v.removeEventListener("seeked", onSeek);
        clearTimeout(soon);
        clearTimeout(late);
        resolve(ok);
      };
      const onSeek = () => {
        seeked = true;
        // A hidden tab never paints, and the frame is already decoded once "seeked" fires.
        if (painted || quick || document.hidden) finish(true);
        else if (v.requestVideoFrameCallback) soon = setTimeout(() => finish(true), 250);
        else requestAnimationFrame(() => requestAnimationFrame(() => finish(true)));
      };
      // The paint can come just before or just after "seeked", so it is
      // watched from before the seek starts.
      const onFrame = (_, meta) => {
        if (done) return;
        if (Math.abs(meta.mediaTime - t) <= tol) {
          painted = true;
          if (seeked) finish(true);
        } else v.requestVideoFrameCallback(onFrame);
      };
      v.addEventListener("seeked", onSeek);
      const late = setTimeout(() => finish(seeked), 5000);
      if (v.requestVideoFrameCallback && !quick) v.requestVideoFrameCallback(onFrame);
      if (quick && Math.abs(v.currentTime - t) < 1e-6 && v.readyState >= 2) return finish(true);
      v.currentTime = t;
    });

  const MAX_GIF_FRAMES = 600;
  let gifBusy = false;
  async function makeGif() {
    const v = current();
    if (!v) throw new Error("No video on screen.");
    if (!v.videoWidth) throw new Error("Video has not loaded yet.");
    const fps = fpsOf(v);
    const total = totalFrames(v);
    let s = Math.min(total, Math.max(1, Math.round(Number(ui.gs.value) || 1)));
    let e = Math.min(total, Math.max(1, Math.round(Number(ui.ge.value) || 1)));
    if (e < s) [s, e] = [e, s];
    // GIF players slow down any frame shorter than 2/100 s, so above 50 fps
    // every other frame is kept and the timing stays true.
    const every = fps > 50 ? 2 : 1;
    const count = Math.floor((e - s) / every) + 1;
    if (count > MAX_GIF_FRAMES)
      throw new Error(`That is ${count} frames. Pick ${MAX_GIF_FRAMES} or fewer (about ${Math.round((MAX_GIF_FRAMES * every) / fps)} s).`);

    const want = Number(ui.gw.value) || v.videoWidth;
    const w = Math.min(want, v.videoWidth);
    const h = Math.round((v.videoHeight * w) / v.videoWidth);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const enc = InstaFrameGif.create(w, h);
    const back = v.currentTime;
    const wasPaused = v.paused;
    v.pause();
    // Frames come from the video itself, or from its readable copy (LinkedIn).
    let src = v;
    if (!readable(v)) {
      status("Loading a readable copy of the video\u2026");
      src = await twinFor(v);
      if (!src) throw new Error(SITE_NAME + " blocked reading this video's frames, so a GIF can't be made from it.");
    }
    const cs = 100 / (fps / every);
    try {
      for (let i = 0; i < count; i++) {
        if (!v.isConnected) throw new Error("The video left the page before the GIF was finished.");
        if (!(await seekTo(src, frameTime(v, s + i * every), 0.75 / fps, src !== v)))
          throw new Error(`Frame ${s + i * every} didn't load in time. Let that part of the video load, then try again.`);
        ctx.drawImage(src, 0, 0, w, h);
        let px;
        try {
          px = ctx.getImageData(0, 0, w, h).data;
        } catch {
          throw new Error(SITE_NAME + " blocked reading this video's frames, so a GIF can't be made from it.");
        }
        const delay = Math.round((i + 1) * cs) - Math.round(i * cs);
        enc.addFrame(px, delay);
        status(`Making GIF: frame ${i + 1} of ${count}\u2026`);
      }
    } finally {
      v.currentTime = back;
      if (!wasPaused) v.play().catch(() => {});
    }
    return { blob: enc.finish(), s, e, count, w, h, code: safeName(codeFor(v)) };
  }
  const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB");
  async function runGif(action) {
    if (gifBusy) return;
    gifBusy = true;
    ui.gcopy.disabled = ui.gsave.disabled = true;
    try {
      const g = await makeGif();
      const name = `${site}_${g.code}_f${g.s}-${g.e}.gif`;
      if (action === "save") {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(g.blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        status(`Saved ${name} (${g.count} frames, ${g.w}\u00d7${g.h}, ${kb(g.blob.size)}).`, "ok");
      } else {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/gif": g.blob })]);
        } catch {
          // Chrome only allows PNG images on the clipboard, so the GIF goes on
          // as an embedded image that apps accepting rich paste keep animated.
          const dataUrl = await new Promise((r) => {
            const fr = new FileReader();
            fr.onload = () => r(fr.result);
            fr.readAsDataURL(g.blob);
          });
          const markup = `<img src="${dataUrl}" width="${g.w}" height="${g.h}" alt="${name}">`;
          try {
            await navigator.clipboard.write([
              new ClipboardItem({ "text/html": new Blob([markup], { type: "text/html" }) }),
            ]);
          } catch {
            // The browser only lets the tab in front, with the page clicked, copy.
            throw new Error("Couldn't copy the GIF. Keep this tab in front, click the page once and try again, or use Save.");
          }
        }
        status(`GIF copied (${g.count} frames, ${kb(g.blob.size)}). If an app pastes nothing, use Save GIF.`, "ok");
      }
    } catch (err) {
      status(err.message, "err");
    } finally {
      gifBusy = false;
      ui.gcopy.disabled = ui.gsave.disabled = false;
    }
  }
  ui.gcopy.addEventListener("click", () => runGif("copy"));
  ui.gsave.addEventListener("click", () => runGif("save"));

  // ---------- download ----------
  // YouTube streams in small encrypted-URL pieces (SABR), so a browser download
  // can't get a whole file. Copy a ready yt-dlp command instead: H.264 so
  // After Effects and Premiere open it, capped at 1080p.
  async function copyYtDlp(v) {
    const id = codeFor(v);
    if (!id) return status("Couldn't tell which YouTube video this is.", "err");
    const cmd =
      `yt-dlp --extractor-args "youtube:player_client=web_embedded" ` +
      `-f "bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/bv*[height<=1080]+ba/b" --merge-output-format mp4 ` +
      `-o "~/Downloads/%(title)s [%(id)s].%(ext)s" "https://www.youtube.com/watch?v=${id}"`;
    try {
      await navigator.clipboard.writeText(cmd);
      status(`yt-dlp command for ${id} copied. Paste it in Terminal.`, "ok");
    } catch {
      status("Couldn't copy. Click the page once, then try again.", "err");
    }
  }
  ui.dl.addEventListener("click", async () => {
    const v = current();
    if (!v) return status("No video on screen.", "err");
    if (yt) return copyYtDlp(v);
    let url = null, code = null;
    if (li) {
      const best = liSources(v)[0];
      url = best && best.src;
      code = codeFor(v);
    } else {
      const m = findMedia(v);
      url = m && m.url;
      code = xs ? codeFor(v) : (m && m.code) || codeFor(v);
    }
    if (!url && v.currentSrc && !v.currentSrc.startsWith("blob:")) url = v.currentSrc;
    if (!url)
      return status(
        xs
          ? "No MP4 link for this video yet. Reload the page or open the post on its own page, then try again."
          : `No link for ${codeFor(v) || "this video"} yet (${media.size} caught on this page). Reload the page, or open the reel on its own page.`,
        "err"
      );
    const name = `${site}_${safeName(code)}.mp4`;
    status("Starting download\u2026");
    const res = await send({ type: "download", url, filename: name });
    status(res.ok ? `Downloading ${name}` : "Download failed: " + (res.error || "unknown"), res.ok ? "ok" : "err");
  });

  // ---------- open / close / drag ----------
  function setOpen(val) {
    open = val;
    host.style.display = open ? "block" : "none";
    store.set({ ifOpen: open });
    if (open) {
      place();
      refreshList();
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(tick);
      }
    }
  }
  $("x").addEventListener("click", () => setOpen(false));
  $("min").addEventListener("click", () => {
    ui.p.classList.toggle("min");
    store.set({ ifMin: ui.p.classList.contains("min") });
  });
  if (alive())
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === "toggle") setOpen(!open);
    });

  ui.hd.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    e.preventDefault(); // no text selection on the page while dragging
    const r = host.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    let moved = false;
    const move = (ev) => {
      const x = Math.min(Math.max(0, innerWidth - 60), Math.max(0, ev.clientX - dx));
      const y = Math.min(Math.max(0, innerHeight - 30), Math.max(0, ev.clientY - dy));
      host.style.left = x + "px";
      host.style.top = y + "px";
      host.style.right = "auto";
      moved = true;
    };
    // Capture phase, so nothing on the page can keep these from arriving.
    const up = () => {
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerup", up, true);
      removeEventListener("pointercancel", up, true);
      // A plain click on the title bar has no position to save.
      if (moved) store.set({ ifPos: { left: host.style.left, top: host.style.top } });
    };
    addEventListener("pointermove", move, true);
    addEventListener("pointerup", up, true);
    addEventListener("pointercancel", up, true);
  });

  setInterval(() => {
    if (!open) return;
    // The site can throw away the element the panel was sitting in.
    if (!host.isConnected) place();
    refreshList();
  }, 1000);
  store.get(["ifOpen", "ifPos", "ifMin"]).then((s) => {
    if (s.ifPos && parseFloat(s.ifPos.left) >= 0 && parseFloat(s.ifPos.top) >= 0) {
      Object.assign(host.style, { left: s.ifPos.left, top: s.ifPos.top, right: "auto" });
      clampPos();
    }
    if (s.ifMin) ui.p.classList.add("min");
    setOpen(s.ifOpen !== false);
  });
})();

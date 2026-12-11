// Runs in YouTube's own page (MAIN world), where the player's methods live.
// YouTube knows the frame rate of the stream it is playing (the "@24" in
// Stats for nerds). This reads it for every player on the page (watch page,
// Shorts, hover previews) and writes it on the <video> as data-if-yt-fps,
// which content.js can read from its own world. Nothing leaves the page.
(() => {
  if (window.__instaFrameYtFps) return;
  window.__instaFrameYtFps = true;

  const fpsOf = (p) => {
    // The stream playing now: one video can have 720p at 30 and 720p at 60.
    // During an ad the format list still belongs to the main video, so skip
    // straight to Stats for nerds, which describes what is on screen.
    if (!p.classList.contains("ad-showing")) try {
      const fmt = String((p.getVideoStats && p.getVideoStats().fmt) || "");
      const pr = p.getPlayerResponse && p.getPlayerResponse();
      const f = fmt && pr && pr.streamingData && (pr.streamingData.adaptiveFormats || []).find((x) => String(x.itag) === fmt);
      if (f && f.fps) return Number(f.fps);
    } catch {}
    // Fallback: the text Stats for nerds shows, e.g. "1280x720@60 / 1920x1080@60".
    try {
      const m = /@(\d+(?:\.\d+)?)/.exec((p.getStatsForNerds && p.getStatsForNerds().resolution) || "");
      if (m) return Number(m[1]);
    } catch {}
    return 0;
  };

  const tick = () => {
    for (const v of document.querySelectorAll("video")) {
      const p = v.closest(".html5-video-player");
      const fps = p ? fpsOf(p) : 0;
      const val = fps > 0 && fps <= 240 ? String(fps) : "";
      if ((v.dataset.ifYtFps || "") === val) continue;
      if (val) v.dataset.ifYtFps = val;
      else delete v.dataset.ifYtFps;
    }
  };

  // A new film in the same <video>: drop the old value at once, then read again.
  document.addEventListener("emptied", (e) => { if (e.target && e.target.dataset) delete e.target.dataset.ifYtFps; }, true);
  document.addEventListener("loadedmetadata", tick, true);
  document.addEventListener("playing", tick, true);
  setInterval(tick, 1000);
})();

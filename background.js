// InstaFrame service worker: toggles the panel, runs downloads, and grabs a
// screenshot of the tab when a frame cannot be read straight from the video.

chrome.action.onClicked.addListener((tab) => {
  if (!tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: "toggle" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === "download") {
    if (typeof msg.url !== "string" || !msg.url.startsWith("https://")) {
      sendResponse({ ok: false, error: "not a video link" });
      return;
    }
    chrome.downloads.download(
      { url: msg.url, filename: msg.filename, saveAs: false, conflictAction: "uniquify" },
      (id) => sendResponse(id ? { ok: true } : { ok: false, error: chrome.runtime.lastError?.message })
    );
    return true;
  }
  if (msg.type === "capture") {
    if (!sender.tab) {
      sendResponse({ ok: false, error: "no tab" });
      return;
    }
    chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" }, (dataUrl) => {
      sendResponse(dataUrl ? { ok: true, dataUrl } : { ok: false, error: chrome.runtime.lastError?.message });
    });
    return true;
  }
});

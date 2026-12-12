<div align="center">

<img src="docs/icon.png" width="128" alt="InstaFrame icon">

# InstaFrame

**Frame-by-frame playhead for Instagram, YouTube, X and LinkedIn.**
Scrub, step one frame at a time, grab full-resolution stills, make GIFs and download videos, right in the browser.

[![Latest release](https://img.shields.io/github/v/release/sagarmohansingh02-cloud/instaframe?label=download&color=E1306C)](https://github.com/sagarmohansingh02-cloud/instaframe/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![No dependencies](https://img.shields.io/badge/dependencies-none-success)

[**Download**](https://github.com/sagarmohansingh02-cloud/instaframe/releases/latest) · [Install](#install) · [Features](#features) · [Shortcuts](#keyboard-shortcuts) · [Privacy](PRIVACY.md)

</div>

---

Instagram and X give you no scrub bar, and none of these sites lets you step through a video frame by frame. InstaFrame adds a small floating panel that does, built for editors, motion designers and anyone who studies video as reference.

## Features

| | |
|---|---|
| 🎯 **Smart media picker** | Follows the video you can actually see, or lock onto one. An open post wins over the feed behind it. |
| ⏯ **Playhead** | Play / pause, time to 1/100 s, speed 0.1x to 2x, and a scrub bar Instagram doesn't have. |
| 🎞 **Frame stepping** | Previous / Next move exactly one frame. Shows *Frame 94 of 2218*. On YouTube the frame rate comes straight from the player the moment a video loads; elsewhere it is measured while playing. Handles 23.976, 29.97 and 59.94 (or set it by hand). |
| 🖼 **Frame capture** | Copy the current frame to the clipboard or save it as a PNG, at full video resolution. |
| 🌀 **GIF maker** | Set start and end frames, then copy or save an animated GIF at 320/480/640 px or full size (up to 600 frames). Encoder built in, no libraries. |
| ⬇️ **Download** | Instagram and X: the original MP4 with audio (X at the highest resolution it offers). LinkedIn: the largest MP4. YouTube: copies a ready `yt-dlp` command for a 1080p H.264 MP4. |
| 📺 **YouTube** | Videos, Shorts and hover previews. The panel follows the player into fullscreen. |
| 𝕏 **X** | Feed, posts and replies, on x.com and twitter.com. |
| 💼 **LinkedIn** | Feed and post pages. The frame rate comes from LinkedIn's own file, and frames are read exactly (no screenshots). |

## Install

InstaFrame isn't on the Chrome Web Store yet, so install it in developer mode. It takes under a minute.

1. **[Download the latest `InstaFrame-vX.Y.Z.zip`](https://github.com/sagarmohansingh02-cloud/instaframe/releases/latest)** and unzip it.
2. Open **`chrome://extensions`**.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped **`InstaFrame`** folder.
5. Pin the extension, then reload any open Instagram, YouTube, X or LinkedIn tab.

Works in Chrome, Edge, Brave, Arc and other Chromium browsers.

<details>
<summary><b>Install from source</b></summary>

```bash
git clone https://github.com/sagarmohansingh02-cloud/instaframe.git
```

Then follow steps 2 to 5 above and select the cloned `instaframe` folder. After changing the code, click the reload icon on the extension's card and reload the tab.

</details>

## Usage

Open any Instagram post or reel, YouTube video, X post or LinkedIn post with a video and press **`Alt+Shift+F`** (or click the toolbar icon) to show the panel. Drag it anywhere; it remembers where you left it.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `Alt` + `Shift` + `F` | Show / hide the panel |
| `←` / `→` or `,` / `.` | Step one frame back / forward |
| `Shift` + `←` / `→` or `Shift` + `,` / `.` | Step one second back / forward |
| `Space` or `K` | Play / pause |

These work whenever the panel is open and a video is on screen, even right after you used the panel's menus or scrub bar. While the panel is open they take over from the site's own keys (YouTube's 5-second arrow jumps, Instagram's carousel arrows, X's `K` for the previous post); hide the panel to give them back. They never fire while you're typing in a search, comment or message box.

## How it works

<details>
<summary><b>Instagram download</b></summary>

Instagram plays videos from `blob:` streams, so the page has no link to save. `hook.js` reads the data Instagram loads (`video_versions`) and keeps the real MP4 link for each post, matched by its post or reel code. In a carousel each video keeps its slide number; in the feed a carousel video is matched by its length.

If Download says the link hasn't been caught yet, open the post on its own page or reload, then try again.

</details>

<details>
<summary><b>YouTube download</b></summary>

YouTube streams video in small pieces from links only its player can use (SABR), so a browser extension can't save the whole file. The button copies this command for the video on screen:

```bash
yt-dlp --extractor-args "youtube:player_client=web_embedded" -f "bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/bv*[height<=1080]+ba/b" --merge-output-format mp4 -o "~/Downloads/%(title)s [%(id)s].%(ext)s" "https://www.youtube.com/watch?v=ID"
```

Paste it in a terminal ([install yt-dlp](https://github.com/yt-dlp/yt-dlp#installation)). The result opens in After Effects and Premiere. If it fails with HTTP 403 or finds no formats, update yt-dlp and try again.

</details>

<details>
<summary><b>X download</b></summary>

X streams video in pieces, so the page has no file to save. Every MP4 X offers for a video is listed in the data it loads, and each link carries the video's media id, which is also in the video's poster image. `x-hook.js` keeps the largest MP4 for each id, so Download saves exactly the video on screen at its best resolution. If it says the link isn't caught yet, reload the page or open the post on its own page.

</details>

<details>
<summary><b>LinkedIn frames and download</b></summary>

LinkedIn lists its MP4s (360p to 1080p) on the video itself, and their names carry the frame rate (`mp4-720p-30fp`), so the panel knows the rate before you press play. LinkedIn's player doesn't let other code read its frames, so for Copy Frame and GIFs the panel loads a hidden second copy of the same file, which LinkedIn's video server allows, and reads the exact same frame from it. Nothing of the page ends up in the picture.

</details>

<details>
<summary><b>Frame rate detection</b></summary>

Frame-exact stepping needs the exact frame rate. On YouTube, `yt-fps.js` asks the player which stream it is playing and reads that stream's frame rate (the same number as the "@24" in *Stats for nerds*), so it is right before you press play, at any speed, on watch pages, Shorts and hover previews. During an ad it follows the ad.

YouTube reports whole numbers only, so while the video plays InstaFrame also times the real frames and switches 24 to 23.976 (or 30 to 29.97, 60 to 59.94) when the timing shows an NTSC film. On Instagram the timing is the only source. On LinkedIn the rate comes from the file's name. The panel shows where the rate came from: *from YouTube*, *from LinkedIn*, *detected* or *estimated*.

</details>

<details>
<summary><b>Copying a GIF</b></summary>

Chrome only lets extensions put PNG images on the clipboard. **Copy animated GIF** therefore copies the GIF as an embedded image: apps with rich paste (Google Docs, Gmail, Notion) keep it animated, while apps that only accept files (Figma, Slack) may paste nothing. Use **Save GIF** and drag the file in instead.

</details>

<details>
<summary><b>When a frame can't be read</b></summary>

If the browser blocks reading a frame directly, Copy/Save falls back to a screenshot of the video area, which can include the site's on-screen buttons. Chrome only allows that after the extension has been used on the tab; if the panel asks, press `Alt+Shift+F` twice and try again.

</details>

## Project structure

```
manifest.json    Extension manifest (MV3)
content.js       The floating panel (shadow DOM), playhead, frames, GIF UI
gif.js           Animated GIF encoder: median-cut palette + LZW, no dependencies
hook.js          Instagram only: catches real MP4 links from the page's data
yt-fps.js        YouTube only: reads the playing stream's frame rate from the player
x-hook.js        X only: catches each video's MP4 links from the page's data
background.js    Service worker: toggle, downloads, screenshot fallback
scripts/         package.sh builds the release zip
```

## Releasing

Bump `version` in `manifest.json`, add a line to [CHANGELOG.md](CHANGELOG.md), then tag:

```bash
git tag v1.0.1 && git push origin v1.0.1
```

GitHub Actions builds `InstaFrame-v1.0.1.zip` and attaches it to the release. Build locally with `./scripts/package.sh`.

## Privacy

No analytics, no tracking, no servers. Everything happens in your browser. See [PRIVACY.md](PRIVACY.md).

## Disclaimer

InstaFrame is an independent project and isn't affiliated with Instagram, Meta, YouTube, Google, X or LinkedIn. Download only videos you own or have permission to use, and respect each platform's terms.

## License

[MIT](LICENSE) © Sagarmohan Singh

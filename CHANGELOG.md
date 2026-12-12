# Changelog

## [1.1.0] - 2026-12-12

- **X support** (x.com and twitter.com): the full panel on feed, post and reply videos. Download saves the original MP4 at the highest resolution X offers, matched to the exact video on screen.
- **LinkedIn support**: the full panel on feed and post videos. The frame rate is read from LinkedIn's own file before playback, Download saves the largest MP4, and Copy Frame and GIFs read exact frames through a hidden copy of the file instead of a screenshot.

## [1.0.3] - 2026-12-12

- Arrow keys step frames: `←` / `→` one frame, `Shift` + `←` / `→` one second. `Space` plays and pauses, alongside `,` `.` and `K`.
- While the panel is open these keys win over YouTube's and Instagram's own arrow and space keys.
- Keys keep working after using the panel's speed, frame-rate or media menus or the scrub bar (focus used to stay on the control).
- Space on a focused panel button no longer toggles play twice.

## [1.0.2] - 2026-12-11

- YouTube frame rate now comes from YouTube's own player (the stream actually playing), as soon as the video loads: no need to press play, works at any speed, on Shorts and hover previews, and follows ads.
- NTSC rates (23.976, 29.97, 59.94) are told apart from 24, 30 and 60 by timing the real frames, so frame numbers no longer drift on long videos.
- Frame-rate menu adds 23.976, 29.97 and 59.94.
- The panel says where the rate came from: from YouTube, detected or estimated.

## [1.0.1] - 2026-12-11

- New icon: a film frame with an editor's playhead, on a magenta-to-orange tile.
- Panel accent colour changed from blue to orange to match the icon.

## [1.0.0] - 2026-12-11

First public release.

- Floating playhead panel for Instagram (feed, Reels, posts, carousels) and YouTube (videos, Shorts, hover previews, fullscreen).
- Play / pause, time to 1/100 s, speed 0.1x to 2x, scrub bar.
- Frame-exact stepping with frame counter and frame-rate detection.
- Copy or save the current frame as a full-resolution PNG.
- Animated GIF from a start/end frame range (own encoder, no libraries).
- Instagram: download the original MP4. YouTube: copy a ready `yt-dlp` command.
- Keyboard shortcuts and `Alt+Shift+F` toggle.

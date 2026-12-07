# UnscriptedPIP

UnscriptedPIP puts YouTube videos in floating Chrome windows. Use regular PiP for one video or Multi PiP to watch videos from several tabs at once. The Windows companion adds window opacity, cursor dodge, and always-on-top controls for Multi PiP.

## 🛠️ Set up

You need Chrome and Node.js 22.18 or later. Install the .NET 10 SDK on Windows if you want the companion controls.

1. Clone and build the extension.

   ```powershell
   git clone https://github.com/UnscriptedLogic/ts-chrome-UnscriptedPIP.git
   cd ts-chrome-UnscriptedPIP
   npm ci
   npm run build
   ```

2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select the repository folder. Copy the ID shown on the **UnscriptedPIP** card if you're installing the companion.
3. On Windows, register the companion from the repository folder. Replace the example ID with the one Chrome displays.

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\native\install.ps1 -ExtensionId aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
   ```

4. Start a YouTube video and choose **Open PiP** from the extension popup.

## 🎮 Controls

| What you want to do                               | Where to find it                                                                                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Watch several videos                              | Choose **Add to Multi PiP** from each YouTube tab. Use **Focus** or **Close** beside each player in the popup.                                      |
| Adjust window opacity                             | Use the popup slider or the slider in the floating player. **Full opacity on hover** temporarily brings the player to 100%.                         |
| Move the player aside when the pointer reaches it | Turn on **Dodge cursor**. Hold **Alt** to reach the player controls or resize the window. **Window → Advanced** sets the slide duration and easing. |
| Pause PiP when another Chrome tab plays sound     | Turn on **Pause for other Chrome tabs**. The fade-out and fade-in default to 1,000 ms each, and the delay before resuming defaults to 1,500 ms.     |

If the extension pauses playback, it can resume it automatically. Manually starting playback overrides auto-pause for that interruption. Videos in the same Multi PiP group can play together without triggering auto-pause.

With auto-pause enabled, edit **Audio → Auto-pause exceptions** and select **Save exceptions**. Enter one domain per line. Entries include subdomains, so `itch.io` also covers creator pages. Chrome tab URLs are checked locally to match the list.

With the Windows companion connected, turn on **Misc → Audio visualizer** and choose **Lines** for a spectrum curve or **Squares** for stacked, multicolored equalizer columns. Use **Color mode** to keep the default colors, pick one solid color, or set a gradient from treble on the left to bass on the right. **Sensitivity** adjusts the response in expanded and collapsed PiP. Audio analysis runs locally.

With the Windows companion connected, select **♫ Collapse PiP** in the toolbar popup for regular PiP. For Multi PiP, select **♫** beside the player in the popup or in the floating player itself. Audio keeps playing and long titles scroll. Use the compact controls to play, pause, loop the current video, or switch videos when YouTube has a previous or next video available. Drag the compact player to move it, drag the lower-right corner to resize it, or click the note to restore the video. Regular PiP also has a collapse button in its hover overlay. Hold **Alt** to reach that overlay when cursor dodge is on.

## ⚙️ How it works

The TypeScript extension controls playback in the source tab. Regular PiP uses Chrome's built-in floating player. Multi PiP mirrors the video area of the source tabs into separate extension windows and keeps audio on the source tabs. The C# Windows companion communicates with Chrome through Native Messaging and manages window opacity, positioning, and cursor dodge.

## 🧩 Development

| Location                                                                | Responsibility                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [`src/background/`](src/background/)                                    | Session lifecycle, audio detection, and the Windows companion connection |
| [`src/content/`](src/content/)                                          | Source video controls, fades, and video crop tracking                    |
| [`src/popup/`](src/popup/) and [`src/multi-player/`](src/multi-player/) | Toolbar settings and floating player UI                                  |
| [`src/shared/`](src/shared/)                                            | Settings defaults and message types used across Chrome contexts          |
| [`native/`](native/)                                                    | Windows companion and installer                                          |

Run `npm run build` after editing TypeScript, then reload the extension at `chrome://extensions`. To add a setting, start with [`src/shared/settings.ts`](src/shared/settings.ts) and add the corresponding control in the popup. Update the shared message types when a browser context needs to receive a new value.

```powershell
npm test
npm run format
npm run format:check
dotnet build native/UnscriptedPip.Host.csproj -c Release
```

Close any PiP windows before rebuilding the companion. If you move the repository, load it again in Chrome and rerun the companion installer with the new extension ID.

## Chrome Web Store ZIP

Run `npm ci` once, then run `.\package-extension.bat` to build the current manifest version into `release/UnscriptedPIP-<version>.zip`. Pass `patch`, `minor`, or `major` to write a new version to the manifest after the ZIP is created. For example, `.\package-extension.bat patch` advances `0.2.9` to `0.2.10`.

Upload the ZIP in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole). The Windows companion is installed separately. Use the ID of the Web Store extension when registering the companion for a store installation.

## Limitations

- Multi PiP requires the Windows companion and opens one player per source tab. There is no preset player count. Smooth playback depends on available system resources, and windows can overlap when the monitor fills up.
- Keep the video fully within its source tab's scroll area. The source window can be minimized. Closing or navigating away from a source tab closes its player. On-video controls and overlays may appear in the mirror.
- Auto-pause detects audible, unmuted tabs in the same Chrome profile.

Popup typeface by [Alifinart Studio](https://www.behance.net/alifinart). [Mustica Pro Semi Bold](https://alifinart.gumroad.com/l/mustica-pro-semibold)

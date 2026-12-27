[![Downloads@latest](https://img.shields.io/github/downloads/malek262/streambert-app/latest/total?style=for-the-badge)](https://github.com/malek262/streambert-app/releases/latest)
[![Release Version Badge](https://img.shields.io/github/v/release/malek262/streambert-app?style=for-the-badge)](https://github.com/malek262/streambert-app/releases)
[![Issues Badge](https://img.shields.io/github/issues/malek262/streambert-app?style=for-the-badge)](https://github.com/malek262/streambert-app/issues)
[![Closed Issues Badge](https://img.shields.io/github/issues-closed/malek262/streambert-app?color=%238256d0&style=for-the-badge)](https://github.com/malek262/streambert-app/issues?q=is%3Aissue+is%3Aclosed)<br>

[![GitHub](https://img.shields.io/badge/GitHub-malek262%2Fstreambert-app-181717?style=for-the-badge&logo=github)](https://github.com/malek262/streambert-app)
# Streambert

> **Modified build by Malek-Rsh.** One codebase, two builds: the Electron desktop app
> (Linux) and the Android TV / Google TV app. Both ship from the same release.

Stream movies, series and anime from third-party providers. Save titles to your library, resume episodes and manage subtitles. Linux also supports offline downloads.

![Logo](public/logo.svg)

[Install Streambert](#installation) · [Latest release](https://github.com/malek262/streambert-app/releases/latest) · [Source health](https://github.com/malek262/streambert-app/issues/6)

## Playback and sources

The built-in player puts **15- and 90-second jumps** beside Play. Embedded web players keep their own controls. Title and server pickers stay visible in fullscreen. FaselHD uses the selected season to match episodes and can reuse your season selection for the next episode.

If an Arabic playback link expires, Streambert tries to renew it and resume from your saved position. **Try again** requests a fresh link. If a manual server switch fails, the current stream stays open.

In **Settings → Sources**, choose **Update now** to check the signed Arabic source list. The app normally checks every six hours and keeps the current list if verification fails. The [seven-day GitHub observation](https://github.com/malek262/streambert-app/issues/6) reports homepage and catalogue checks. Results can vary by region and do not guarantee playback. The trial never publishes source changes. [Monitoring and signing guide](docs/provider-health.md).

<details>
<summary>Screenshots</summary>

![Explore new Stuff](screenshots/trending.png)
![Watch TV Series](screenshots/series.png)
![Watch Movies](screenshots/movie.png)
![Watch Anime](screenshots/anime.png)
![Without any Ads or Trackers](screenshots/adblock.png)
![Customize](screenshots/customize-1.png)
![Customize](screenshots/customize-2.png)
![Download Subtitles](screenshots/subs.png)
![Download Everything](screenshots/download.png)
</details>
---
[![Stargazers](https://reporoster.com/stars/dark/malek262/streambert-app)](https://github.com/malek262/streambert-app/stargazers)
---
## Installation

Download the package for your device from [Releases](https://github.com/malek262/streambert-app/releases/latest). Starting with 2.7.6, each release includes `SHA256SUMS` for verifying the downloads. On first launch, enter a free [TMDB API Read Access Token](tmdb-tutorial.md) for catalogue metadata. Streambert also uses [AniList](https://anilist.co/) for anime.

**Android TV / Google TV:** Transfer the signed `streambert-<version>-android.apk` to your TV and open it with a file manager. Allow installation from that file manager if prompted. Use the remote to navigate. Downloads are disabled on TV.

**Linux (x86-64):** Choose the command for the package you downloaded. The built-in downloader works with supported [sources](src/utils/playerSources.mjs). Install [FFmpeg](https://ffmpeg.org/download.html) to combine separate audio tracks or remux transport streams to MP4.

```bash
# Debian / Ubuntu
sudo apt install ./streambert-*-amd64.deb

# Fedora
sudo dnf install ./streambert-*.x86_64.rpm

# Arch Linux (.pacman)
sudo pacman -U streambert-*.pacman

# AppImage
chmod +x streambert-*-x86_64.AppImage
./streambert-*-x86_64.AppImage
```

---


## Building from Source

Use [Node.js](https://nodejs.org/) 22.12 or later and run `npm ci`. Run `npm start` for Electron or `npm run dist:linux` for Linux packages. For Android TV, build the web bundle with `npm run build:tv` before assembling the APK. See the [TV build workflow](.github/workflows/tv-build.yml) for the Android SDK, JDK and Gradle setup.

> [!IMPORTANT]
> If you are building/installing on Arch Linux and encounter errors, you may need these libraries:
> - **libcrypt.so.1 error:** `sudo pacman -S libxcrypt-compat`
> - **http-parser dependency error:** `yay -S http-parser` (from AUR)

## License
This project is open-source software licensed under the GNU General Public License v3.0 [(GPL-3.0)](LICENSE).

Forks may be created but they MUST stay open-sourced.

## Contributing
Everyone is welcome to contribute to this project.
Before contributing please make sure to read the [Contributing Guidelines](CONTRIBUTING.md) and act accordingly.

You can also help translating this app into your language on [weblate](https://hosted.weblate.org/projects/streambert/)!

[![Translation status](https://hosted.weblate.org/widget/streambert/desktop-app/horizontal-auto.svg?sort=percent)](https://hosted.weblate.org/engage/streambert/)

## Privacy Disclaimer
Streambert contacts metadata services, streaming providers and GitHub for releases, source updates and health reports. These services may log requests. The built-in ad and tracker blocker cannot block every request. The scheduled health checks run on GitHub independently of your viewing history.

## Legal Disclaimer

**IMPORTANT: This application is for educational and personal use only.**

- Streambert does not host, store, or distribute any copyrighted content
- All content is sourced from third-party providers and websites
- Users are solely responsible for ensuring they have legal rights to access any content
- The developer does not endorse or encourage copyright infringement
- Users must comply with all applicable laws in their jurisdiction
- Any legal issues should be directed to the actual content providers
- This app functions as a search engine aggregator only
- No copyrighted material is stored on my side

## Legal Notice

This application is provided "as is" for educational purposes. The developer:
- Does not claim ownership of any content
- Does not profit from copyrighted material in any way
- Does not control third-party content providers
- Encourages users to support content creators through legal means

[![RepoStars](https://repostars.dev/api/embed?repo=malek262%2Fstreambert-app&theme=dark)](https://repostars.dev/?repos=malek262%2Fstreambert-app&theme=dark)

<details>
    <summary>Project Structure</summary>

```
Project Root
├── index.html               # renderer entry (CSP meta, Vite module script)
├── index.js                 # Electron main process: windows, sessions, guards
├── preload.js               # contextBridge API for the renderer
├── popout-preload.js        # contextBridge API for the pop-out player window
├── package.json
├── vite.config.js
├── eslint.config.js
├── .prettierrc.json
├── docs
│   └── PRODUCT_ANALYSIS_REPORT.md
├── public
├── screenshots
├── test                     # node --test suites for the pure logic
└── src
    ├── App.jsx              # global state: watch events, progress, navigation
    ├── main.jsx
    ├── i18n.js
    ├── components           # cards, hero, shelves, modals, discover builder
    ├── ipc                  # main-process modules (CommonJS, asar-safe)
    │   ├── arabic*.js       # title-resolved providers + their player
    │   ├── blockStats.js
    │   ├── diagnostics.js   # rotating local log
    │   ├── discordRpc.js
    │   ├── downloads.js
    │   ├── hianime.js
    │   ├── mdblist.js
    │   ├── player.js        # external players, updater, progress/seek queries
    │   ├── playerGuards.js
    │   ├── siteTweaks.js
    │   ├── storage.js       # secure keys + scheduled backups
    │   ├── subtitles.js
    │   ├── userState.js     # atomic mirror of the user's watch data
    │   └── webviewGuard.js  # webview/URL validation + permission denial
    ├── locales              # en, de (+ translation files for other languages)
    ├── pages
    │   ├── DiscoverPage.jsx
    │   ├── DownloadsPage.jsx
    │   ├── HomePage.jsx
    │   ├── LibraryPage.jsx
    │   ├── MoviePage.jsx
    │   ├── PersonPage.jsx
    │   ├── SettingsPage.jsx
    │   └── TVPage.jsx
    ├── styles
    │   ├── global.css
    │   └── fonts
    └── utils                # pure logic (tested) + hooks
        ├── watchEvents.mjs      # single watch-event model
        ├── watchedFilter.mjs    # watched/started filtering
        ├── nextUp.mjs           # next-episode computation
        ├── recommendation.mjs   # taste profile, scoring, MMR
        ├── playerSources.mjs    # source definitions and capabilities
        ├── discovery*.mjs       # discover model and TMDB mapping
        └── …
```

Development commands:

```
npm install
npm test          # unit tests (node --test)
npm run lint      # ESLint (flat config)
npm run format    # Prettier
npm start         # build the renderer and run Electron
```
</details>

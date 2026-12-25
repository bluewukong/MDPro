# MDPro

> **Just Read Markdown.**
>
> The Best Markdown Reader for Developers · Built for the AI Coding Era.

A read-only Markdown reader made for developers in the AI coding era. No editing, no library, no network — double-click a `.md` file, read it, close it. The same window also opens the JSON, YAML, XML, TOML, and INI files that usually sit next to your docs.

English | [简体中文](README.zh-CN.md)

[GitHub](https://github.com/bluewukong/MDPro) · [Gitee mirror](https://gitee.com/bluewukong/MDPro)

[![release](https://img.shields.io/github/v/release/bluewukong/MDPro?label=release&logo=github)](https://github.com/bluewukong/MDPro/releases/latest)
[![Gitee release](https://img.shields.io/badge/Gitee-v0.2.0-C71D23)](https://gitee.com/bluewukong/MDPro/releases)
[![Download installer](https://img.shields.io/badge/Download-x64_setup.exe-24C8DB?logo=windows&logoColor=white)](#install)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS-lightgrey)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)

![MDPro reading view](docs/images/reading.png)

## Why MDPro

In the AI coding era, agents generate Markdown by the thousands — PRDs, design docs, changelogs, architecture notes. Reading them usually means spinning up a heavyweight IDE: cluttered UI, accidental edits, and a long cold start. MDPro does one thing: read. No editing, no library, no network. Double-click a `.md` file and it renders instantly; close it and it's gone.

## Features

- **Tunable typography** — font size 14–22 px, three line heights, three content widths, plus monospace and serif font options
- **Four themes** — system / light / dark / sepia, each hand-tuned with its own color variables
- **Linked outline** — the sidebar table of contents highlights the current section as you scroll, and supports collapsing and jump-to-heading
- **Multi-document tabs** — open several documents in one window; switching tabs is instant (no re-parse) and each tab keeps its own reading position and outline. Reopening the same path reuses the existing tab (including via local `.md` links, which reuse the open tab instead of duplicating it), dropping multiple files opens them all at once, and the tab bar is fully keyboard-navigable (`←` / `→`, `Home` / `End`)
- **Math formulas** — inline `$...$` and block `$$...$$` are rendered with KaTeX, so equations and matrices in technical docs and study notes display correctly; block equations support `\tag{}` numbering, and hovering a block reveals a copy button for the LaTeX source
- **Mermaid diagrams** — ` ```mermaid ` code blocks render flowcharts, sequence diagrams, class diagrams and more, and automatically re-color when you switch themes; click a diagram to zoom it full-screen (pan / scroll-zoom / double-click to reset), and hover to copy the Mermaid source
- **GitHub alerts / callouts** — `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]` render as styled callouts with optional custom titles, tuned for all three themes to match GitHub
- **Enhanced code blocks** — every code block shows line numbers on the left, and its header bar lets you fold/unfold and copy the raw source (without line numbers or fold markers); line numbers and the action bar are hidden when printing
- **Structured config files** — JSON / JSONC / JSONL, YAML, XML (including `.xsd` `.xsl` `.plist` `.xaml` `.csproj` `.props` `.targets` `.nuspec`), TOML, and INI / `.cfg` / `.conf` / `.properties` are pretty-printed and syntax-highlighted, reusing the same line numbers, folding, copy, and search as code blocks; invalid JSON falls back to the raw text with a notice
- **Image preview zoom & pan** — resolves local relative-path images; click an image to open a full-screen preview; scroll to zoom around the cursor (0.25×–8×), drag to pan, double-click to reset, and close with Esc or by clicking the background
- **Full-text search** — `Ctrl+F` searches the whole document, highlights every hit, shows "n / m", and steps through matches with Enter
- **Link hover preview** — hovering a link shows its real destination in the bottom-left corner: relative local paths resolve to absolute paths, while remote URLs and anchors are shown as-is
- **Reload on external change** — when the file is modified elsewhere, MDPro reloads automatically and keeps your reading position; changes made while a tab was in the background are detected when you switch back to it, and if the file is deleted, the current content stays as a read-only snapshot
- **Reading position memory** — remembers scroll offset and active heading per file, and restores them on the next open; can be turned off in Settings → Reading behavior
- **Print / export to PDF** — `Ctrl+P` opens the system print dialog; the print stylesheet is always light and hides all UI chrome
- **File browser** — the sidebar's Files tab walks the current directory level by level, listing subdirectories (hidden ones included) and every viewable file, and can jump back to the open document's folder at any time
- **Recent files** — shared between the start page and the sidebar's Recent tab, with per-item removal
- **Built-in sample document** — the start page includes a sample showcasing callouts, numbered math, zoomable Mermaid diagrams, code blocks, tables, and task lists, so you can evaluate the rendering before opening your own file
- **Secure by default** — no JavaScript from document content ever runs, nothing is uploaded anywhere, and remote images / resources are blocked until you explicitly enable them in settings; external links open in the system browser, and the source file is never modified
- **Cross-platform** — ships a Windows installer and a macOS `.dmg`/`.app`, with the same core reading experience on both platforms

CommonMark plus tables, task lists, footnotes, and YAML front matter are supported. UTF-8 / GBK and other encodings are detected automatically.

## Screenshots

| Full-text search | File browser |
| --- | --- |
| ![Full-text search](docs/images/search.png) | ![File browser](docs/images/files.png) |

| Dark theme | Typography settings |
| --- | --- |
| ![Dark theme](docs/images/dark.png) | ![Typography settings](docs/images/settings.png) |

## Install

Releases are published on both GitHub and Gitee — pick whichever is easier to reach:

| Download | GitHub | Gitee | Description |
| --- | --- | --- | --- |
| `MDPro_0.2.0_x64-setup.exe` | [Download](https://github.com/bluewukong/MDPro/releases/download/v0.2.0/MDPro_0.2.0_x64-setup.exe) | [Download](https://gitee.com/bluewukong/MDPro/releases/download/v0.2.0/MDPro_0.2.0_x64-setup.exe) | NSIS installer; per-user install, registers `.md` `.markdown` `.mdown` `.mkd` `.mkdn` associations, no admin rights required |
| `mdpro.exe` | [Download](https://github.com/bluewukong/MDPro/releases/download/v0.2.0/mdpro.exe) | [Download](https://gitee.com/bluewukong/MDPro/releases/download/v0.2.0/mdpro.exe) | Portable single file; run directly, nothing written to the registry |
| macOS `.dmg` / `.app` | [Latest release](https://github.com/bluewukong/MDPro/releases/latest) | [Releases](https://gitee.com/bluewukong/MDPro/releases) | Grab it from the latest release; unsigned — see the note below to launch it |

The Windows build requires the WebView2 runtime (built into Windows 11 and recent Windows 10). The installer is not code-signed, so SmartScreen may warn about an unknown publisher on first launch. Choose "More info" → "Run anyway".

The macOS build is not signed or notarized, so Gatekeeper blocks the first launch: right-click the app and choose "Open", or go to System Settings → Privacy & Security and click "Open Anyway". After that it runs normally.

## Usage

| Action | Shortcut |
| --- | --- |
| Open file | `Ctrl+O` |
| Full-text search | `Ctrl+F`, `Enter` next / `Shift+Enter` previous |
| Print / export PDF | `Ctrl+P` |
| Settings | `Ctrl+,` |
| Focus mode | `Ctrl+Shift+F` |
| Reset font size | `Ctrl+0` |
| Adjust font size | `Ctrl + mouse wheel` |
| Jump to top / bottom | `Ctrl+Home` / `Ctrl+End` |
| Switch tabs | `←` / `→` while a tab is focused (`Home` / `End` jump to first / last) |
| Close the topmost layer | `Esc` |

Files can also be opened by dragging them into the window, via a command-line argument, or through file association (Markdown extensions). Structured files (JSON, YAML, XML, TOML, INI) open from the Open dialog, the explorer, drag-and-drop, or the command line.

## Build from source

### Requirements

- Windows 10 or later, or macOS 12 or later
- [Node.js](https://nodejs.org/) 20+
- [Rust](https://www.rust-lang.org/tools/install) 1.77+
- Windows: WebView2 runtime; macOS: Xcode Command Line Tools (`xcode-select --install`)

### Commands

```bash
npm install

# Development: Vite HMR plus the Tauri window
npm run tauri dev

# Production build: executable and installer
npm run tauri build
```

Artifacts:

- Windows: `src-tauri/target/release/mdpro.exe` (portable single file), `src-tauri/target/release/bundle/nsis/MDPro_x.y.z_x64-setup.exe` (NSIS installer)
- macOS: `src-tauri/target/release/bundle/macos/MDPro.app`, `src-tauri/target/release/bundle/dmg/MDPro_x.y.z_{arch}.dmg`

Before submitting changes, make sure type checking, tests, and the Rust build pass:

```bash
npx tsc --noEmit
npm test                                   # frontend unit tests (Vitest)
cd src-tauri && cargo test                 # Rust unit tests
```

The `Check` workflow runs the same type check and test suites on Windows and macOS for every push and pull request.

## Project layout

```
src/
  components/     UI components (toolbar, tabs, sidebar, outline, search bar, settings)
  stores/         zustand stores (document, settings, search, ui)
  reader/         worker bridge, reading position, search highlight, print, file watching
  renderer/       Markdown parsing worker and chunking helpers, Mermaid, KaTeX, structured-text formatter and highlighter
  shared/         IPC type definitions and the list of viewable formats
  styles/         global styles and theme variables
src-tauri/
  src/commands/   IPC commands (open, save position, list directory, reload, release asset directory scope)
  src/fs/         document reading, encoding detection, path validation
  src/watcher.rs  file watching built on notify
  src/state.rs    persistence for settings, recent files, and reading positions
doc/              PRD and technical design
docs/images/      screenshots used by the README
```

### Implementation notes

- Markdown is parsed in a Web Worker; long documents are rendered in chunks below a character limit (split at block-level closing tags, so tables and code blocks stay intact) so typing never blocks
- Structured files are formatted and highlighted in the same Worker and emitted as code-block HTML, so line numbers, folding, copying, and search work without extra code paths
- Search indexes the plain text of the rendered DOM and marks matches with the CSS Custom Highlight API, leaving the DOM untouched
- The file watcher watches the parent directory, debounces events, and confirms real changes via `mtime` + `size`; when switching back to a background tab, its saved baseline is compared once so edits made while inactive are not missed
- File I/O and persistence commands run off the main thread; the asset protocol scope is reference-counted per directory and revoked when the last tab in that directory closes
- Position writes are debounced and deduplicated, and `positions.json` is capped at the 200 most recently updated documents

## Data storage

Settings and state live in `%APPDATA%\com.mdpro.reader\` on Windows (or `~/Library/Application Support/com.mdpro.reader/` on macOS):

| File | Contents |
| --- | --- |
| `settings.json` | Theme, typography, and toggle settings |
| `recent.json` | Recent files (up to 20) |
| `positions.json` | Reading position per document (up to 200 most recently updated) |

Delete that folder to restore defaults.

## Known limitations

- Read-only by design; there is no editing capability
- Prebuilt releases cover Windows and macOS; Linux is out of scope for now
- Documents larger than 20 MB are not opened
- The installer is not code-signed

## Documentation

- [Product requirements](doc/PRD.md) (Chinese)
- [Technical design](doc/TECH_DESIGN.md) (Chinese)
- [Performance benchmark](doc/PERF.md)

## Contributing

Issues and pull requests are welcome. Before submitting:

1. Branch off `master`
2. Make sure `npx tsc --noEmit`, `npm test`, and `cargo test` (in `src-tauri`) pass
3. Explain the motivation and how you verified the change in the PR description

For new features, please open an issue first so we can check it against the "read-only, developer-focused, secure-by-default" scope.

## License

[MIT](LICENSE)

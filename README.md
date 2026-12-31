# Kotonoha Trip (言の葉トリップ)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Demo-www.dozingwhale.net-00aaff.svg)](https://www.dozingwhale.net/kotonoha-trip/)

A word-association web app for exploring connected terms through Wikipedia.

![Kotonoha Trip](ogp.png)

## Demo

https://www.dozingwhale.net/kotonoha-trip/

## Features

- **4-axis associations**: Connects Wikipedia terms across Core (white), Related (cyan), Leap (pink), and Field (gold).
- **Japanese & English**: Supports `ja` and `en` Wikipedia with a manual language toggle.
- **Trail & sharing**: Breadcrumb navigation, `?w=...` URL syncing, and a share dialog.
- **No build step**: Plain HTML, CSS, and ES Modules with zero dependencies.

## Controls

| Action | Behavior |
| :--- | :--- |
| Click / tap a surrounding word | Navigate to that word |
| Click the center word | Shuffle related words |
| Long-press a word (mobile) | Preview summary |
| Click a breadcrumb / `Backspace` | Go back to a previous word |
| `Space` | Jump to a random word |
| `/` | Focus the search bar |
| Click the word in the bottom caption | Open the Wikipedia article |

## Project Structure

```text
.
├── index.html
├── style.css
├── ogp.png
├── _headers
├── wrangler.jsonc
├── worker.js
├── .assetsignore
├── LICENSE
└── js/
    ├── config.js   # Shared constants, relation metadata, and JA/EN filters
    ├── i18n.js     # JA/EN UI dictionary and language detection
    ├── wiki.js     # Wikipedia API client, bounded caches, and association selector
    ├── canvas.js   # Canvas constellation renderer, layout solver, and particle effects
    ├── sound.js    # Web Audio pentatonic sound synthesizer
    ├── ui.js       # Breadcrumb FLIP transitions, suggestions, tooltips, and share modal
    └── main.js     # App state, URL sync, and event wiring
```

## Local Development

```bash
git clone https://github.com/npostring/kotonoha-trip.git
cd kotonoha-trip
python3 -m http.server 8000
```

Open `http://localhost:8000` in your browser.

## License & Credits

- **Source Code**: [MIT License](./LICENSE) © 2026 [DOZING WHALE](https://www.dozingwhale.net/)
- **Article Data**: [Wikipedia](https://wikipedia.org/) ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/))
- **Fonts**: Noto Serif JP / Zen Kaku Gothic New (SIL Open Font License 1.1)

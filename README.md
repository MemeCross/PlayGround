# PlayGround

<!-- omgithub:readme:start -->
## 🚀 Build, play, and remix with OMGithub

**Created using [OMGithub.com](https://go.ondev.store/).**

[![OMGithub](https://img.shields.io/badge/OMGithub-Open%20project-orange?style=for-the-badge)](https://go.ondev.store/MemeCross/PlayGround)
[![GitHub](https://img.shields.io/badge/GitHub-Source-181717?logo=github&style=for-the-badge)](https://github.com/MemeCross/PlayGround)

- 🎮 [Open the project](https://go.ondev.store/MemeCross/PlayGround).
- ✨ [Remix this project](https://go.ondev.store/MemeCross/PlayGround?remix=1).
- 💻 [Explore the source](https://github.com/MemeCross/PlayGround).
- 🛠️ [Check build runs](https://github.com/MemeCross/PlayGround/actions).
- 🐛 [Report an issue](https://github.com/MemeCross/PlayGround/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/MemeCross).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
<!-- omgithub:readme:end -->

## City on the Brink — Outbreak vs. Cure

A complete English-language, one-screen asymmetric strategy game. **Outbreak** spreads infection and mutates the pathogen; **Cure** treats the sick, vaccinates the healthy, quarantines districts and races to finish a vaccine. Outbreak wins when citywide infection hits 75%. Cure wins at 100% vaccine or by clearing every infection.

### Play

No build step is needed — it is a static site. Serve the folder with any static server:

```bash
python3 -m http.server 3002
# then open http://localhost:3002
```

Modes: **Pass & Play** (two players, one screen), **Play as Outbreak** (vs. Cure AI), and **Play as Cure** (vs. Outbreak AI).

### Controls

- Click or tap a district on the map, then choose an action.
- Outbreak: `1` Infect · `2` Surge · `3`–`5` mutations.
- Cure: `1` Treat · `2` Vaccinate · `3` Research · `4` Quarantine.
- `E` ends the turn, `?` opens the field manual, `Esc` closes menus.

Rules live in `src/engine.js` (pure, deterministic), the solo opponent in `src/ai.js`, and the browser controller in `src/app.js`.

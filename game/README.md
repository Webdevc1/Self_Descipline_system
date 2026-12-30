# Abyssal System (3D)

The desktop game version of the Abyssal System: a sea-cave lobby with your Warden, quests, dives, the Forge, and (next) the Judge.

## How to use it (Windows)

Just double-click:

| File | What it does |
|---|---|
| `run.bat` | Opens the game. The first time, it sets everything up (installs Node.js if needed, then the game's packages), which takes a few minutes |
| `setup.bat` | Runs the setup on its own (only needed once) |
| `make-installer.bat` | Makes a Windows installer in `release/` that you can give to family |

If a window shows an error, copy it and send it to Claude.

For coding on it: `npm run dev` opens it in your browser at http://localhost:5173 and reloads as the code changes.

Each install keeps its own save, so every family member has their own Warden.

## Two setups

| | Yours | Family |
|---|---|---|
| Open it | `run.bat` | `run-family.bat` |
| Installer | `make-installer.bat` → `release/` | `make-installer-family.bat` → `release-family/` |
| First launch | Your four quests (DSA, project work, workout, content) | Each person types their name and picks their own daily quests from ready-made lists (Study, Work, Fitness, Home, Mind, Creative, Coding) or writes their own |
| Save | its own | its own, separate folder; both can be installed on one PC |

Both setups have **Edit quests** at the bottom of the Quests panel, and both send a Windows reminder at **8 pm** and **10:30 pm** if quests are still open.
Technically it's one codebase: `vite build --mode family` (see `src/core/edition.js`) plus a different app name and ID for the installer.

## What's in this build

- **Lobby:** sea cave, your Warden on a ledge (stand-in model), light shafts, kelp, glowing anemones, marine snow, and something passing outside now and then. Drag to turn your Warden, click them to make them react.
- **HUD:** level, rank and zone, depth with real pressure and temperature, pearls, streak, time left today.
- **Quests:** your four daily quests, same rules as the 2D version (streaks, breaches, penalty quests).
- **Forge:** six armor tiers, one per rank. Forge them with pearls; the stand-in wears each set's colours.
- **Dive:** write the job, pick the time and proof type. When time runs out, the dive is **sealed** until the Judge checks your proof (next build).
- **Breach:** the cave floods red and the System warns you.
- **The Judge:** on a breach he summons you (once, until you accept the sentence). The **Judge** button in the menu calls him any time. A giant stone judge rises out of the dark and speaks your record out loud: what you missed, which prisoner escaped. Then he passes sentence and slams his hammer onto a stone block, with lightning, a flash and thunder. He never turns by himself: left-drag turns him, right-drag moves him, scroll zooms, **Face me** resets. The lobby pauses while court is in session. Code: `src/scene/judge.js` and `src/judge.css`.

## Models

All in `public/models/`:

| File | What |
|---|---|
| `judge_web.glb`, `hammer_web.glb` | The Judge and hammer, compressed, with the jaw cut, glowing eyes and anchors built in (made by the tools in `../tools`) |
| `warden_I.glb` | Tier I Scrapdiver (head turns limited: the helmet is bolted to the collar) |
| `warden_II.glb` | Tier II Reefguard |
| `warden_III.glb` | Tier III Lanternbearer (glowing lure and belt orbs) |
| `warden_IV.glb` | Tier IV Megalodon Plate |
| `warden_V.glb` | Tier V Trenchborn (glowing violet seams) |
| `warden_VI.glb` | Tier VI Leviathan Regalia (glowing serpent eye) |
| `warden_VII.glb` | Tier VII Abyssal Monarch (glowing eyes; secret tier: Rank S and a 100-day streak) |

The armor sets are Tripo models with a Mixamo skeleton; textures were shrunk to WebP and glow maps baked from the brightest pixels.
Until real animation clips exist, the Warden's idle (breathing, weight shift, glances) and the click pose are driven on the skeleton in `src/scene/armorModel.js`.
To swap a set, replace its file with a new export of the same name.

## Project layout

```
src/core/rules.js     depth, streaks, breaches, armor tiers (shared rules)
src/core/store.js     local save, and staying in step with the phone (needs C:\The_5_Seas\quests running)
src/core/crdt.js      merging changes from two devices (same file as quests/page/crdt.js)
src/core/model.js     the save as single changes, and back (same file as quests/page/model.js)
src/scene/lobby.js    the 3D cave, lighting, effects
src/scene/warden.js   stand-in Warden (shown only if a set's model fails to load)
src/scene/armorModel.js  loads the Tripo armor: relaxed pose, idle, victory pose
src/scene/judge.js    the Judge's court (loaded the first time he appears)
src/main.js           HUD, panels, quests, dives, when the Judge is summoned
electron/main.cjs     desktop app shell
```

## Roadmap

1. ~~Lobby, HUD, quests, Forge, dive timer~~
2. Judgment: proof upload, AI check against the job, pass/fail
3. ~~The Judge scene~~, then the punishment roller (the court accepts custom lines: `openCourt({ lines: [...] })`, ready for judging a dive's proof)
4. Cave maze dive scene (your Warden walks it while you work)
5. 3D depth map with the creatures
6. Tripo armor sets with shared animations

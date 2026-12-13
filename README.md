# Abyssal System

A Solo Leveling-style "System" for real life, issued by **Alcom**, warden of the deep ocean.
It's a to-do list, a focus timer, a scheduler and a motivator in one page. Your level is how deep you have dived.

## How it plays

| Thing | What it does |
|---|---|
| **Daily quests** | Posted every day (default: DSA problems, project work, workout, recording/editing). Each quest raises one stat. |
| **Dives** | Focus timer. A dive drains an oxygen ring; finish it and you earn depth. Surface early and the whole dive is lost. Timed quests (unit `min`) count dive minutes automatically. |
| **Side quests** | Scheduled items with a date and an optional time and length. They show on the logbook calendar. |
| **Depth (XP)** | Measured in metres. 250 m per level. |
| **Breach** | Miss any daily by midnight and one of Alcom's prisoners escapes: −200 m, streak reset, and a **penalty quest** the next day. |
| **Penalty quest** | Do one dive of 45+ minutes that day to seal the breach (+50 m), or it runs wild (another −150 m). Three breaches in a row free the Leviathan. |

### Depth rules

```
cleared quest       +quest depth (20–30 m by default)
all dailies cleared +30 m + streak bonus (2 m per streak day, max +30)
dive                +1 m per 4 minutes underwater
side quest done     +15 m
breach              −200 m
penalty sealed      +50 m   |   penalty failed  −150 m
depth never goes below 0
```

### Ranks (ocean zones)

| Rank | Zone | Depth |
|---|---|---|
| E | Sunlight | 0–200 m |
| D | Twilight | 200–1,000 m |
| C | Midnight | 1,000–4,000 m |
| B | Abyssal | 4,000–6,000 m |
| A | Hadal | 6,000–11,000 m |
| S | Leviathan | 11,000 m+ |

### Stats

`STR` Strength, `INT` Intellect, `CRF` Craft, `VOI` Voice: base 10, +1 for each cleared quest of that stat.
`PRS` Pressure: +1 per 30 minutes dived.

## Running it

- **Synced version:** the published Claude artifact. It saves to your Claude account, so phone and laptop see the same quests and the dive timer carries across devices.
- **Local version:** open `index.html` in any browser. With no Claude runtime it falls back to `localStorage`, so data stays in that browser only and is separate from the synced version.

No build step and no dependencies. One HTML file: markup, CSS and vanilla JS.

## The ocean

The left panel is a live canvas, not a picture. Water darkens with depth, and a murk layer hides everything your submersible's lamp doesn't reach. A sonar sweep every 7 seconds briefly outlines what's out there, and eyes reflect your light. Each zone holds one of Alcom's prisoners: the white whale, the Megalodon, a giant squid, a mosasaur, the drowned merfolk, and the Leviathan's eye at the bottom, which opens once you reach the trench. On a breach the escaped prisoner circles your lamp and the panel goes to red emergency lighting. Pressure, water temperature and sunlight readings follow real ocean values (about 1 atm per 10 m). Animation pauses when the panel is off screen and turns off with reduced motion.

## The Judge

Miss your dailies and you are summoned to court. On the first open after a breach, a **[Summons]** window appears. Click **Face the Judge** and a giant 3D judge rises out of the dark. He is a stone-faced warden made in Tripo.

- He **speaks** each line out loud (the browser's built-in voice, pitched down) with subtitles. His jaw moves with the words, his eyes flare and his mouth glows when he shouts. The lines use your real record: how many quests you missed, which ones, and which prisoner escaped.
- He **never turns by himself.** You move him: left-drag turns him, right-drag moves him, scroll zooms. **Face me** turns him back to face you.
- His **hammer** floats beside him and slowly turns on its handle. When he passes sentence, a stone block rises out of the dark, the hammer flips, and the small end of its head slams down on the block: lightning, a white flash, a screen shake and thunder.
- **Accept the sentence** closes court and he won't summon you again for that breach. If you leave early, he summons you again the next time you open the app that day.
- **Summon the Judge** (top right) calls him any time. On a normal day he warns you about unfinished quests; when everything is cleared he grudgingly dismisses you.

Files: `models/judge_web.js` and `models/hammer_web.js` are the GLB models packed as base64, so they also load when `index.html` is opened straight from disk. three.js comes from jsDelivr the first time the court opens, so it needs an internet connection. The judge model has a `JawPivot` node (rotate `x` to open the mouth), `EyeGlowL` / `EyeGlowR` and `MouthGlow` materials (drive `emissiveIntensity`), and `EyeL` / `EyeR` anchors. The hammer has a `Grip` anchor. Add `?courttest` to the URL to turn off the voice and drive the animation frame by frame (used for automated tests).

`tools/` holds the two scripts that turned the Tripo exports into these files (Node, `@gltf-transform` and `sharp`). They fix Tripo's broken tangents, which render the model black in three.js. They also cut the jaw and add the mouth cavity, glowing eyes and anchors, then shrink the textures.

## Design notes

- **Event-sourced:** depth, level, streak, stats and breaches are never stored. `derive()` replays every day since the contract start, so changing a rule recomputes your whole history.
- **Storage adapter:** `dbAdapter` (Claude artifact `db` capability, under the viewer's private `data/users/<id>/` path) or `localAdapter` (`localStorage`). Writes are applied locally first, then queued one per document so rapid clicks collapse into one save.
- **Data model:**
  - `warden`: `since`, `dailies[]`, `activeDive`
  - `days/<YYYY-MM-DD>`: `quests` (that day's snapshot), `manual` progress, `dives`
  - `events/<id>`: `title`, `date`, `time`, `minutes`, `done`
- **Dive timer** stores start time and paused time, not a countdown, so it survives reloads and closed tabs. A dive that finished while the page was closed is logged on the next open, on the day it ended.

## Roadmap

- [ ] Desktop popups: a small helper that shows System windows over other apps and sits in the tray as a timer
- [x] Breach judge: a 3D judge (Tripo model) that shows up on a breach and scolds you
- [ ] A better voice for the Judge (recorded or AI-generated lines instead of the browser's voice)
- [ ] Sound and voice lines for level-up
- [ ] Weekly boss quest (a bigger goal with its own reward)
- [ ] Export and import of the logbook

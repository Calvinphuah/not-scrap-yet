# Not Scrap Yet

[![CI](https://github.com/Calvinphuah/not-scrap-yet/actions/workflows/ci.yml/badge.svg)](https://github.com/Calvinphuah/not-scrap-yet/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

**A bullet-hell roguelike shooter that runs in your browser.** You are a small repair robot that woke up in the scrap pit of a recycling factory. The way out is up: five levels, five bosses, one front gate. Or you can go down instead.

### ▶ Play it now: [not-scrap-yet.calvinphuah.com](https://not-scrap-yet.calvinphuah.com)

Nothing to install. Works with keyboard and mouse, a gamepad, or touch. A refresh or a closed tab never loses your run.

![Title screen](media/title.png)

![A fight on the lava level](media/play.gif)

| Fight                                         | Boss intro                                   |
| --------------------------------------------- | -------------------------------------------- |
| ![A fight on the lava level](media/fight.png) | ![A boss intro card](media/intro.png)        |
| **Boss fight**                                | **Inventory**                                |
| ![A boss fight](media/boss.png)               | ![The inventory screen](media/inventory.png) |

## At a glance

|                          |                                                                       |
| ------------------------ | --------------------------------------------------------------------- |
| **55 guns**              | common to legendary: charge shots, bouncing lasers, a banana launcher |
| **101 items**            | bullet upgrades, pets, gadgets and a few cursed ones                  |
| **101 combos**           | pairs of guns and items that unlock an extra effect                   |
| **10 bosses**            | each with an intro card, shield phases and a last stand               |
| **2 endings**            | out through the gate, or down to the Scrap King                       |
| **0 art or sound files** | every sprite, sound and tune is made in code                          |

## What is in it

### The fight

- **Tight controls**: 8-way movement, mouse aim, a dodge roll that passes through bullets, and a timed reload for bonus damage.
- **Fair bosses**: four of eight guard bosses in a new order every run, then the Warden, who has a second form. Beams, slams and charges show a red warning first. Guard bosses rest less and turn nasty sooner the deeper you meet them, and one of them copies the gun in your hand.
- **Enemies with a job**: bombs that fly at you, thieves that run off with your scrap, medics that heal the others, and now and then a chest that bites (it shudders first, so shoot it).
- **Champions**: from level 2, a big version of a normal enemy guards the deepest room.

### The loot

- **Guns**: charge weapons, laser beams that bounce off walls, a gun that spins up, an anvil remote, and guns that can be held two at a time.
- **Items**: fire, freeze, bombs and splitting shots; pets that fight and fetch; gadgets with cooldowns; cursed items that are strong but come with a catch.
- **Combos and transformations**: the right pair unlocks an extra effect, and three things from one family (fire, ice, sparks, luck, pets or jokes) change the robot's colour and give a small bonus.
- **Shop and chests**: buy, sell and upgrade guns. Chests come in four rarities, and a slot machine pays out scrap, supplies and gun chests.

### The factory

- **A new layout every run**: rooms in several shapes, with holes, lava pools, conveyor belts and ice, depending on the level.
- **Secrets**: most levels hide a small room behind a wall that looks like any other. Watch for hairline cracks and falling dust, then shoot it or set off an EMP. Some levels have a laser vault: roll through the beams to reach its chest.
- **Game rooms**: a claw machine with slippery prizes, a target range, and a 30-second stress test where you only dodge. Play well and you win a chest; losing never costs health.
- **Rare visitors**: a sergeant who dares you to clear a room without a scratch, a tinkerer who rebuilds your gun, and locked-up units to set free.
- **Two endings**: after the Warden there are two lifts. One goes out through the gate. The other goes down, to the Scrapyard and the Scrap King, the first unit ever thrown away.

### Made to be easy to pick up

- **A clear goal**: each boss powers the lift to the next level, and the boss door is marked on the map.
- **Your run is kept**: a refresh or a closed tab brings you back to your level with everything you hold.
- **Collection book**: every gun, item, combo and enemy you have met, kept between runs, with a line on how to beat each enemy.
- **Test room**: press T on the title screen to try any gun, item or combo against any enemy or boss.
- **Your way to play**: keys can be rebound, sound and music have their own volume, and screen shake can be turned down or off.

## Controls

| Action                      | Key                                                                |
| --------------------------- | ------------------------------------------------------------------ |
| Move                        | W A S D                                                            |
| Aim and shoot               | Mouse, left click                                                  |
| Dodge roll                  | Shift                                                              |
| Reload                      | R (click again in the gold zone for a perfect reload)              |
| Open, buy, use              | E                                                                  |
| EMP (clears enemy shots)    | Q                                                                  |
| Gadget / swap gadgets       | Space / X                                                          |
| Next gun                    | F, mouse wheel or 1 to 9                                           |
| Map and teleport            | Tab                                                                |
| Inventory                   | I (point at a gun or item and click Drop to leave it on the floor) |
| Menu: settings, restart run | Esc                                                                |

A controller works too: left stick moves, right stick aims, right trigger shoots, B rolls, A uses, X reloads, Y changes gun, a stick click sets off an EMP, Start opens the menu and Back opens the map. On a phone or tablet, two thumbs and on-screen buttons do the same.

## How it is built

- **TypeScript** in strict mode, with shared types for the data tables, the level and everything that moves.
- **Phaser 3** for rendering and scenes, bundled with **Vite**.
- **No image or sound files**: every sprite is drawn in code onto one texture atlas at start-up, and every sound is made with the Web Audio API. That includes the music: each level has its own tune, and so do the boss fights.
- **Light**: a boss fight costs about 0.15 ms of game logic per step and about 15 draw calls per frame (measured in headless Chromium), and the game steps its drawing down by itself on a slow computer.
- **No third-party requests**: the engine and the fonts ship with the site.
- **Safety**: `public/_headers` sets a content security policy that allows only the site's own files, with no inline scripts. Saved settings stay in the browser's local storage.
- **Checks**: ESLint, Prettier, unit tests (Vitest) for the data tables, the level generator and the save file, and a GitHub Actions workflow that runs all of them plus the build.
- Add `?debug` to the address to expose the game object for testing.

## Run it locally

```bash
npm install
npm run dev
```

Then open the address it prints. `npm run build` makes the finished site in `dist/`.

## Project layout

```
index.html        page shell
src/main.ts       entry: Phaser setup
src/scenes.ts     boot and title screens
src/game.ts       the run: rooms, combat, loot, shop, boss arena logic
src/enemies.ts    enemy and boss behaviour
src/book.ts, src/bookui.ts   the collection book: what is kept, and its screen
src/npcs.ts       the characters you can meet
src/arcade.ts     the game rooms: claw machine, target range, stress test
src/beams.ts      laser beams
src/save.ts       keeping a run across a refresh
src/escape.ts     the ending scene
src/throne.ts     the second ending, below the pit
src/player.ts     movement, guns, items, gadgets
src/gadgets.ts    the Junk Mech, wind-up mice, paper copies
src/bullets.ts    bullet pool and collisions
src/dungeon.ts    level generator
src/ui.ts         HUD, map, inventory, settings, end screens
src/art.ts, src/sprites.ts   pixel art drawn in code
src/res.ts        how finely the game is drawn, and stepping down on slow computers
src/ptext.ts, src/smallfont.ts   crisp pixel text
src/audio.ts      sound effects and music
src/data.ts       guns, items, combos, enemies, story text
src/types.ts      shared types
src/keyboard.ts, src/keys.ts, src/input.ts   keyboard, rebinding, mouse, touch, gamepad
tests/            unit tests
public/           files copied to the site as they are
```

## Scripts

| Command           | What it does                                         |
| ----------------- | ---------------------------------------------------- |
| `npm run dev`     | Start a local server with live reload                |
| `npm run build`   | Type-check, then build the site into `dist/`         |
| `npm run preview` | Serve the built site locally                         |
| `npm test`        | Run the unit tests                                   |
| `npm run lint`    | Run ESLint                                           |
| `npm run format`  | Format the code with Prettier                        |
| `npm run check`   | Type-check, lint, check formatting and run the tests |

## Host it

The build is a plain static site, hosted on Cloudflare and redeployed from this repository. To host your own copy on Cloudflare (Workers or Pages), connect the repository and use:

- Build command: `npm run build`
- Build output directory: `dist`

## Licence

[MIT](LICENSE) © Calvin Phuah.

The game bundles [Phaser](https://phaser.io) (MIT), the [Tiny5](https://fonts.google.com/specimen/Tiny5) font for the logos, and letters from [Galmuri11 Bold](https://github.com/quiple/galmuri) for the small text (both SIL Open Font License, see `licenses/`).

# Not Scrap Yet

A top-down roguelike shooter that runs in the browser. You are a small repair robot that woke up in the scrap pit of a recycling factory. The way out is up: five levels, five bosses, one front gate.

**Play it: [not-scrap-yet.calvinphuah.com](https://not-scrap-yet.calvinphuah.com)**

![Title screen](media/title.png)

## Play

```bash
npm install
npm run dev
```

Then open the address it prints. `npm run build` makes the finished site in `dist/`.

## Features

- **Tight controls**: 8-way movement, mouse aim, a dodge roll that passes through bullets, and a timed reload for bonus damage.
- **Random levels**: rooms in several shapes, with holes, lava pools, conveyor belts and ice, depending on the level. Most levels hide a small room behind a bricked-up doorway (shoot the bricks), and some have a laser vault: roll through the beams to reach its chest.
- **Nine bosses**: four of seven guard bosses in a new order every run, then the Warden, who has a second form, and the Scrap King below the pit. Every boss has shield phases, a stun window and a last stand. One of them copies the gun in your hand. Each gets an intro card and its own entrance, and the guard bosses rest less and turn nasty sooner the deeper you meet them. From level 2, each level also has a champion: a big version of a normal enemy that guards the deepest room.
- **Guns**: 48, from common to legendary, including charge weapons, laser beams that bounce off walls, a gun that spins up, a banana launcher, an anvil remote, and guns that can be held two at a time.
- **Items**: bullet upgrades (fire, freeze, bombs, splitting shots and more), pets that fight and fetch, gadgets with cooldowns, and a few cursed items that are strong but come with a catch.
- **Combos**: 93 pairings of guns and items that unlock extra effects.
- **Transformations**: hold three things from one family (fire, ice, sparks, luck, pets or jokes) and the robot changes colour and gets a small bonus.
- **Test room**: press T on the title screen to take any gun, item or combo and call in any enemy or boss. Nothing you do there is saved.
- **Collection book**: every gun, item, combo and enemy you have come across, kept between runs. Enemies come with a line on how to beat them.
- **Rare visitors**: a sergeant who dares you to clear a room without a scratch, a tinkerer who rebuilds your gun, and locked-up units to set free. Most levels have none, and each shows up at most once in a run.
- **Game rooms**: a claw machine with slippery prizes, a target range (one range gun, no reloading, from behind the line), and a 30-second stress test where you only dodge. Play well and you win a chest; losing never costs health.
- **Enemies with a job**: bombs that fly at you, thieves that run off with your scrap, medics that heal the others, and now and then a chest that bites.
- **A clear goal**: climb five levels. Each boss powers the lift to the next one, the boss door is marked, and the last lift leads out of the front gate to a short escape scene.
- **Two endings**: after the Warden there are two lifts. One goes out through the gate. The other goes down. Below the pit is the Scrapyard and the Scrap King, the first unit ever thrown away. Beat him and the units he kept wake up.
- **Shop**: buy, sell and upgrade guns. Chests come in four rarities, and a slot machine pays out scrap, supplies and gun chests.
- **Input**: keyboard and mouse, gamepad, or touch. Keys can be rebound.
- **Your run is kept**: a refresh or a closed tab brings you back to your level with everything you hold. Only dying, winning or Restart run in the menu starts over.

| Fight                                         | Boss                            | Inventory                                    |
| --------------------------------------------- | ------------------------------- | -------------------------------------------- |
| ![A fight on the lava level](media/fight.png) | ![A boss fight](media/boss.png) | ![The inventory screen](media/inventory.png) |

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

## How it is built

- **TypeScript** in strict mode, with shared types for the data tables, the level and everything that moves.
- **Phaser 3** for rendering and scenes, bundled with **Vite**.
- **No image or sound files**: every sprite is drawn in code onto one texture atlas at start-up, and every sound is made with the Web Audio API. That includes the music: each level has its own tune, and so do the boss fights.
- **No third-party requests**: the engine and the fonts ship with the site.
- **Safety**: `public/_headers` sets a content security policy for Cloudflare Pages that allows only the site's own files, with no inline scripts. Saved settings stay in the browser's local storage.
- **Checks**: ESLint, Prettier, unit tests (Vitest) for the data tables and the level generator, and a GitHub Actions workflow that runs all of them plus the build.
- Game logic takes about 0.4 ms per frame in a busy boss fight (measured in headless Chromium), so it has plenty of room at 60 frames a second.
- Add `?debug` to the address to expose the game object for testing.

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

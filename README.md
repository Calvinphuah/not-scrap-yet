# Not Scrap Yet

A top-down roguelike shooter that runs in the browser. You are a small repair robot that woke up in the scrap pit of a recycling factory. The way out is up: five levels, five bosses, one front gate.

![Title screen](media/title.png)

## Play

Open `index.html` from any static web server, or host the folder on any static host (see "Host it" below). There is nothing to build or install.

## Features

- **Tight controls**: 8-way movement, mouse aim, a dodge roll that passes through bullets, and a timed reload for bonus damage.
- **Random levels**: rooms in several shapes, with holes, lava pools, conveyor belts and ice, depending on the level.
- **Six bosses**: four of five guard bosses in a new order every run, then the Warden, who has a second form. Every boss has shield phases, a stun window and a last stand.
- **Guns**: more than 30, from common to legendary, including charge weapons and guns that can be held two at a time.
- **Items**: bullet upgrades (fire, freeze, bombs, splitting shots and more), pets that fight and fetch, and gadgets with cooldowns.
- **Combos**: 36 pairings of guns and items that unlock extra effects.
- **Shop**: buy, sell and upgrade guns. Chests come in four rarities.
- **Input**: keyboard and mouse, gamepad, or touch. Keys can be rebound.

| Fight | Boss | Inventory |
| --- | --- | --- |
| ![A fight on the lava level](media/fight.png) | ![A boss fight](media/boss.png) | ![The inventory screen](media/inventory.png) |

## Controls

| Action | Key |
| --- | --- |
| Move | W A S D |
| Aim and shoot | Mouse, left click |
| Dodge roll | Shift |
| Reload | R (click again in the gold zone for a perfect reload) |
| Open, buy, use | E |
| EMP (clears enemy shots) | Q |
| Gadget / swap gadgets | Space / X |
| Next gun | F, mouse wheel or 1 to 9 |
| Map and teleport | Tab |
| Inventory and settings | I |

## How it is built

- **Phaser 3** for rendering and scenes, loaded from a CDN.
- **Plain ES modules**, no bundler and no build step.
- **No image or sound files**: every sprite is drawn in code onto one texture atlas at start-up, and every sound is made with the Web Audio API.
- **Safety**: the engine script is pinned with an integrity hash, the only network requests are for the engine and one font (jsDelivr and Google Fonts), and `_headers` sets a content security policy for Cloudflare Pages. Saved settings stay in the browser's local storage.
- Add `?debug` to the address to expose the game object for testing.
- Game logic takes about 0.4 ms per frame in a busy boss fight (measured in headless Chromium), so it has plenty of room at 60 frames a second.

```
index.html      page shell and keyboard capture
src/main.js     Phaser setup
src/scenes.js   boot and title screens
src/game.js     the run: rooms, combat, loot, shop, bosses' arena logic
src/enemies.js  enemy and boss behaviour
src/player.js   movement, guns, items, gadgets
src/bullets.js  bullet pool and collisions
src/dungeon.js  level generator
src/ui.js       HUD, map, inventory, settings, end screens
src/art.js, src/sprites.js   pixel art drawn in code
src/audio.js    sound effects and music
src/data.js     guns, items, combos, enemies, story text
```

## Run it locally

Any static server works. For example:

```bash
npx serve .
```

Then open the address it prints.

## Host it

The folder is a plain static site. On Cloudflare Pages: create a Pages project, choose "Upload assets", and upload this folder (`index.html`, `src/`, `cover.png`, `_headers`).

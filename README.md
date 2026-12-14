# One Dragon, Three Games

Interactive companion to the LinkedIn post "You could make a great dragon game with no combat at all" (the three questions: who you design for, what about being a dragon appeals to them, what they actually do).

Open `index.html` in a browser. No build step, works straight off disk. Same theme as `../InteractiveMGM/blog-posts` (navy band over parchment, gold accents, Montserrat + Jost), but self-contained: nothing here loads from other folders.

## What is on the page

Three playable toy games side by side. Each runs on autopilot until it is clicked; then the mouse steers (or WASD / arrows) and the button (or Space) acts. Esc or a click outside hands it back to the autopilot. Each has a meter for its fantasy and a checkbox that adds a mechanic working against that fantasy.

| Game | Fantasy | What the player does | Meter | Anti-mechanic |
| --- | --- | --- | --- | --- |
| Freedom | soar over mountains | dive for speed, climb to spend it, ride thermals, skim ridges, burst clouds. No combat | Wonder | stamina bar that forces landings |
| Power | destroy entire armies | burn marching formations with a fire cone; archers sting | Might (kills per second) | 10× soldier health |
| Treasure | a lair full of treasures | collect eight kinds of treasure from five places (crown and goblet in the castle, gems in the mine, a pearl in the lake, a golden egg in a nest, an old sword in the ruins), carry up to 3 home (they slow you) to fill the display around the lair, chase off thieves | Hoard pride (kinds collected) | every treasure sells for gold |

Below them, the boss story from the post: the orc's pet dragon, a side view with the player camera's view cone and a "player's screen" inset. "Original: hover overhead" keeps it above the party (about 24% on screen during the fight); "Fix: fly in front, strafe, land" keeps it in view (about 84%).

## Files

- `index.html`, `dragons.css`: page and layout.
- `dragons.js`: all four interactives. Tuning lives in `FREE`, `POW`, `TR` and `BO` at the top of each section. `window.DRAGONS.step(seconds)` advances the clock by hand (for headless checks or recording GIFs).
- `img/`: 16×24 pixel sprites copied from `C:\Projects\Kytara\Prototypes\sprites\png` (dragon, hero used as soldiers, thieves and the orc via tinting, corpse_hero, den, wall, tree, taiga; chest and fire are unused). Treasure icons are drawn in code (`drawItem`) and `dragon-portrait.jpg` (from `sprites\portraits-ai\dragon.jpg`, resized to 512px).

The games and their numbers are this page's own toy models.

## Shareable clips

`clips/` (not in git, so the Pages repo stays small) holds recordings of the page: `gif/`, `webm/` and `mp4/` versions of each clip. Use the MP4s for LinkedIn, which plays video but not animated GIFs.

- `freedom`, `power`, `treasure`: each game on autopilot.
- `three-games`: the three games side by side.
- `freedom-vs-stamina`, `power-vs-sponge-soldiers`, `treasure-vs-sell-for-gold`: each card with its meter; the anti-mechanic switches on 6 seconds in.
- `boss-hover-overhead`, `boss-fix-fly-in-front`: one full boss encounter in each fight phase.

They were recorded by stepping `DRAGONS.tick()` frame by frame in headless Chrome and encoding with ffmpeg.

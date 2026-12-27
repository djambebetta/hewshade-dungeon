# HEWSHADE

[![make.fun · best-dungeon-crawler-game-20261226-1200](https://make.fun/badge/best-dungeon-crawler-game-20261226-1200.svg)](https://make.fun/bounty/best-dungeon-crawler-game-20261226-1200?utm_source=github&utm_medium=readme&utm_campaign=best-dungeon-crawler-game-20261226-1200)
[![rank](https://make.fun/badge/best-dungeon-crawler-game-20261226-1200/djambebetta/hewshade-dungeon/rank.svg)](https://make.fun/bounty/best-dungeon-crawler-game-20261226-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-dungeon-crawler-game-20261226-1200)
[![reward](https://make.fun/badge/best-dungeon-crawler-game-20261226-1200/djambebetta/hewshade-dungeon/reward.svg)](https://make.fun/bounty/best-dungeon-crawler-game-20261226-1200?utm_source=github&utm_medium=readme&utm_campaign=best-dungeon-crawler-game-20261226-1200)

HEWSHADE is an original top-down dungeon crawler: throw your lantern past the beast, then cut the shadow it casts. Below the drowned abbey of Orrow, the monks learned to keep a life outside its body. They hid each beast's life in its shadow, and the bodies turned to horn, clay and salt. Then the last lamplighter let the great light go out. You are the Hewer, a shade-reaper with a billhook and one iron lantern, going down nine seeded floors to relight it.

A monster's body is its armour; its shadow is its flesh. Throw the lantern past a monster so its shadow falls toward you, then cut the shadow.

- **SEVERED:** cut a shadow while its beast is winding up (the red marks on the floor) and the cut deals double and cancels the attack.
- **Second lights:** wall braziers burn in every room of the first eight floors, so beasts near them throw a second shadow. It takes half damage, but you can cut it with the lantern still in your hand.
- **Gear:** three blades (Billhook, Harrow, Nailspear) and three tempers that act on the shadow you cut: *Tidewrought* reaches further, *Thirsting* feeds the lantern, *Ember* keeps burning.
- **Lenses:** *Long Glass* stretches shadows, *Cinder Glass* stuns where the lantern lands, *Moon Glass* halves the burn.
- **Satchel:** press `I` for your blade, lens, charm, finds and stats, and a six-cell bag that compares each blade with the one in hand. The world waits while it is open.
- **Tallow and the market:** a beast felled by a blow to the body leaves 2 tallow, one felled through its shadow 4, and 4 more if you ever SEVERED it. Every floor has a Chandler's stall where `E` buys blades, lenses, a charm and small finds, dearer the deeper you go.
- **Nine floors:** the Tallow Cellars, the Kiln Galleries, the Drowned Stair, the Salt Cloister, the Wax Market, the Copper Undercroft, the Bone Orchard, the Black Foundry and the Unlit Nave, each with its own stone, beasts and seven to ten rooms. The line under the floor's name says what comes next: find the key, open the vault, break the crowned warden, take the stairs. Light under a door shows the shadows of what waits behind it.
- **The Unlit Abbot**, on the ninth floor: he slams, and his own lamp swings his shadow round the nave. At half health his crown catches fire, he calls two Gnarls, hangs a second lamp and tolls six spokes of fire across the floor.

## Controls

- `WASD` / Arrow keys: move
- Mouse: aim
- `J` / `1` / click: swing the billhook
- `Q` / `2`: throw the lantern
- `3`: charm
- `4`: drink
- `Space`: dodge
- `E`: use / interact / buy at the stall (with nothing in reach: throw or recall the lantern)
- `M`: atlas (map)
- `I`: satchel (`1`-`6` or click to wear a piece, `I` to close)
- `R`: restart
- `Enter`: confirm

## Run locally

Requires Node.js 22 or later. No npm dependencies and no network requests: every asset is drawn in the browser.

```sh
node serve.ts
# open http://localhost:8080  (the screenshot queries are in shots.json, for example ?shot=1&seed=13)
```

Build the dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Screenshots

`screenshots/` holds four frames of the game itself: the cover, a fight on floor 6 (`1-cover.jpg`), a five-shadow chain on floor 3 (`2-chain.jpg`), the Chandler's stall on floor 5 (`3-market.jpg`) and the Abbot's second phase on floor 9 (`4-boss.jpg`).

They are honest play, though not a person's: a scripted player starts each seed at the title page and goes down using only key presses and an aim point. It reacts at about human speed (it answers an attack half a second after the mark appears, and drinks when 40% of its health is left), so it gets hurt. We looked through the delves of seeds 1 to 30 and picked the ticks. No health, loot, map, tally or beast is set by hand, and the images are not edited.

```sh
node scripts/ruleTest.mjs      # the rules, and a replay of every shot from its presses alone (plain Node)
node scripts/findMoments.mjs   # look through more seeds for good ticks (plain Node)
node scripts/captureShots.mjs  # take the screenshots (needs Playwright and Chromium)
```

## Source layout

`game/src/` splits the game into files with one job each: `floorGenerator.js`, `heroMovement.js`, `monsterBehaviour.js`, `lanternLight.js`, `shadowCutting.js`, `runRules.js`, `gearEffects.js`, `marketStall.js`, `floorObjective.js`, `inputIntent.js`, and the painters (`roomPainter.js`, `creaturePainter.js`, `lightAndShadowPainter.js`, `hudPainter.js`), plus `floorVignettes.js`, the scripted player behind the screenshots.

## License

MIT. See [LICENSE](LICENSE).

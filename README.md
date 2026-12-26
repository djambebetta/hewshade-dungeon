# HEWSHADE

[![make.fun · best-dungeon-crawler-game-20261226-1200](https://make.fun/badge/best-dungeon-crawler-game-20261226-1200.svg)](https://make.fun/bounty/best-dungeon-crawler-game-20261226-1200?utm_source=github&utm_medium=readme&utm_campaign=best-dungeon-crawler-game-20261226-1200)
[![rank](https://make.fun/badge/best-dungeon-crawler-game-20261226-1200/djambebetta/hewshade-dungeon/rank.svg)](https://make.fun/bounty/best-dungeon-crawler-game-20261226-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-dungeon-crawler-game-20261226-1200)
[![reward](https://make.fun/badge/best-dungeon-crawler-game-20261226-1200/djambebetta/hewshade-dungeon/reward.svg)](https://make.fun/bounty/best-dungeon-crawler-game-20261226-1200?utm_source=github&utm_medium=readme&utm_campaign=best-dungeon-crawler-game-20261226-1200)

HEWSHADE is an original top-down dungeon crawler: throw your lantern past the beast, then cut the shadow it casts. Below the drowned abbey of Orrow, the monks learned to keep a life outside its body. They hid each beast's life in its shadow, and the bodies turned to horn, clay and salt. Then the last lamplighter let the great light go out. You are the Hewer, a shade-reaper with a billhook and one iron lantern, going down four seeded floors to relight it.

A monster's body is its armour; its shadow is its flesh. Throw the lantern past a monster so its shadow falls toward you, then cut the shadow. Each floor has its own monsters, a warden guards every stair, and the final boss, the Unlit Abbot, takes full damage only when you use the lantern throw.

## Controls

- `WASD` / Arrow keys: move
- Mouse: aim
- `J` / `1` / click: swing the billhook
- `Q` / `2`: throw the lantern
- `3`: charm
- `4`: drink
- `Space`: dodge
- `E`: use / interact
- `M`: atlas (map)
- `R`: restart
- `Enter`: confirm

## Run locally

Requires Node.js 22 or later. No npm dependencies and no network requests: every asset is drawn in the browser.

```sh
node serve.ts
# open http://localhost:8080  (?shot=1&seed=101 ... ?shot=4&seed=404 stage the four screenshot scenes)
```

Build the dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Screenshots

`screenshots/` holds four shots of the game itself: the cover, gear, the explored map, and a delve.

## Source layout

`game/src/` splits the game into files with one job each: `floorGenerator.js`, `heroMovement.js`, `monsterBehaviour.js`, `lanternLight.js`, `shadowCutting.js`, `runRules.js`, `gearEffects.js`, `inputIntent.js`, and the painters (`roomPainter.js`, `creaturePainter.js`, `lightAndShadowPainter.js`, `hudPainter.js`), plus `floorVignettes.js` for the staged screenshot scenes.

## License

MIT. See [LICENSE](LICENSE).

// Checks the rules of HEWSHADE in plain Node: no browser, no packages. Run: node scripts/ruleTest.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameDir = fileURLToPath(new URL('../game/', import.meta.url));
const load = (name) => import(new URL(`../game/src/${name}.js`, import.meta.url));
const { castShadow, gapTo, shadowPoint } = await load('shadowCutting');
const { lanternAsLight, newLantern, throwLantern, stepLantern, throwPoint } = await load('lanternLight');
const { GEAR, swingBlade } = await load('gearEffects');
const { MONSTERS, spawnMonster } = await load('monsterBehaviour');
const { FLOORS, digFloor, floorFaults, pillarSquares, roomBlocks, seededRandom } = await load('floorGenerator');
const { newHero } = await load('heroMovement');
const { beginRun, enterRoom, stepRun, dropLoot, lightsOf, shadowsOf } = await load('runRules');
const { stageScene } = await load('floorVignettes');

const FILES = ['main', 'shadowCutting', 'lanternLight', 'gearEffects', 'monsterBehaviour', 'floorGenerator', 'heroMovement',
  'runRules', 'roomPainter', 'creaturePainter', 'lightAndShadowPainter', 'hudPainter', 'inputIntent', 'floorVignettes'].map((name) => `${name}.js`);
const MAX_BYTES = 120_000;
const TICK = 1 / 60;
const openRoom = (x, y) => x < 80 || x > 1200 || y < 160 || y > 720;
const idle = { moveX: 0, moveY: 0 };

let failures = 0;
function check(name, test) {
  try {
    console.log(`PASS  ${name}: ${test()}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}
function must(fact, reason) {
  if (!fact) throw new Error(reason);
}
function aim(hero, x, y) {
  const d = Math.hypot(x - hero.x, y - hero.y);
  hero.aimX = (x - hero.x) / d;
  hero.aimY = (y - hero.y) / d;
}
const shadowsFrom = (light, monsters, blocks) => monsters.map((m) => castShadow(light, m, blocks)).filter(Boolean);

check('1. a carried lantern never exposes a shadow', () => {
  const rand = seededRandom(1);
  const kinds = Object.keys(MONSTERS);
  const blades = Object.keys(GEAR).filter((id) => GEAR[id].slot === 'blade');
  let shadowCuts = 0;
  let bodyHits = 0;
  let cast = 0;
  for (let i = 0; i < 20_000; i += 1) {
    const hero = newHero(120 + rand() * 1040, 200 + rand() * 480);
    const angle = rand() * Math.PI * 2;
    const gap = 30 + rand() * 260;
    const monster = spawnMonster(kinds[i % kinds.length], hero.x + Math.cos(angle) * gap, hero.y + Math.sin(angle) * gap, FLOORS[0]);
    const swing = angle + (rand() - 0.5) * 1.6;
    hero.aimX = Math.cos(swing);
    hero.aimY = Math.sin(swing);
    const shadows = shadowsFrom(lanternAsLight(newLantern(hero)), [monster], openRoom);
    cast += shadows.length;
    const blade = blades[i % blades.length];
    for (const hit of swingBlade(blade, hero, [monster], shadows)) {
      if (hit.kind === 'shadow') shadowCuts += 1;
      else {
        bodyHits += 1;
        must(hit.damage === (monster.armoured ? 0 : Math.round(GEAR[blade].damage / 3)), `a body hit dealt ${hit.damage}`);
      }
    }
  }
  must(shadowCuts === 0, `${shadowCuts} shadows were cut`);
  must(bodyHits > 1000 && cast > 10_000, 'the strikes did not really test anything');
  return `20,000 strikes, ${cast} shadows cast, 0 cut, ${bodyHits} body hits at one third or less`;
});

check('2. a lantern thrown behind a Gnarl exposes its shadow for 24', () => {
  const hero = newHero(500, 560);
  const gnarl = spawnMonster('gnarl', 690, 400, FLOORS[0]);
  const lantern = newLantern(hero);
  aim(hero, 545, 486);
  must(swingBlade('billhook', hero, [gnarl], shadowsFrom(lanternAsLight(lantern), [gnarl], openRoom)).length === 0, 'the swing must miss before the throw');
  throwLantern(lantern, hero, 838, 312, openRoom);
  for (let i = 0; i < 60; i += 1) stepLantern(lantern, hero, TICK, 1);
  must(lantern.state === 'planted', 'the lantern never landed');
  const hits = swingBlade('billhook', hero, [gnarl], shadowsFrom(lanternAsLight(lantern), [gnarl], openRoom));
  must(hits.length === 1 && hits[0].kind === 'shadow' && hits[0].damage === 24, `got ${hits.map((h) => `${h.kind} ${h.damage}`)}`);
  return `24 damage from ${Math.round(Math.hypot(gnarl.x - hero.x, gnarl.y - hero.y))} px away, blade reach ${GEAR.billhook.reach}`;
});

const shotSeed = (number) => 101 * number; // the seeds in shots.json
const cutsIn = (run) => run.fx.filter((effect) => effect.kind === 'cut');

check('3. shot 2: the Harrow chains through five shadows, the Billhook cuts one', () => {
  const run = stageScene(2, shotSeed(2));
  const cuts = cutsIn(run);
  must(cuts.length === 5, `the Harrow cut ${cuts.length}`);
  must(run.banner?.lines[0] === 'ONE CUT, FIVE SHADOWS', `the headline is ${run.banner?.lines}`);
  const billhook = swingBlade('billhook', run.hero, run.monsters, shadowsOf(run)).filter((hit) => hit.kind === 'shadow').length;
  must(billhook === 1, `the Billhook cut ${billhook}`);
  return `Harrow 5 (${cuts.filter((cut) => cut.chained).length} by chain), Billhook 1`;
});

check('4. 50 seeds x 4 floors: connected, key reachable, stairs reachable', () => {
  let rooms = 0;
  for (let seed = 1; seed <= 50; seed += 1) {
    for (let index = 0; index < 4; index += 1) {
      const floor = digFloor(seed, index);
      const where = `seed ${seed} floor ${index + 1}`;
      // This walk is written apart from the game's own check, so the two can disagree.
      const walk = (haveKey) => {
        const reached = [floor.entryRoom];
        for (const id of reached) for (const door of floor.rooms[id].doors) if ((haveKey || !door.locked) && !reached.includes(door.to)) reached.push(door.to);
        return reached;
      };
      must(floorFaults(floor).length === 0, `${where}: ${floorFaults(floor)}`);
      must(floor.rooms.length === FLOORS[index].rooms, `${where} has ${floor.rooms.length} rooms`);
      must(walk(true).length === floor.rooms.length, `${where} is not connected`);
      must(walk(false).includes(floor.stairsRoom), `${where}: stairs or boss out of reach`);
      if (index < 3) {
        must(walk(false).includes(floor.keyRoom), `${where}: key out of reach`);
        must(!walk(false).includes(floor.vaultRoom), `${where}: the vault is not locked`);
      }
      rooms += floor.rooms.length;
    }
  }
  return `200 floors, ${rooms} rooms`;
});

check('5. source under 120,000 bytes, 14 files, imported in directive order', () => {
  const all = [];
  const visit = (dir) => readdirSync(dir).forEach((name) => (statSync(join(dir, name)).isDirectory() ? visit(join(dir, name)) : all.push(join(dir, name))));
  visit(gameDir);
  const total = all.reduce((sum, path) => sum + statSync(path).size, 0);
  must(total < MAX_BYTES, `${total} bytes`);
  const names = all.map((path) => relative(gameDir, path)).sort();
  must(names.join() === ['index.html', ...FILES.map((f) => `src/${f}`)].sort().join(), `unexpected files: ${names}`);
  const importsOf = (file) => [...readFileSync(join(gameDir, 'src', file), 'utf8').matchAll(/^import (?:[^'\n]* from )?'\.\/([^']+)';/gm)].map((m) => m[1]);
  must(importsOf('main.js').join() === FILES.slice(1).join(), `main.js imports ${importsOf('main.js')}`);
  FILES.slice(1).forEach((file, i) => {
    for (const other of importsOf(file)) must(FILES.slice(1, i + 1).includes(other), `${file} imports ${other}, which is not above it`);
  });
  return `${total.toLocaleString('en-US')} bytes in ${all.length} files`;
});

check('6. every beast starts on open floor and in full number', () => {
  let beasts = 0;
  for (let seed = 1; seed <= 100; seed += 1) {
    for (let index = 0; index < 4; index += 1) {
      const run = beginRun(seed, index);
      for (const room of run.floor.rooms.filter((r) => r.roster.length > 0)) {
        enterRoom(run, room.id, room.doors[0].side);
        must(run.monsters.length === room.roster.length, `seed ${seed}: ${run.monsters.length} of ${room.roster.length} beasts`);
        for (const m of run.monsters) must(!roomBlocks(room)(m.x, m.y), `seed ${seed}: a ${m.kind} stands in stone (${pillarSquares(room).length} pillars)`);
        beasts += run.monsters.length;
      }
    }
  }
  return `${beasts} beasts placed`;
});

check('7. the run itself: throw, cut, clear, key, stairs, death', () => {
  const run = beginRun(9);
  run.state = 'play';
  const fight = run.floor.rooms.find((room) => room.kind === 'skirmish');
  fight.template = 'open';
  enterRoom(run, fight.id);
  const gnarl = spawnMonster('gnarl', 690, 400, FLOORS[0]);
  gnarl.wait = 99;
  run.monsters = [gnarl];
  Object.assign(run.hero, { x: 500, y: 560 });
  stepRun(run, { ...idle, lantern: true, aim: { x: 838, y: 312 } }, TICK);
  const act = (ticks, intent = {}) => { for (let i = 0; i < ticks; i += 1) stepRun(run, { ...idle, aim: { x: 545, y: 486 }, ...intent }, TICK); };
  act(40);
  act(1, { swing: true });
  act(40);
  must(gnarl.health === 24, `one cut left ${gnarl.health} of 48 health`);
  act(1, { swing: true });
  act(40);
  must(run.monsters.length === 0 && fight.cleared, 'two cuts must fell a Gnarl and clear the room');
  dropLoot(run, 'key', run.hero.x, run.hero.y);
  act(30);
  must(run.hero.keys === 1, 'the key was not picked up');
  enterRoom(run, run.floor.stairsRoom);
  run.room.cleared = true;
  run.monsters = [];
  Object.assign(run.hero, { x: 640, y: 350 });
  run.lantern.flame = 10;
  act(1, { use: true });
  must(run.state === 'report', 'the stairs did not open the report');
  act(1, { confirm: true });
  must(run.state === 'play' && run.floorIndex === 1 && run.lantern.flame >= 70, 'floor 2 did not start with a fed flame');
  enterRoom(run, run.floor.rooms.find((room) => room.kind === 'skirmish').id);
  run.hero.health = 1;
  for (let i = 0; i < 3600 && run.state === 'play'; i += 1) act(1);
  must(run.state === 'dead', 'standing still for a minute must be fatal');
  act(1, { restart: true });
  must(run.state === 'play' && run.floorIndex === 0 && run.hero.health === 100, 'R did not begin a new run');
  return 'all steps held';
});

// A fight in an open room with these beasts, none of which will move or attack.
function stagedFight(beasts) {
  const run = beginRun(9);
  run.state = 'play';
  const room = run.floor.rooms.find((r) => r.kind === 'skirmish');
  room.template = 'open';
  enterRoom(run, room.id);
  run.monsters = beasts.map(([kind, x, y]) => Object.assign(spawnMonster(kind, x, y, FLOORS[0]), { wait: 99 }));
  Object.assign(run, { banner: null, waiting: [] });
  return run;
}

check('8. Kilnback heat at low health ends the run', () => {
  const run = stagedFight([['kilnback', 580, 440]]);
  Object.assign(run.hero, { x: 500, y: 440, health: 3 });
  const act = (ticks, intent = {}) => { for (let i = 0; i < ticks; i += 1) stepRun(run, { ...idle, aim: { x: 580, y: 440 }, ...intent }, TICK); };
  act(1, { swing: true });
  for (let i = 0; i < 30 && run.state === 'play'; i += 1) act(1);
  must(run.hero.health === 0 && run.state === 'dead', `health ${run.hero.health}, state ${run.state}`);
  must(run.banner === null && run.waiting.length === 0, 'a headline covers the end page');
  act(1, { restart: true });
  must(run.state === 'play' && run.hero.health === 100, 'R did not begin a new run');
  return 'heat for 4 at 3 health: state dead, R begins again';
});

check('9. presses made during hit-stop still happen, and the first cut makes its headline at once', () => {
  // Cut a Gnarl, then press once on the first, second or third frozen tick.
  const pressDuringStop = (press, frozenTick) => {
    const run = stagedFight([['gnarl', 690, 400]]);
    Object.assign(run.hero, { x: 500, y: 560, health: 50 });
    const act = (intent = {}) => stepRun(run, { ...idle, aim: { x: 545, y: 486 }, ...intent }, TICK);
    act({ lantern: true, aim: { x: 838, y: 312 } });
    for (let i = 0; i < 40; i += 1) act();
    act({ swing: true });
    for (let i = 0; i < 30 && run.hitStop <= 0; i += 1) act();
    must(run.hitStop > 0 && run.monsters[0].health === 24, 'the cut did not land');
    must(run.banner?.lines.join() === 'THROW THE LANTERN,CUT THE SHADOW' && !run.room.cleared, 'no headline during the fight');
    for (let i = 0; i < frozenTick; i += 1) act();
    must(run.hitStop > 0, 'the press must fall inside the hit-stop');
    act({ [press]: true });
    for (let i = 0; i < 4; i += 1) act();
    return run;
  };
  for (const tick of [0, 1, 2]) {
    must(pressDuringStop('dodge', tick).hero.dodge > 0, `a dodge on frozen tick ${tick + 1} was lost`);
    must(pressDuringStop('lantern', tick).lantern.state === 'returning', `a recall on frozen tick ${tick + 1} was lost`);
    const { hero } = pressDuringStop('drink', tick);
    must(hero.health === 90 && hero.draughts === 1, `a draught on frozen tick ${tick + 1} went ${2 - hero.draughts} times`);
  }
  return 'dodge, recall and draught each heeded once on all 3 frozen ticks';
});

check('10. the Abbot: a cut by his own lamp deals half, by a thrown lantern full', () => {
  const run = stagedFight([['abbot', 640, 420]]);
  const [abbot] = run.monsters;
  const cutBy = (index) => {
    const shadow = castShadow(lightsOf(run)[index], abbot, openRoom);
    const spot = shadowPoint(shadow, 0.5, 0);
    const hero = newHero(spot.x + shadow.ux * 60, spot.y + shadow.uy * 60);
    aim(hero, spot.x, spot.y);
    return swingBlade('billhook', hero, [abbot], [shadow])[0];
  };
  Object.assign(run.lantern, { state: 'planted', x: 400, y: 420 });
  stepRun(run, idle, TICK); // one tick swings his lamp out from under him
  const [thrown, own] = [cutBy(0), cutBy(1)];
  must(thrown?.kind === 'shadow' && thrown.damage === 24, `the thrown lantern gave ${thrown?.kind} ${thrown?.damage}`);
  must(own?.kind === 'shadow' && own.damage === 12, `his own lamp gave ${own?.kind} ${own?.damage}`);
  return `24 against 12, of ${abbot.maxHealth} health`;
});

check('11. a throw leaves a trail from the hand to the landing, which fades, and a recall or a door ends it', () => {
  const run = stagedFight([['gnarl', 690, 400]]);
  const { lantern } = run;
  Object.assign(run.hero, { x: 500, y: 560 });
  const act = (intent = {}) => stepRun(run, { ...idle, aim: { x: 838, y: 312 }, ...intent }, TICK);
  must(lantern.throwTrailTimer === 0, 'a trail before any throw');
  act({ lantern: true });
  must(lantern.throwFromX === 500 && lantern.throwFromY === 560, `thrown from ${lantern.throwFromX}, ${lantern.throwFromY}`);
  must(Math.abs(lantern.throwTrailTimer - 1.5) < 0.02, `the trail began at ${lantern.throwTrailTimer}`);
  for (let i = 0; i < 9; i += 1) act();
  const drawn = throwPoint(lantern, lantern.t);
  must(lantern.state === 'flying' && gapTo(drawn, lantern) < 0.01 && Math.abs(drawn.z - lantern.z) < 0.01, 'the drawn arc is not the flight');
  Object.assign(run.hero, { x: 300, y: 600 });
  for (let i = 0, last = lantern.throwTrailTimer; i < 90; i += 1, last = lantern.throwTrailTimer) {
    act();
    must(lantern.throwTrailTimer < last || last === 0, 'the trail did not fade');
  }
  must(lantern.throwTrailTimer === 0 && lantern.state === 'planted', `the trail stopped at ${lantern.throwTrailTimer}`);
  must(lantern.throwFromX === 500, 'walking moved the start of the throw');
  const again = () => {
    act({ lantern: true });
    while (lantern.state !== 'carried') act();
    act({ lantern: true });
    must(lantern.throwTrailTimer > 1, 'a second throw left no trail');
  };
  again();
  act({ lantern: true });
  must(lantern.state === 'returning' && lantern.throwTrailTimer === 0, 'a recall kept the trail');
  while (lantern.state !== 'carried') act();
  act({ lantern: true });
  enterRoom(run, run.floor.entryRoom);
  must(lantern.throwTrailTimer === 0, 'the trail followed the hero into the next room');
  return 'set at 1.5 s, on the true flight path, gone by itself, by recall and by door';
});

check('12. shots 1, 3 and 4 show what the rules made', () => {
  const cover = stageScene(1, shotSeed(1));
  const { lantern } = cover;
  const [near] = cover.monsters;
  const cuts = cutsIn(cover);
  must(cuts.length === 1 && cuts[0].owner === near && near.maxHealth - near.health === GEAR.billhook.damage, 'the cover needs one cut for 24 on the near Gnarl');
  must(cover.banner?.lines.join() === 'THROW THE LANTERN,CUT THE SHADOW', `the headline is ${cover.banner?.lines}`);
  must(lantern.state === 'planted' && lantern.throwTrailTimer > 0.5, 'the throw no longer glows at full strength');
  must(lantern.x === lantern.toX && lantern.y === lantern.toY && lantern.throwFromX === cover.hero.x, 'the lantern or the hero moved after the throw');
  must(cover.monsters.length === 4 && cover.loot.length === 3, 'the cover needs four beasts and three finds');

  const door = stageScene(3, shotSeed(3));
  const beyond = door.room.doors.map((d) => door.floor.rooms[d.to]).find((room) => room.kind === 'warden');
  must(door.banner?.card === 'atlas' && !beyond.entered && beyond.roster[0] === FLOORS[2].warden, 'the door must tell of the real warden');
  must(door.hero.keys === 1, 'a vault key must be held');

  const end = stageScene(4, shotSeed(4));
  must(end.state === 'report' && end.banner.lines[0] === 'FLOOR 3 OF 4 CLEARED' && end.loot.length === 3, 'the stairs must open the report on floor 3');
  return `the throw still has ${lantern.throwTrailTimer.toFixed(2)} s to glow when shot 1 is taken`;
});

console.log(failures === 0 ? '\n100% PASS' : `\n${failures} FAILED`);
process.exitCode = failures === 0 ? 0 : 1;

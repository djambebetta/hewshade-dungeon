// Checks the rules of HEWSHADE in plain Node: no browser, no packages. Run: node scripts/ruleTest.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameDir = fileURLToPath(new URL('../game/', import.meta.url));
const load = (name) => import(new URL(`../game/src/${name}.js`, import.meta.url));
const { castShadow, gapTo, shadowPoint } = await load('shadowCutting');
const { lanternAsLight, newLantern, throwLantern, stepLantern, throwPoint } = await load('lanternLight');
const { GEAR, TEMPERS, swingBlade } = await load('gearEffects');
const { MONSTERS, spawnMonster, inMark, abbotLights } = await load('monsterBehaviour');
const { tallowFrom, priceOf, canAfford } = await load('marketStall');
const { floorObjective } = await load('floorObjective');
const { FLOORS, digFloor, pillarSquares, roomBlocks, seededRandom } = await load('floorGenerator');
const { newHero } = await load('heroMovement');
const { beginRun, enterRoom, stepRun, dropLoot, lightsOf, shadowsOf, thingInReach } = await load('runRules');
const { stageScene, playDelve } = await load('floorVignettes');
const { idleIntent } = await load('inputIntent');

const FILES = ['main', 'shadowCutting', 'lanternLight', 'gearEffects', 'marketStall', 'monsterBehaviour', 'floorGenerator', 'floorObjective', 'heroMovement',
  'runRules', 'roomPainter', 'creaturePainter', 'lightAndShadowPainter', 'hudPainter', 'inputIntent', 'floorVignettes'].map((name) => `${name}.js`);
const MAX_BYTES = 150_000;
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

// The four shots, each a seed from shots.json, with every press the scripted player made on the way there.
const shotList = JSON.parse(readFileSync(new URL('../shots.json', import.meta.url), 'utf8'));
const shots = shotList.map(({ name, query }) => {
  const asked = new URLSearchParams(query);
  const presses = [];
  const seed = Number(asked.get('seed'));
  return { name, seed, presses, run: stageScene(Number(asked.get('shot')), seed, (press) => presses.push(structuredClone(press))) };
});
must(FLOORS.length === 9, `${FLOORS.length} floors`);
const cutsIn = (run) => run.fx.filter((effect) => effect.kind === 'cut' && effect.age < 0.3);

check('3. shot 2: one Harrow cut takes five shadows in a hall, by its arc and by chain', () => {
  const { run } = shots[1];
  const cuts = cutsIn(run);
  must(run.floorIndex === 2 && run.room.template === 'hall' && run.banner?.lines[0] === 'ONE CUT, FIVE SHADOWS', `floor ${run.floorIndex + 1}, ${run.room.template}, headline ${run.banner?.lines}`);
  must(GEAR[run.hero.blade].chains, `the blade is a ${run.hero.blade}`);
  must(cuts.length >= 5 && cuts.some((cut) => cut.chained), `${cuts.length} cuts`);
  must(run.hero.health < run.hero.maxHealth, 'the Hewer is untouched');
  return `${cuts.length} cuts in the air, ${cuts.filter((cut) => cut.chained).length} by chain, ${new Set(shadowsOf(run).map((shadow) => shadow.light)).size} lights casting shadows`;
});

check('4. 50 seeds x 9 floors: connected, key reachable, stairs reachable', () => {
  let rooms = 0;
  for (let seed = 1; seed <= 50; seed += 1) {
    for (let index = 0; index < FLOORS.length; index += 1) {
      const floor = digFloor(seed, index);
      const where = `seed ${seed} floor ${index + 1}`;
      const walk = (haveKey) => {
        const reached = [floor.entryRoom];
        for (const id of reached) for (const door of floor.rooms[id].doors) if ((haveKey || !door.locked) && !reached.includes(door.to)) reached.push(door.to);
        return reached;
      };
      must(floor.rooms.length === FLOORS[index].rooms, `${where} has ${floor.rooms.length} rooms`);
      must(walk(true).length === floor.rooms.length, `${where} is not connected`);
      must(walk(false).includes(floor.stairsRoom), `${where}: stairs or boss out of reach`);
      must(walk(false).includes(floor.keyRoom), `${where}: key out of reach`);
      must(!walk(false).includes(floor.vaultRoom), `${where}: the vault is not locked`);
      must(floor.rooms.filter((room) => room.kind === 'market').length === 1 && walk(false).includes(floor.rooms.find((room) => room.kind === 'market').id), `${where}: no market in reach`);
      must((floor.rooms[floor.stairsRoom].kind === 'boss') === (index === 8), `${where}: the Abbot waits on the wrong floor`);
      rooms += floor.rooms.length;
    }
  }
  return `450 floors, ${rooms} rooms`;
});

check('5. source under 150,000 bytes, 16 modules and the page, imported in directive order', () => {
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
    for (let index = 0; index < FLOORS.length; index += 1) {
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
  must(Math.abs(lantern.throwTrailTimer - 2) < 0.02, `the trail began at ${lantern.throwTrailTimer}`);
  for (let i = 0; i < 9; i += 1) act();
  const drawn = throwPoint(lantern, lantern.t);
  must(lantern.state === 'flying' && gapTo(drawn, lantern) < 0.01 && Math.abs(drawn.z - lantern.z) < 0.01, 'the drawn arc is not the flight');
  Object.assign(run.hero, { x: 300, y: 600 });
  for (let i = 0, last = lantern.throwTrailTimer; i < 120; i += 1, last = lantern.throwTrailTimer) {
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
  return 'set at 2 s, on the true flight path, gone by itself, by recall and by door';
});

check('12. shots 1, 3 and 4 show what they claim, all made by the rules', () => {
  const [cover, , market, boss] = shots.map((shot) => shot.run);
  const share = ({ hero }) => hero.health / hero.maxHealth;
  const explored = cover.floor.rooms.filter((room) => room.entered).length;
  must(cover.floorIndex === 5 && cover.monsters.length >= 4 && new Set(cover.monsters.map((m) => m.kind)).size >= 3, 'the cover needs four beasts of three kinds on floor 6');
  must(share(cover) >= 0.5 && share(cover) <= 0.8, `cover health ${share(cover)}`);
  must(explored >= 8 && cover.hero.tallow > 50 && cover.hero.charm && cover.hero.bag.length >= 4 && !cover.banner, 'the cover needs 8 rooms, tallow, a charm, a bag and no headline');
  must(cover.fx.some((e) => e.tone === 'severed') && cover.monsters.some((m) => m.marks.length > 0), 'the cover needs a SEVERED cut and a telegraph');
  must(cover.lantern.state === 'planted' && cover.lantern.throwTrailTimer > 0.5, 'the throw no longer glows at full strength');
  const wares = market.loot.filter((item) => item.price);
  const near = thingInReach(market);
  must(market.floorIndex === 4 && market.room.kind === 'market' && wares.length === 5 && near?.type === 'ware' && canAfford(market.hero, near.item), 'the market shot needs five wares and one in reach that can be bought');
  const abbot = boss.monsters.find((m) => m.kind === 'abbot');
  const left = abbot.health / abbot.maxHealth;
  must(boss.floorIndex === 8 && abbot.phase === 2 && abbot.marks.length >= 5 && left >= 0.35 && left <= 0.5, 'the boss shot needs the Abbot mid-attack in phase 2');
  must(share(boss) >= 0.4 && share(boss) <= 0.7, `boss shot health ${share(boss)}`);
  return `cover ${cover.monsters.length} beasts, ${explored} rooms, ${cover.hero.tallow} tallow; ${wares.length} wares; Abbot at ${abbot.health} of ${abbot.maxHealth}`;
});

check('13. SEVERED: a cut during the wind-up deals double and ends the attack, before or after it does not', () => {
  const cutWhen = (kind, marks) => {
    const run = stagedFight([[kind, 690, 400]]);
    const [beast] = run.monsters;
    beast.health = beast.maxHealth = 500;
    Object.assign(run.hero, { x: 500, y: 560 });
    const act = (intent = {}) => stepRun(run, { ...idle, aim: { x: 545, y: 486 }, ...intent }, TICK);
    act({ lantern: true, aim: { x: 838, y: 312 } });
    for (let i = 0; i < 30; i += 1) act();
    Object.assign(beast, { marks, mind: 'crouch' });
    act({ swing: true });
    for (let i = 0; i < 12; i += 1) act();
    return { run, beast, lost: 500 - beast.health };
  };
  const mark = (t) => [{ kind: 'circle', x: 100, y: 700, r: 10, t, life: 0.5 }];
  const { run, beast, lost } = cutWhen('gnarl', mark(0.2));
  must(lost === GEAR.billhook.damage * 2, `a severed cut dealt ${lost}`);
  must(beast.marks.length === 0 && beast.mind === 'rest', 'the attack went on');
  must(run.floorTally.severed === 1 && run.fx.some((e) => e.tone === 'severed' && e.text === '-48'), 'no SEVERED number');
  must(cutWhen('gnarl', []).lost === 24, 'an idle beast must take the plain cut');
  must(cutWhen('gnarl', mark(0.5)).lost === 24, 'an attack already landing cannot be severed');
  // A blow to the body never severs.
  const body = stagedFight([['gnarl', 560, 440]]);
  Object.assign(body.hero, { x: 500, y: 440 });
  body.monsters[0].marks = mark(0.2);
  for (let i = 0; i < 15; i += 1) stepRun(body, { ...idle, aim: { x: 560, y: 440 }, swing: i === 0 }, TICK);
  must(body.monsters[0].health === 40 && body.monsters[0].marks.length === 1, 'a body blow severed an attack');
  return '48 with the attack cancelled; 24 when idle or too late; body blows never';
});

check('14. the satchel: swallows every press, holds the world still, and never loses a piece', () => {
  const run = stagedFight([['gnarl', 690, 400]]);
  const { hero } = run;
  run.monsters[0].wait = 0;
  Object.assign(hero, { health: 40, bag: ['ember-harrow', 'longglass', 'tidewrought-nailspear'] });
  const act = (intent = {}) => stepRun(run, { ...idle, aim: { x: 700, y: 400 }, ...intent }, TICK);
  const pieces = () => [hero.blade, hero.lens, hero.charm, ...hero.bag].filter(Boolean).sort().join();
  const owned = pieces();
  act({ satchel: true });
  must(run.satchel, 'I did not open it');
  const world = () => JSON.stringify([run.monsters, run.lantern, run.time, run.loot, hero.x, hero.y, hero.health, hero.draughts, hero.swing, hero.swingWish, hero.dodge, run.atlas]);
  const before = world();
  for (const press of ['swing', 'lantern', 'dodge', 'drink', 'charm', 'atlas', 'restart', 'confirm']) for (let i = 0; i < 5; i += 1) act({ [press]: true, moveX: 1, moveY: 1, click: { x: 700, y: 400 }, cell: -1 });
  must(world() === before && run.satchel, 'a press leaked through the open satchel');
  act({ digit: 1 });
  must(hero.blade === 'ember-harrow' && hero.bag[0] === 'billhook', `1 gave ${hero.blade}`);
  act({ cell: 1, click: { x: 0, y: 0 } });
  must(hero.lens === 'longglass' && hero.bag.length === 2, 'a click did not fit the lens');
  act({ digit: 6 });
  must(pieces() === owned, 'a piece was lost');
  act({ satchel: true });
  act();
  must(!run.satchel && run.time > 0 && world() !== before, 'I did not close it');
  // Taking gear puts the old piece in the bag, and on the floor once the bag is full.
  run.monsters = [];
  act();
  run.loot = [];
  hero.bag = Array(6).fill('nailspear');
  dropLoot(run, 'thirsting-harrow', hero.x + 20, hero.y);
  act({ use: true });
  must(hero.blade === 'thirsting-harrow' && run.loot.some((item) => item.kind === 'ember-harrow') && hero.bag.length === 6, 'a full bag must leave the old blade on the floor');
  return '8 presses swallowed, digit and click both wear, nothing lost';
});

check('15. three tempers on three blades, each acting on the shadow it cuts', () => {
  const tempered = Object.keys(GEAR).filter((id) => GEAR[id].temper);
  must(Object.keys(TEMPERS).join() === 'tidewrought,thirsting,ember' && tempered.length === 9, `${tempered}`);
  const cutWith = (blade) => {
    const run = stagedFight([['gnarl', 690, 400]]);
    const [beast] = run.monsters;
    beast.health = beast.maxHealth = 500;
    Object.assign(run.hero, { x: 500, y: 560, blade });
    const act = (intent = {}) => stepRun(run, { ...idle, aim: { x: 545, y: 486 }, ...intent }, TICK);
    act({ lantern: true, aim: { x: 838, y: 312 } });
    for (let i = 0; i < 30; i += 1) act();
    run.lantern.flame = 50;
    act({ swing: true });
    for (let i = 0; i < 20; i += 1) act();
    const flame = run.lantern.flame;
    const first = 500 - beast.health;
    for (let i = 0; i < 240; i += 1) act();
    return { flame, first, later: 500 - beast.health - first };
  };
  const [plain, thirsting, ember] = ['billhook', 'thirsting-billhook', 'ember-billhook'].map(cutWith);
  must(Math.abs(thirsting.flame - plain.flame - 6) < 0.01, `Thirsting fed ${thirsting.flame - plain.flame}`);
  must(plain.later === 0 && ember.first === 24 && ember.later === 12, `Ember burned for ${ember.later}`);
  // Tidewrought: a shadow just out of a Billhook's reach.
  const hero = newHero(500, 440);
  aim(hero, 600, 440);
  const beast = spawnMonster('gnarl', 660, 560, FLOORS[0]);
  const shadow = castShadow({ x: 660, y: 700, radius: 400, carried: false }, beast, openRoom);
  must(swingBlade('billhook', hero, [beast], [shadow]).length === 0 && swingBlade('tidewrought-billhook', hero, [beast], [shadow])[0]?.kind === 'shadow', 'Tidewrought reached no further');
  return '+6 flame, 12 more over 3 s, +40 reach';
});

check('16. three lantern lenses change the light the Hewer throws', () => {
  const thrown = (lens) => {
    const run = stagedFight([['gnarl', 800, 330], ['gnarl', 300, 300]]);
    Object.assign(run.hero, { x: 500, y: 560, lens });
    stepRun(run, { ...idle, lantern: true, aim: { x: 838, y: 312 } }, TICK);
    for (let i = 0; i < 30; i += 1) stepRun(run, { ...idle, aim: { x: 838, y: 312 } }, TICK);
    const flame = run.lantern.flame;
    for (let i = 0; i < 60; i += 1) stepRun(run, { ...idle, aim: { x: 838, y: 312 } }, TICK);
    return { full: castShadow(lightsOf(run)[0], run.monsters[1], openRoom)?.full ?? 0, stunned: run.monsters.map((m) => m.stunned > 0), burned: flame - run.lantern.flame };
  };
  const [plain, long, cinder, moon] = [null, 'longglass', 'cinderglass', 'moonglass'].map(thrown);
  const near = spawnMonster('gnarl', 600, 400, FLOORS[0]);
  const lengths = [1, GEAR.longglass.stretch].map((stretch) => castShadow({ x: 500, y: 400, radius: 400, stretch }, near, openRoom).full);
  must(Math.abs(lengths[1] / lengths[0] - 1.4) < 0.001, `Long Glass stretched ${lengths}`);
  must(!plain.stunned[0] && cinder.stunned[0] && !cinder.stunned[1], `Cinder Glass stunned ${cinder.stunned}`);
  must(Math.abs(moon.burned / plain.burned - 0.5) < 0.01 && Math.abs(long.burned - plain.burned) < 0.01, `Moon Glass burned ${moon.burned} of ${plain.burned}`);
  return 'shadows 40% longer, a stun on landing, half the burn';
});

check('17. wall braziers: a second light with a second shadow, cut for half, even with the lantern in hand', () => {
  let hung = 0;
  for (let seed = 1; seed <= 50; seed += 1) {
    for (let index = 0; index < 8; index += 1) {
      for (const room of digFloor(seed, index).rooms) {
        must(room.braziers.length > 0, `seed ${seed} floor ${index + 1}: a ${room.kind} room has no brazier`);
        for (const { x, y } of room.braziers) must(!roomBlocks(room)(x, y), 'a brazier hangs in stone');
        hung += room.braziers.length;
      }
    }
  }
  const run = stagedFight([['gnarl', 640, 440]]);
  run.room.braziers = [{ x: 500, y: 440, radius: 390, carried: false, weak: true, brazier: true }];
  Object.assign(run.lantern, { state: 'planted', x: 640, y: 300 });
  must(shadowsOf(run).length === 2, `${shadowsOf(run).length} shadows from two lights`);
  const [lantern, brazier] = shadowsOf(run);
  must(!lantern.light.weak && brazier.light.brazier && Math.abs(brazier.ux - 1) < 0.01 && Math.abs(lantern.uy - 1) < 0.01, 'the two shadows must fall their own ways');
  const hero = newHero(740, 520);
  aim(hero, 740, 440);
  const [hit] = swingBlade('billhook', hero, run.monsters, [brazier]);
  must(hit?.kind === 'shadow' && hit.damage === 12, `a brazier's shadow gave ${hit?.kind} ${hit?.damage}`);
  return `${hung} braziers on 400 floors; 2 lights, 2 shadows, 12 damage by the weak one`;
});

check('18. the Abbot, phase 2: at half health he wakes, calls two Gnarls, lights a second lamp and tolls', () => {
  const run = beginRun(5, 8);
  run.state = 'play';
  enterRoom(run, run.floor.stairsRoom, 'south');
  const [abbot] = run.monsters;
  run.hero.maxHealth = run.hero.health = 1e6;
  const act = () => stepRun(run, { ...idle, aim: { x: 640, y: 440 } }, TICK);
  const seen = new Set();
  for (let i = 0; i < 900; i += 1) {
    act();
    seen.add(abbot.mind);
  }
  must(abbot.phase === 1 && !seen.has('toll') && abbotLights(abbot).length === 1, 'phase 1 must only slam');
  abbot.health = abbot.maxHealth / 2 + 1;
  act();
  must(abbot.phase === 1, 'he woke too early');
  abbot.health = abbot.maxHealth / 2;
  act();
  must(abbot.phase === 2 && abbot.mind === 'wake' && abbotLights(abbot).length === 2, 'half health did not wake him');
  must(run.monsters.filter((m) => m.kind === 'gnarl').length === 2 && run.fx.some((e) => e.text === 'HIS CROWN BURNS'), 'no Gnarls or no tell');
  for (let i = 0; i < 1200 && abbot.mind !== 'toll'; i += 1) act();
  must(abbot.mind === 'toll' && abbot.marks.length === 6 && abbot.marks.every((m) => m.kind === 'lane'), 'he never tolled');
  must(inMark(abbot.marks[0], { x: abbot.x + abbot.marks[0].ux * 200, y: abbot.y + abbot.marks[0].uy * 200 }), 'a spoke must strike along its length');
  const between = Math.atan2(abbot.marks[0].uy, abbot.marks[0].ux) + Math.PI / 6;
  must(!abbot.marks.some((m) => inMark(m, { x: abbot.x + Math.cos(between) * 200, y: abbot.y + Math.sin(between) * 200 }, 24)), 'there is no safe ground between the spokes');
  for (let i = 0; i < 1200; i += 1) act();
  must(run.monsters.length <= 3 && abbot.phase === 2, 'he must wake once only');
  return 'wakes once at 2,000 of 4,000; 6 spokes with safe ground between';
});

// A canvas that writes down every call and every property set, so two frames can be compared without a browser.
function recordingCanvas(log) {
  const canvas = { width: 0, height: 0, getContext: () => context };
  const context = new Proxy({}, {
    get: (target, key) => {
      if (key === 'measureText') return (text) => ({ width: String(text).length * 55 });
      if (key in target) return target[key];
      return (...given) => {
        for (const value of given) must(typeof value !== 'number' || Number.isFinite(value), `${String(key)} was given ${value}`);
        log.push(`${String(key)}(${given.map((v) => (typeof v === 'object' ? '#' : v))})`);
        return { addColorStop: (at, colour) => log.push(`stop ${at} ${colour}`) };
      };
    },
    set: (target, key, value) => {
      must(value !== undefined, `${String(key)} was set to undefined`);
      target[key] = value;
      log.push(`${String(key)}=${typeof value === 'object' ? '#' : value}`);
      return true;
    },
  });
  return canvas;
}
let drawn = [];
globalThis.document = { createElement: () => recordingCanvas(drawn) };
globalThis.Path2D = class {};
const { paintScene } = await load('lightAndShadowPainter');
const { paintHud } = await load('hudPainter');
const { paintIcon } = await load('creaturePainter');
function frameOf(run) {
  // The stone of a room is baked once and kept, so the first painting warms the cache and the second is compared.
  for (let i = 0; i < 2; i += 1) {
    drawn.length = 0;
    const ctx = recordingCanvas(drawn).getContext('2d');
    paintScene(ctx, run, true);
    paintHud(ctx, run);
  }
  return drawn.join('\n');
}
const digest = (run) => JSON.stringify({ ...run, told: [...run.told] }, (key, value) => (typeof value === 'function' ? undefined : value));
const replay = ({ seed, presses }) => {
  const run = beginRun(seed);
  for (const press of presses) stepRun(run, structuredClone(press), TICK);
  return run;
};

check('19. every shot, replayed twice from its seed and presses alone, gives the same run and the same frame', () => {
  const told = [];
  for (const shot of shots) {
    const [one, two] = [replay(shot), replay(shot)];
    must(digest(one) === digest(two), `${shot.name}: two replays differ`);
    must(digest(one) === digest(shot.run), `${shot.name}: the shot holds something the rules did not make`);
    const frames = [one, two, shot.run].map(frameOf);
    must(frames[0].length > 20_000 && frames[0] === frames[1] && frames[1] === frames[2], `${shot.name}: the frames differ`);
    told.push(`${shot.name} ${shot.presses.length} ticks`);
  }
  return told.join(', ');
});

check('20. no scene is set by hand: the scripted player only presses keys', () => {
  const source = readFileSync(join(gameDir, 'src/floorVignettes.js'), 'utf8').replace(/\/\/.*$/gm, '').replace(/\b(?:const|let) \w+ =/g, '');
  for (const banned of [/(?<!press\.)\b(?:run|hero|room|lantern|monsters?|floor|tally|floorTally|loot)(?:\.\w+|\[[^\]]+\])*\s*(?:=(?!=|>)|[-+*/]=|\+\+|--)/, /Object\.assign\((?!press\b)/, /\bmonsters\.(?:push|splice|pop|shift|unshift)\b/, /spawnMonster|dropLoot|enterRoom|clearedScene|doorScene|tally|explored/]) {
    must(!banned.test(source), `floorVignettes.js holds ${source.match(banned)?.[0]}`);
  }
  const allowed = new Set([...Object.keys(idleIntent()), 'aim', 'cell', 'confirm', 'use', 'lantern', 'swing', 'dodge', 'drink', 'satchel']);
  for (const { name, presses } of shots) {
    must(presses[0].confirm, `${name} does not start at the title page`);
    for (const press of presses) {
      for (const key of Object.keys(press)) must(allowed.has(key), `${name} pressed ${key}`);
      must([-1, 0, 1].includes(press.moveX + 0) && [-1, 0, 1].includes(press.moveY + 0), `${name} moved by ${press.moveX}, ${press.moveY}`);
    }
  }
  return `${shots.reduce((sum, shot) => sum + shot.presses.length, 0)} ticks of presses, each one a person could make`;
});

check('21. all nine floors can be won: the scripted player goes from the title page past the Abbot', () => {
  const ends = [2, 7, 11].map((seed) => {
    let end = null;
    const over = new Error('over');
    try {
      playDelve(seed, 80_000, (press, run) => {
        end = run;
        if (run.state === 'won' || run.state === 'dead') throw over;
      });
    } catch (error) {
      if (error !== over) throw error;
    }
    must(end.state === 'won' && end.floorIndex === 8, `seed ${seed}: ${end.state} on floor ${end.floorIndex + 1} at tick ${end.tick}`);
    return `seed ${seed} in ${Math.round(end.tick / 60)} s, ${end.tally.severed} severed`;
  });
  return ends.join('; ');
});

check('22. every page and every icon paints', () => {
  const ctx = recordingCanvas(drawn).getContext('2d');
  for (const kind of [...Object.keys(GEAR), 'lantern', 'satchel', 'whetstone', 'waxheart', 'draught', 'key', 'tallow', 'market', 'vault', 'warden', 'boss', 'heart', 'flame']) paintIcon(ctx, kind, 0, 0, 64);
  const run = beginRun(3);
  frameOf(run);
  stepRun(run, { ...idle, confirm: true }, TICK);
  for (const press of ['atlas', 'atlas', 'satchel']) {
    stepRun(run, { ...idle, [press]: true }, TICK);
    frameOf(run);
  }
  must(run.satchel && run.hero.bag.length === 0, 'the empty satchel was not shown');
  run.satchel = null;
  for (const state of ['report', 'dead', 'won']) frameOf(Object.assign(run, { state }));
  return `${Object.keys(GEAR).length} pieces of gear, title, map, empty satchel, report and both ends`;
});

check('23. the market: tallow is earned by how a beast falls, wares are bought only when it covers the price', () => {
  const beast = { severed: false };
  must(tallowFrom(beast, false) === 2 && tallowFrom(beast, true) === 4 && tallowFrom({ severed: true }, true) === 8, 'tallow must be 2, 4 and 8');
  const fight = stagedFight([['gnarl', 560, 440]]);
  Object.assign(fight.monsters[0], { health: 1 });
  Object.assign(fight.hero, { x: 500, y: 440 });
  for (let i = 0; i < 15; i += 1) stepRun(fight, { ...idle, aim: { x: 560, y: 440 }, swing: i === 0 }, TICK);
  must(fight.hero.tallow === 2, `a body kill paid ${fight.hero.tallow}`);
  const run = beginRun(9);
  run.state = 'play';
  enterRoom(run, run.floor.rooms.find((room) => room.kind === 'market').id);
  must(run.loot.length === 5 && run.loot.every((item) => item.price > 0), 'the stall must lay out five priced wares');
  const ware = run.loot.find((item) => item.kind === 'whetstone');
  const act = (intent = {}) => stepRun(run, { ...idle, aim: { x: 640, y: 200 }, ...intent }, TICK);
  Object.assign(run.hero, { x: ware.x, y: ware.y, tallow: ware.price - 1 });
  for (let i = 0; i < 60; i += 1) act();
  must(run.loot.includes(ware) && run.hero.whetstones === 0, 'a priced ware was picked up by walking over it');
  act({ use: true });
  must(run.note === 'poor' && run.loot.includes(ware) && run.lantern.state === 'carried', 'a ware was sold for too little');
  run.hero.tallow = ware.price + 5;
  act({ use: true });
  must(run.hero.tallow === 5 && run.hero.whetstones === 1 && !run.loot.includes(ware), 'the sale went wrong');
  must(priceOf('whetstone', 8) > priceOf('whetstone', 0), 'prices must rise with the floors');
  return '2, 4 and 8 tallow; never by walking, refused one short, exact change at the price';
});

check('24. the objective line follows the floor: key, vault, warden, stairs', () => {
  const run = beginRun(9);
  const said = [floorObjective(run)];
  run.floor.rooms[run.floor.keyRoom].cleared = true;
  said.push(floorObjective(run));
  run.hero.keys = 1;
  said.push(floorObjective(run));
  for (const room of run.floor.rooms) for (const door of room.doors) door.locked = false;
  said.push(floorObjective(run));
  run.room = run.floor.rooms[run.floor.stairsRoom];
  said.push(floorObjective(run));
  run.room.cleared = true;
  said.push(floorObjective(run));
  must(said.join() === 'Find the vault key,Pick up the vault key,Open the vault with your key,Find and break the crowned warden,Break the crowned warden,Take the stairs down', said.join());
  return said.join(' > ');
});

console.log(failures === 0 ? '\n100% PASS' : `\n${failures} FAILED`);
process.exitCode = failures === 0 ? 0 : 1;

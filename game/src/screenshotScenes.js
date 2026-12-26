// Composes the four screenshots. Set by hand: where everyone stands (beasts held still), their health and gear, the loot and husks,
// the door's place, open floor, explored rooms, the lantern's last nudge and flame, and shot 4's floor tally.
// The real rules resolve the rest: throw, cut, damage, chain and headline. A false claim stops the capture.

import { GEAR, swingBlade } from './gearEffects.js';
import { spawnMonster } from './monsterBehaviour.js';
import { FLOORS, roomBlocks } from './floorGenerator.js';
import { newLantern } from './lanternLight.js';
import { aimHero } from './heroMovement.js';
import { beginRun, stepRun, enterRoom, dropLoot, shadowsOf, STAIRS } from './runRules.js';
import { fitHeadline } from './hudPainter.js';
import { idleIntent } from './inputIntent.js';

const TICK = 1 / 60;

// Build scene 1, 2, 3 or 4 and return the run, ready to paint.
export function stageScene(number, seed, ctx) {
	const scene = [coverScene, gearScene, doorScene, clearedScene][number - 1];
	if (!scene) throw new Error(`there is no shot ${number}`);
	const run = scene(seed);
	run.viewY = 80;
	run.shake = 0;
	run.fade = 0;
	must(run.banner, 'no headline is showing');
	if (run.banner.lines.length === 1) must(fitHeadline(ctx, run.banner.lines[0], 1200) >= 72, 'the headline is under 72 px');
	return run;
}

// 1. The rule in one picture: lantern past the Gnarl, shadow under the blade.
function coverScene(seed) {
	const run = openRoom(seed, 0, 'skirmish', ['vault'], 'vault', 960);
	Object.assign(run.hero, { x: 450, y: 560, health: 74, charm: 'shadestep' });
	crowd(run, [['gnarl', 690, 400], ['gnarl', 960, 480], ['stilter', 480, 262], ['wickmoth', 1090, 290]]);
	dropLoot(run, 'nailspear', 1060, 610);
	dropLoot(run, 'draught', 230, 540);
	dropLoot(run, 'key', 1140, 450);
	plantLantern(run, 860, 315, 81);
	const struck = run.monsters[0];
	swingAt(run, 540, 475);
	const cuts = run.fx.filter((effect) => effect.kind === 'cut');
	must(cuts.length === 1 && cuts[0].owner === struck, 'the cover needs one cut, on the near Gnarl');
	must(struck.maxHealth - struck.health === GEAR.billhook.damage, 'the cut must deal 24');
	must(run.monsters.length === 4 && run.loot.length >= 3, 'the cover needs four beasts and three finds');
	must(run.floor.rooms.filter((room) => room.entered).length >= 3, 'the cover needs an explored floor');
	return run;
}

// 2. Gear changes a fight: one Harrow cut runs through five touching shadows, a Billhook cuts one.
function gearScene(seed) {
	const run = openRoom(seed, 1, 'skirmish', ['vault', 'warden'], 'vault', 930);
	Object.assign(run.hero, { x: 330, y: 505, blade: 'harrow', charm: 'shadestep', health: 88 });
	run.told.add('cut');
	crowd(run, FIVE);
	plantLantern(run, 1000, 380, 100);
	aimHero(run.hero, 640, 400);
	const count = (blade) => swingBlade(blade, run.hero, run.monsters, shadowsOf(run)).filter((hit) => hit.kind === 'shadow').length;
	must(count('billhook') === 1, `the Billhook must cut one shadow here, not ${count('billhook')}`);
	swingAt(run, 640, 400, 7);
	const cuts = run.fx.filter((effect) => effect.kind === 'cut').length;
	must(cuts === 5, `the Harrow must cut five shadows, not ${cuts}`);
	must(run.banner?.lines[0].includes('FIVE'), 'the chain must make the headline');
	return run;
}

const FIVE = [['stilter', 660, 275], ['gnarl', 650, 390], ['gnarl', 670, 530], ['kilnback', 790, 335], ['gnarl', 785, 440]];

// 3. The next door: the shadows under it are the beasts that really wait inside.
function doorScene(seed) {
	const run = openRoom(seed, 2, 'skirmish', ['vault', 'warden'], 'warden', 610);
	run.room.cleared = true;
	run.room.husks = [];
	const door = run.room.doors.find((d) => run.floor.rooms[d.to].kind === 'warden');
	run.told.add('cut');
	Object.assign(run.hero, { x: 420, y: 505, health: 91, charm: 'shadestep', keys: 1, blade: 'billhook' });
	aimHero(run.hero, 610, 420);
	run.lantern = newLantern(run.hero, 78);
	dropLoot(run, 'harrow', 780, 545);
	settle(run, 24);
	must(run.banner?.card === 'atlas', 'the headline must come from standing at the door');
	must(run.floor.rooms[door.to].roster[0] === FLOORS[2].warden, 'the crowned shadow must be the real warden');
	must(run.hero.keys === 1, 'a vault key must be held');
	return run;
}

// 4. A floor finished: the stair is open and the tally is read.
function clearedScene(seed) {
	const run = openRoom(seed, 2, 'warden', []);
	run.room.cleared = true;
	run.room.husks = [
		{ kind: 'stitcher', x: 330, y: 575, size: 1.35, warden: true, face: 1 },
		{ kind: 'gnarl', x: 190, y: 330, size: 1, warden: false, face: -1 },
	];
	Object.assign(run.hero, { x: 500, y: 380, health: 62, charm: 'shadestep', blade: 'harrow', draughts: 3 });
	run.lantern = newLantern(run.hero, 84);
	dropLoot(run, 'waxheart', 390, 420);
	dropLoot(run, 'draught', 600, 540);
	dropLoot(run, 'whetstone', 730, 500);
	aimHero(run.hero, STAIRS.x, STAIRS.y);
	settle(run, 40);
	Object.assign(run.floorTally, { rooms: 7, fights: 5, fightSeconds: 118, beasts: 23, byShadow: 19, bestCut: 40 });
	Object.assign(run.hero, { x: 562, y: 338 });
	stepRun(run, { ...idleIntent(), use: true, aim: STAIRS }, TICK);
	must(run.state === 'report', 'the stairs must open the floor report');
	must(run.banner.lines[0] === 'FLOOR 3 OF 4 CLEARED', 'the headline must name floor 3');
	must(run.loot.length === 3, 'three finds must lie on the floor');
	return run;
}

// Walk forward from the seed to the first real floor with such a room, and the wanted door in its north wall.
function findRoom(seed, floorIndex, kind, closed, north) {
	for (let next = seed; next < seed + 400; next += 1) {
		const run = beginRun(next, floorIndex);
		for (const wanted of run.floor.rooms.filter((room) => room.kind === kind)) {
			const shut = wanted.doors.filter((d) => closed.includes(run.floor.rooms[d.to].kind));
			const door = shut.find((d) => d.side === 'north' && run.floor.rooms[d.to].kind === north);
			if (!north || (door && shut.length === 1)) return { run, wanted, door };
		}
	}
	throw new Error(`no floor near seed ${seed} has a ${kind} below a ${north}`);
}

// Begin a real floor, mark rooms as explored and stand in a room of the wanted kind.
function openRoom(seed, floorIndex, kind, closed, north = null, at = 640) {
	const { run, wanted, door } = findRoom(seed, floorIndex, kind, closed, north);
	if (door) door.at = at;
	run.state = 'play';
	const { rooms } = run.floor;
	enterRoom(run, wanted.id);
	for (const room of rooms) Object.assign(room, { seen: true, entered: !closed.includes(room.kind) });
	wanted.template = 'open';
	run.blocks = roomBlocks(wanted);
	run.monsters = [];
	run.loot = [];
	run.banner = null;
	run.waiting = [];
	return run;
}

function crowd(run, beasts) {
	run.room.cleared = false;
	run.monsters = beasts.map(([kind, x, y]) => spawnMonster(kind, x, y, FLOORS[run.floorIndex]));
	for (const monster of run.monsters) {
		monster.wait = 30;
		monster.face = Math.sign(run.hero.x - monster.x);
	}
}

// Throw the lantern with a real throw, then set it on the exact mark the picture needs.
function plantLantern(run, x, y, flame) {
	stepRun(run, { ...idleIntent(), lantern: true, aim: { x, y } }, TICK);
	settle(run, 40);
	must(run.lantern.state === 'planted', 'the lantern must have landed');
	Object.assign(run.lantern, { x, y, flame });
}

// One real swing, stopped a few ticks after it lands.
function swingAt(run, x, y, after = 8) {
	stepRun(run, { ...idleIntent(), swing: true, aim: { x, y } }, TICK);
	for (let i = 0; i < 20 && !run.fx.some((effect) => effect.kind === 'cut'); i += 1) settle(run, 1, { x, y });
	settle(run, after, { x, y });
}

function settle(run, ticks, aim = null) {
	for (let i = 0; i < ticks; i += 1) {
		const ahead = { x: run.hero.x + run.hero.aimX * 200, y: run.hero.y + run.hero.aimY * 200 };
		stepRun(run, { ...idleIntent(), aim: aim ?? ahead }, TICK);
	}
}

function must(fact, reason) {
	if (!fact) throw new Error(reason);
}

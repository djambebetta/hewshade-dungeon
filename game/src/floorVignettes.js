// Four arranged moments of a delve, opened with ?shot=1 to ?shot=4. Set by hand: where hero, beasts (held still), loot
// and husks stand, health, flame and gear, a door's place, open floor, explored rooms, and the last one's floor tally.
// The real rules do the rest: throw, walk, cut, damage, chain and headline. scripts/ruleTest.mjs checks each one.

import { spawnMonster } from './monsterBehaviour.js';
import { FLOORS, roomBlocks } from './floorGenerator.js';
import { newLantern } from './lanternLight.js';
import { aimHero } from './heroMovement.js';
import { beginRun, stepRun, enterRoom, scatter, STAIRS } from './runRules.js';
import { idleIntent } from './inputIntent.js';

const act = (run, intent) => stepRun(run, { ...idleIntent(), ...intent }, 1 / 60);

export function stageScene(number, seed) {
	const scene = [coverScene, gearScene, doorScene, clearedScene][number - 1];
	if (!scene) throw new Error(`there is no shot ${number}`);
	return Object.assign(scene(seed), { viewY: 80, shake: 0, fade: 0 });
}

// 1. The rule in one picture: lantern past the Gnarl, shadow under the blade.
function coverScene(seed) {
	const run = openRoom(seed, 0, 'skirmish', ['vault'], 'vault', 960);
	Object.assign(run.hero, { x: 485, y: 560, health: 74, charm: 'shadestep' });
	crowd(run, [['gnarl', 690, 400], ['gnarl', 960, 480], ['stilter', 480, 262], ['wickmoth', 1090, 290]]);
	scatter(run, ['nailspear', 1060, 610], ['draught', 230, 540], ['key', 1140, 450]);
	throwTo(run, 835, 330, 81);
	swingAt(run, 575, 475);
	return run;
}

// 2. Gear changes a fight: one Harrow cut runs through five touching shadows, a Billhook cuts one.
function gearScene(seed) {
	const run = openRoom(seed, 1, 'skirmish', ['vault', 'warden'], 'vault', 930);
	Object.assign(run.hero, { x: 650, y: 600, blade: 'harrow', charm: 'shadestep', health: 88 });
	run.told.add('cut');
	crowd(run, [['stilter', 660, 275], ['gnarl', 650, 390], ['gnarl', 670, 530], ['kilnback', 790, 335], ['gnarl', 785, 440]]);
	throwTo(run, 1000, 380, 100);
	walkTo(run, 330, 505);
	swingAt(run, 640, 400);
	return run;
}

// 3. The next door: the shadows under it are the beasts that really wait inside.
function doorScene(seed) {
	const run = openRoom(seed, 2, 'skirmish', ['vault', 'warden'], 'warden', 610);
	run.room.cleared = true;
	run.told.add('cut');
	Object.assign(run.hero, { x: 420, y: 505, health: 91, charm: 'shadestep', keys: 1 });
	aimHero(run.hero, 610, 420);
	run.lantern = newLantern(run.hero, 78);
	scatter(run, ['harrow', 780, 545]);
	settle(run, 24);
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
	scatter(run, ['waxheart', 390, 420], ['draught', 600, 540], ['whetstone', 730, 500]);
	aimHero(run.hero, STAIRS.x, STAIRS.y);
	settle(run, 40);
	Object.assign(run.floorTally, { rooms: 7, fights: 5, fightSeconds: 118, beasts: 23, byShadow: 19, bestCut: 40 });
	Object.assign(run.hero, { x: 562, y: 338 });
	act(run, { use: true, aim: STAIRS });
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
	enterRoom(run, wanted.id);
	for (const room of run.floor.rooms) Object.assign(room, { seen: true, entered: !closed.includes(room.kind) });
	wanted.template = 'open';
	run.blocks = roomBlocks(wanted);
	Object.assign(run, { monsters: [], loot: [], banner: null, waiting: [] });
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

// One real throw. The mark must lie within the hero's range.
function throwTo(run, x, y, flame) {
	run.lantern.flame = flame;
	act(run, { lantern: true, aim: { x, y } });
	settle(run, 24);
	const { lantern } = run;
	if (lantern.state !== 'planted' || Math.hypot(lantern.x - x, lantern.y - y) > 1) throw new Error('the lantern missed its mark');
}

function walkTo(run, x, y) {
	const { hero } = run;
	for (let i = 0; i < 240 && Math.hypot(x - hero.x, y - hero.y) > 8; i += 1) {
		act(run, { moveX: x - hero.x, moveY: y - hero.y, aim: { x, y } });
	}
	settle(run, 6);
}

// One real swing, stopped a few ticks after it lands.
function swingAt(run, x, y) {
	act(run, { swing: true, aim: { x, y } });
	for (let i = 0; i < 20 && !run.fx.some((effect) => effect.kind === 'cut'); i += 1) settle(run, 1, { x, y });
	settle(run, 13, { x, y });
}

function settle(run, ticks, aim = null) {
	for (let i = 0; i < ticks; i += 1) {
		const ahead = { x: run.hero.x + run.hero.aimX * 200, y: run.hero.y + run.hero.aimY * 200 };
		act(run, { aim: aim ?? ahead });
	}
}

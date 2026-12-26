// The rules of one run: rooms lock and clear, loot drops, keys open vaults, stairs lead down, and it ends.

import { castShadow, shadowPoint } from './shadowCutting.js';
import { newLantern, throwLantern, recallLantern, stepLantern, lanternAsLight, feedFlame } from './lanternLight.js';
import { GEAR, FINDS, swingBlade, stepThroughShadow } from './gearEffects.js';
import { spawnMonster, stepMonster, abbotLight } from './monsterBehaviour.js';
import { FLOORS, isGreat, digFloor, seededRandom, roomBlocks, doorway, oppositeSide, standingPlaces } from './floorGenerator.js';
import { newHero, moveHero, startDodge, aimHero, hurtHero, drinkDraught } from './heroMovement.js';

export const STAIRS = { x: 640, y: 290 };
const HOLD_SECONDS = 0.12;
const COUNT_WORDS = ['NO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

// Start a run on the first floor, or on any floor for a staged scene.
export function beginRun(seed, floorIndex = 0) {
	const run = {
		seed, rand: seededRandom(seed), state: 'title', floorIndex, floor: null, room: null, blocks: null,
		hero: newHero(640, 440), lantern: null, monsters: [], loot: [], fx: [], tick: 0, time: 0, fade: 0,
		shake: 0, hitStop: 0, atlas: false, banner: null, waiting: [], viewY: 0, told: new Set(), note: '',
		unheeded: {}, tally: newTally(), floorTally: null,
	};
	run.lantern = newLantern(run.hero);
	startFloor(run, floorIndex);
	run.fade = 0;
	return run;
}

// Advance the whole run by one tick of the fixed clock.
export function stepRun(run, intent, dt) {
	run.tick += 1;
	run.note = '';
	stepBanner(run, dt);
	if (run.state !== 'play') {
		stepPages(run, intent);
		return;
	}
	if (intent.atlas) run.atlas = !run.atlas;
	if (run.atlas) return;
	run.fade = Math.max(0, run.fade - dt * 5);
	run.shake = Math.max(0, run.shake - dt * 30);
	for (const effect of run.fx) effect.age += dt;
	run.fx = run.fx.filter((effect) => effect.age < effect.life);
	if (intent.swing) run.hero.swingWish = HOLD_SECONDS;
	const presses = keepPresses(run.unheeded, intent);
	run.unheeded = {};
	if (run.hitStop > 0) {
		run.hitStop -= dt;
		run.unheeded = presses;
		return;
	}
	run.time += dt;
	if (!run.room.cleared) run.floorTally.fightSeconds += dt;
	heedIntent(run, presses);
	moveHero(run.hero, intent, dt, run.blocks);
	const arrived = stepLantern(run.lantern, run.hero, dt, FLOORS[run.floorIndex].drain);
	if (arrived === 'planted') addEffect(run, 'ring', { x: run.lantern.x, y: run.lantern.y, r: 60, life: 0.35 });
	stepSwing(run, dt);
	const senses = monsterSenses(run);
	for (const monster of [...run.monsters]) if (run.monsters.includes(monster)) stepMonster(monster, senses, dt);
	for (const item of run.loot) item.age += dt;
	takeSmallFinds(run);
	readDoors(run);
	walkThroughDoors(run);
}

// Every light that casts a shadow a blade can cut.
export function lightsOf(run) {
	const lights = [lanternAsLight(run.lantern)];
	for (const monster of run.monsters) if (monster.kind === 'abbot') lights.push(abbotLight(monster));
	return lights;
}

// Every beast's shadow, from every light in the room.
export function shadowsOf(run) {
	const shadows = [];
	for (const light of lightsOf(run)) {
		for (const monster of run.monsters) {
			const shadow = castShadow(light, monster, run.blocks);
			if (shadow) shadows.push(shadow);
		}
	}
	return shadows;
}

// The hero's own shadow.
export function heroShadowOf(run) {
	return run.lantern.state === 'carried' ? null : castShadow(lanternAsLight(run.lantern), run.hero, run.blocks);
}

// Load a room and set its beasts on their feet.
export function enterRoom(run, roomId, side = null) {
	if (run.room) run.room.loot = run.loot;
	const { hero } = run;
	const room = run.floor.rooms[roomId];
	run.room = room;
	run.blocks = roomBlocks(room);
	const door = side && room.doors.find((d) => d.side === side);
	if (door) {
		const place = doorway(door);
		hero.x = place.x - place.dx * 62;
		hero.y = place.y - place.dy * 62;
	}
	hero.swing = null;
	hero.dodge = 0;
	Object.assign(run.lantern, { state: 'carried', x: hero.x, y: hero.y, z: 0 });
	Object.assign(run, { loot: room.loot, monsters: [], fx: [], fade: 1 });
	if (!room.entered) {
		room.entered = true;
		room.seen = true;
		run.floorTally.rooms += 1;
		for (const next of room.doors) run.floor.rooms[next.to].seen = true;
		if (room.roster.length === 0) clearRoom(run);
	}
	if (!room.cleared) {
		const places = standingPlaces(room, room.roster.length, hero, run.rand);
		if (room.kind === 'boss') places[0] = { x: 640, y: 420 };
		places.forEach((place, i) => {
			const crowned = i === 0 && room.kind === 'warden';
			run.monsters.push(spawnMonster(room.roster[i], place.x, place.y, FLOORS[run.floorIndex], crowned));
		});
		run.floorTally.fights += 1;
	}
}

// Put a piece of gear or a find on the floor.
export function dropLoot(run, kind, x, y, pair = 0) {
	run.loot.push({ kind, x, y, pair, age: 0 });
}

// The one thing within arm's reach that E or a click would use, or null.
export function thingInReach(run) {
	if (!run.room.cleared) return null;
	const { hero } = run;
	const near = [];
	const consider = (type, x, y, reach, more) => {
		const gap = Math.hypot(x - hero.x, y - hero.y);
		if (gap < reach) near.push({ type, x, y, gap, ...more });
	};
	for (const item of run.loot) if (GEAR[item.kind]) consider('gear', item.x, item.y, 84, { item });
	for (const door of run.room.doors) {
		const place = doorway(door);
		consider('door', place.x, place.y, 100, { door });
	}
	if (run.room.kind === 'warden') consider('stairs', STAIRS.x, STAIRS.y, 95, {});
	return near.sort((a, b) => a.gap - b.gap)[0] ?? null;
}

// Show a headline at once, even in a fight. Behind another headline it waits its turn, and for a clear room.
function announce(run, lines, options = {}) {
	const banner = { lines, seconds: options.seconds ?? 2.4, card: options.card ?? null, age: 0 };
	if (!run.banner) run.banner = banner;
	else run.waiting.push(banner);
}

// Resolve the hero's blade right now, against every shadow and body it can meet.
function strike(run) {
	const { hero } = run;
	const shadows = shadowsOf(run);
	const hits = swingBlade(hero.blade, hero, run.monsters, shadows, hero.sharpness);
	for (const hit of hits) applyHit(run, hit);
	if (run.state !== 'play') return hits;
	const cuts = hits.filter((hit) => hit.kind === 'shadow').length;
	if (cuts > 0) {
		run.hitStop = 0.045;
		run.shake = Math.max(run.shake, 3);
		if (!run.told.has('cut')) {
			run.told.add('cut');
			announce(run, ['CUT THE SHADOW', 'AND THE BEAST FALLS']);
		}
		if (cuts >= 3) announceOnce(run, `chain${cuts}`, [`ONE CUT, ${COUNT_WORDS[Math.min(9, cuts)]} SHADOWS`]);
	}
	if (run.monsters.length === 0 && !run.room.cleared) clearRoom(run);
	return hits;
}

// Go down the stairs.
function descend(run) {
	run.lantern.flame = Math.max(70, run.lantern.flame);
	run.hero.draughts = Math.max(2, run.hero.draughts);
	run.hero.keys = 0;
	run.state = 'play';
	startFloor(run, run.floorIndex + 1);
}

function startFloor(run, index) {
	run.floorIndex = index;
	run.floor = digFloor(run.seed, index);
	run.floorTally = newTally();
	run.waiting = [];
	run.banner = null;
	run.room = null;
	run.told.delete('door');
	run.hero.x = 640;
	run.hero.y = 470;
	enterRoom(run, run.floor.entryRoom);
	announce(run, [FLOORS[index].name.toUpperCase()], { seconds: 1.8 });
}

function stepPages(run, intent) {
	if (intent.restart && (run.state === 'dead' || run.state === 'won')) {
		const fresh = beginRun(Math.floor(run.rand() * 1e9) + 1);
		Object.assign(run, fresh, { state: 'play' });
	} else if (intent.confirm && run.state === 'title') run.state = 'play';
	else if (intent.confirm && run.state === 'report') descend(run);
}

function stepBanner(run, dt) {
	if (run.banner) {
		run.banner.age += dt;
		if (run.banner.age > run.banner.seconds) run.banner = null;
	} else if (run.waiting.length > 0 && run.room.cleared) run.banner = run.waiting.shift();
	const goal = run.banner ? 80 : 0;
	run.viewY += Math.max(-480 * dt, Math.min(480 * dt, goal - run.viewY));
}

// Presses made while a cut holds the world still are kept for the next tick that heeds them.
function keepPresses(kept, intent) {
	const presses = { ...intent };
	for (const press of ['dodge', 'use', 'lantern', 'drink', 'charm', 'click']) presses[press] ||= kept[press];
	return presses;
}

function heedIntent(run, intent) {
	const { hero, lantern } = run;
	const aim = intent.aim ?? guessAim(run, intent);
	aimHero(hero, aim.x, aim.y);
	if (intent.dodge) startDodge(hero, intent);
	const near = intent.use || intent.click ? thingInReach(run) : null;
	if (intent.click) {
		const taken = near && Math.hypot(near.x - intent.click.x, near.y - intent.click.y) < 90;
		if (taken) useThing(run, near);
		else hero.swingWish = HOLD_SECONDS;
	}
	if (intent.use && near) useThing(run, near);
	else if (intent.use || intent.lantern) {
		if (lantern.state === 'carried') {
			const spot = intent.aim ?? aim.throwTo;
			throwLantern(lantern, hero, spot.x, spot.y, run.blocks);
		} else recallLantern(lantern);
	}
	if (intent.drink && drinkDraught(hero)) popText(run, hero.x, hero.y - 120, '+40', 'find', 0.9);
	if (intent.charm && hero.charm === 'shadestep' && hero.charmWait <= 0) {
		const step = stepThroughShadow(hero, shadowsOf(run), aim.x, aim.y, run.blocks);
		if (step) {
			hero.charmWait = GEAR.shadestep.cooldown;
			hero.safe = Math.max(hero.safe, 0.35);
			step.owner.stunned = Math.max(step.owner.stunned, step.owner.kind === 'abbot' ? 0 : 1);
			addEffect(run, 'sink', { ...step.start, life: 0.45 });
			addEffect(run, 'sink', { x: hero.x, y: hero.y, life: 0.45 });
		}
	}
	if (hero.swingWish > 0) {
		hero.swingWish -= 1 / 60;
		if (!hero.swing && hero.dodge <= 0) {
			hero.swing = { t: 0, landed: false };
			hero.swingWish = 0;
		}
	}
}

// Without a mouse the hero aims at the nearest shadow in reach, then the nearest beast, then straight ahead.
function guessAim(run, intent) {
	const { hero } = run;
	const reach = GEAR[hero.blade].reach;
	let nearest = null;
	let gap = Infinity;
	for (const monster of run.monsters) {
		const d = Math.hypot(monster.x - hero.x, monster.y - hero.y);
		if (d < gap) [gap, nearest] = [d, monster];
	}
	if (!nearest) {
		const push = Math.hypot(intent.moveX, intent.moveY);
		const [x, y] = push > 0 ? [intent.moveX / push, intent.moveY / push] : [hero.aimX, hero.aimY];
		const ahead = { x: hero.x + x * 260, y: hero.y + y * 260 };
		return { ...ahead, throwTo: ahead };
	}
	const beyond = Math.min(400, gap + 140) / Math.max(1, gap);
	const throwTo = { x: hero.x + (nearest.x - hero.x) * beyond, y: hero.y + (nearest.y - hero.y) * beyond };
	let best = null;
	let bestGap = reach;
	for (const shadow of shadowsOf(run)) {
		if (shadow.light.carried) continue;
		for (const t of [0.2, 0.5, 0.8, 1]) {
			const p = shadowPoint(shadow, t, 0);
			const d = Math.hypot(p.x - hero.x, p.y - hero.y);
			if (d < bestGap) [bestGap, best] = [d, p];
		}
	}
	return { ...(best ?? { x: nearest.x, y: nearest.y }), throwTo };
}

function stepSwing(run, dt) {
	const { hero } = run;
	if (!hero.swing) return;
	const gear = GEAR[hero.blade];
	hero.swing.t += dt;
	if (!hero.swing.landed && hero.swing.t >= gear.windUp) {
		const hits = strike(run);
		hero.swing.landed = hits.length > 0 || hero.swing.t >= gear.windUp + gear.active;
	}
	if (hero.swing && hero.swing.t >= gear.windUp + gear.active + gear.recovery) hero.swing = null;
}

function applyHit(run, hit) {
	const { monster } = hit;
	const { hero, floorTally } = run;
	const byShadow = hit.kind === 'shadow';
	monster.health -= hit.damage;
	if (byShadow) {
		monster.flash = 0.14;
		monster.recoil = 1;
		floorTally.bestCut = Math.max(floorTally.bestCut, hit.damage);
		if (hit.pins) {
			monster.pinned = Math.max(monster.pinned, monster.warden || monster.kind === 'abbot' ? 0.7 : hit.pins);
			addEffect(run, 'nail', { x: hit.x, y: hit.y, owner: monster, life: monster.pinned });
		}
		if (hit.from) addEffect(run, 'link', { x: hit.from.x, y: hit.from.y, x2: hit.x, y2: hit.y, life: 0.5 });
		const across = Math.atan2(hit.shadow.uy, hit.shadow.ux) + Math.PI / 2 + 0.25;
		addEffect(run, 'cut', { x: hit.x, y: hit.y, t: hit.t, angle: across, shadow: hit.shadow, owner: monster, chained: Boolean(hit.from), life: 0.5 });
		feedFlame(run.lantern, 1.5);
	} else {
		addEffect(run, 'chips', { x: monster.x - hero.aimX * monster.r, y: monster.y - monster.h * 0.35, angle: Math.atan2(-hero.aimY, -hero.aimX), life: 0.35 });
		if (monster.kind === 'kilnback') hurt(run, 4, monster.x, monster.y);
	}
	popText(run, monster.x, monster.y - monster.h - 14, ...(byShadow ? [`-${hit.damage}`, 'shadow', 0.9] : [`${hit.damage}`, 'body', 0.6]));
	if (monster.health > 0) return;
	run.monsters = run.monsters.filter((other) => other !== monster);
	floorTally.beasts += 1;
	if (byShadow) {
		floorTally.byShadow += 1;
		feedFlame(run.lantern, 6);
	}
	run.room.husks.push({ kind: monster.kind, x: monster.x, y: monster.y, size: monster.size, warden: monster.warden, face: monster.face });
	addEffect(run, 'burst', { x: monster.x, y: monster.y - monster.h * 0.4, r: monster.r, life: 0.7 });
}

function clearRoom(run) {
	const { room, hero } = run;
	room.cleared = true;
	const { kind } = room;
	if (kind === 'skirmish') {
		if (room.id === run.floor.keyRoom) dropLoot(run, 'key', 640, 420);
		const luck = run.rand();
		if (luck < 0.45) dropLoot(run, 'draught', 560, 440);
		else if (luck < 0.7) dropLoot(run, 'whetstone', 720, 440);
		else if (luck < 0.9) dropLoot(run, 'waxheart', 720, 440);
	} else if (kind === 'forge') {
		const wanted = ['harrow', 'nailspear'].filter((gear) => gear !== hero.blade);
		const first = wanted[Math.floor(run.rand() * wanted.length)];
		const second = hero.charm ? wanted.find((gear) => gear !== first) ?? 'whetstone' : 'shadestep';
		dropLoot(run, first, 540, 430, 1);
		dropLoot(run, second, 740, 430, 1);
		announceOnce(run, `forge${run.floorIndex}`, ['TAKE ONE, LEAVE ONE']);
	} else if (kind === 'vault') {
		scatter(run, [hero.blade === 'harrow' ? 'nailspear' : 'harrow', 640, 400], ['whetstone', 540, 440], ['waxheart', 740, 440]);
	} else if (kind === 'warden') {
		scatter(run, ['waxheart', 500, 430], ['draught', 780, 430], ['whetstone', 640, 470]);
		announce(run, [clearedLine(run)]);
	} else if (kind === 'boss') {
		endRun(run, 'won');
	} else if (run.floorIndex === FLOORS.length - 1) dropLoot(run, 'draught', 760, 440);
}

const scatter = (run, ...finds) => finds.forEach(([kind, x, y]) => dropLoot(run, kind, x, y));
const clearedLine = (run) => `FLOOR ${run.floorIndex + 1} OF ${FLOORS.length} CLEARED`;

function useThing(run, near) {
	const { hero } = run;
	if (near.type === 'gear') {
		const { item } = near;
		run.loot = run.loot.filter((other) => other !== item && !(item.pair && other.pair === item.pair));
		const { slot } = GEAR[item.kind];
		if (hero[slot]) dropLoot(run, hero[slot], item.x, item.y);
		hero[slot] = item.kind;
		hero.swing = null;
		announceOnce(run, `gear-${item.kind}`, [`${GEAR[item.kind].name.toUpperCase()} TAKEN`]);
	} else if (near.type === 'door') openDoor(run, near.door);
	else {
		endRun(run, 'report');
		announce(run, [clearedLine(run)], { seconds: Infinity });
	}
}

function openDoor(run, door) {
	if (door.locked) {
		if (run.hero.keys < 1) {
			run.note = 'locked';
			return;
		}
		run.hero.keys -= 1;
		door.locked = false;
	}
	enterRoom(run, door.to, oppositeSide(door.side));
}

function takeSmallFinds(run) {
	const { hero } = run;
	for (const item of run.loot) {
		if (GEAR[item.kind] || item.age < 0.3 || Math.hypot(item.x - hero.x, item.y - hero.y) > 40) continue;
		item.taken = true;
		if (item.kind === 'draught') hero.draughts += 1;
		if (item.kind === 'key') hero.keys += 1;
		if (item.kind === 'whetstone') hero.sharpness += 0.1;
		if (item.kind === 'waxheart') {
			hero.maxHealth += 10;
			hero.health = Math.min(hero.maxHealth, hero.health + 30);
		}
		if (item.pair) run.loot.forEach((other) => { other.taken = other.taken || other.pair === item.pair; });
		popText(run, item.x, item.y - 60, FINDS[item.kind], 'find', 1.2);
	}
	if (run.loot.some((item) => item.taken)) run.loot = run.loot.filter((item) => !item.taken);
}

function readDoors(run) {
	if (!run.room.cleared || run.told.has('door')) return;
	for (const door of run.room.doors) {
		const beyond = run.floor.rooms[door.to];
		const place = doorway(door);
		if (!isGreat(beyond) || beyond.entered || Math.hypot(place.x - run.hero.x, place.y - run.hero.y) > 400) continue;
		run.told.add('door');
		announce(run, ['READ THE DOOR’S SHADOW'], { card: 'atlas', seconds: 3 });
	}
}

function walkThroughDoors(run) {
	if (!run.room.cleared || run.fade > 0.4) return;
	const { hero } = run;
	for (const door of run.room.doors) {
		const place = doorway(door);
		const outward = (place.x - hero.x) * place.dx + (place.y - hero.y) * place.dy;
		const sideways = Math.abs((place.x - hero.x) * place.dy) + Math.abs((place.y - hero.y) * place.dx);
		if (outward > 27 || sideways > 52 || hero.vx * place.dx + hero.vy * place.dy < 100) continue;
		openDoor(run, door);
		return;
	}
}

function monsterSenses(run) {
	return {
		hero: run.hero, lantern: run.lantern, light: lanternAsLight(run.lantern), heroShadow: heroShadowOf(run),
		blocks: run.blocks, rand: run.rand, time: run.time, monsters: run.monsters,
		drinkFlame: (amount) => feedFlame(run.lantern, -amount),
		shake: (amount) => { run.shake = Math.max(run.shake, amount); },
		landed: (mark) => addEffect(run, 'ring', { x: mark.x, y: mark.y, r: mark.r, life: 0.3 }),
		hurtHero: (damage, x, y) => hurt(run, damage, x, y),
	};
}

// The one way the hero is hurt, by anything at (x, y). At 0 health the run ends.
function hurt(run, damage, x, y) {
	const { hero } = run;
	if (run.state !== 'play' || !hurtHero(hero, damage)) return false;
	run.shake = Math.max(run.shake, 5);
	popText(run, hero.x, hero.y - 120, `-${damage}`, 'hurt', 0.8);
	addEffect(run, 'chips', { x: hero.x, y: hero.y - 50, angle: Math.atan2(hero.y - y, hero.x - x), life: 0.35 });
	if (hero.health <= 0) endRun(run, 'dead');
	return true;
}

// Leave play for the report or an end page, and add this floor to the run's tally.
function endRun(run, state) {
	Object.assign(run, { state, banner: null, waiting: [], fx: [] });
	for (const key of ['rooms', 'fights', 'fightSeconds', 'beasts', 'byShadow']) run.tally[key] += run.floorTally[key];
	run.tally.bestCut = Math.max(run.tally.bestCut, run.floorTally.bestCut);
}

function announceOnce(run, key, lines) {
	if (run.told.has(key)) return;
	run.told.add(key);
	announce(run, lines);
}

function addEffect(run, kind, details) {
	run.fx.push({ kind, age: 0, born: run.tick, ...details });
}

function popText(run, x, y, text, tone, life) {
	addEffect(run, 'number', { x, y, text, tone, life });
}

function newTally() {
	return { rooms: 0, fights: 0, fightSeconds: 0, beasts: 0, byShadow: 0, bestCut: 0 };
}

// Everything laid over the dungeon: vitals, gear bar, minimap, boss bar, satchel, map, floor report and end pages.

import { GEAR, TEMPERS } from './gearEffects.js';
import { FLOORS, isGreat } from './floorGenerator.js';
import { thingInReach } from './runRules.js';
import { INK, box, disc, nib, strokePath } from './roomPainter.js';
import { paintIcon } from './creaturePainter.js';
import { DISPLAY_FONT, outlined, fitHeadline } from './lightAndShadowPainter.js';

const BONE = '#F2E3BF';
const WAX = '#F0B84A';
const BRONZE = '#A9803A';
const STONE = '#C9AE78';
const SLOT = 100;
const SLOTS = 5;
const BAR_X = 640 - (SLOT * SLOTS + 32) / 2;
const BAR_Y = 692;
const BAG = { x: 476, y: 550, size: 118, step: 130 };
let ctx = null;

export function paintHud(canvas, run) {
	ctx = canvas;
	if (run.state === 'title') return paintTitle(run);
	paintVitals(run, 16, 14);
	panel(1040, 14, 224, 172);
	box(ctx, BRONZE, 1043, 17, 218, 28);
	label(`MAP · FL ${run.floorIndex + 1}/${FLOORS.length}`, 1152, 39, 22, '#FFF6DC', 'center', 3);
	paintFloorPlan(run, 1048, 48, 208, 134, 60);
	paintBoss(run);
	paintGearBar(run);
	if (run.satchel) paintSatchel(run);
	else if (run.atlas) {
		dim();
		panel(250, 130, 780, 540);
		label(FLOORS[run.floorIndex].name, 640, 180, 36, WAX, 'center');
		paintFloorPlan(run, 264, 190, 752, 420, 150);
		label('M  close the map', 640, 650, 22, BONE, 'center');
	} else if (run.state === 'play') paintPrompt(run);
	else paintTally(run);
}

// The gear slot under a point on the canvas, 0 to 4, or -1.
export function slotAt(x, y) {
	const slot = Math.floor((x - BAR_X) / (SLOT + 8));
	return y >= BAR_Y && y <= BAR_Y + SLOT && slot >= 0 && slot < SLOTS ? slot : -1;
}

// The bag cell under a point on the canvas, 0 to 5, or -1.
export function satchelCellAt(x, y) {
	const cell = Math.floor((x - BAG.x) / BAG.step);
	return y >= BAG.y && y <= BAG.y + BAG.size && cell >= 0 && cell < 6 ? cell : -1;
}

// The satchel: blade and temper, lens, charm, what the numbers come to, and the bag. The numbers of the
// bagged blade that is picked stand beside those of the blade in hand.
function paintSatchel({ hero, satchel }) {
	const blade = GEAR[hero.blade];
	const picked = GEAR[hero.bag[satchel.pick]];
	box(ctx, 'rgba(8,10,14,0.2)', 0, 0, 1280, 684);
	box(ctx, '#14191D', 452, 10, 818, 674);
	nib(ctx, WAX, 5);
	ctx.strokeRect(452, 10, 818, 674);
	label('SATCHEL', 476, 70, 62, WAX, 'left', 4);
	[['whetstone', hero.whetstones], ['waxheart', hero.waxhearts], ['draught', hero.draughts], ['key', hero.keys]].forEach(([icon, count], i) => {
		paintIcon(ctx, icon, 862 + i * 106, 48, 50);
		label(count, 892 + i * 106, 62, 40, BONE, 'left');
	});
	card(476, 88, 768, 172, blade.colour);
	paintIcon(ctx, hero.blade, 562, 174, 140);
	fitted(blade.name.toUpperCase(), 654, 148, 574, 58, blade.colour ?? BONE);
	[TEMPERS[blade.temper]?.rule, blade.rule].filter(Boolean).forEach((line, i) => fitted(line, 654, 196 + i * 42, 574, 36, BONE));
	[[hero.lens, 'no lens yet'], [hero.charm, 'no charm yet']].forEach(([id, none], i) => {
		card(476 + i * 390, 272, 378, 88, GEAR[id]?.colour);
		if (id) paintIcon(ctx, id, 528 + i * 390, 316, 70);
		label(GEAR[id]?.name ?? none, 580 + i * 390, 330, 42, id ? BONE : '#8C8272', 'left');
	});
	const cut = (gear) => gear?.damage && Math.round(gear.damage * hero.sharpness);
	const stats = [['CUT', cut(blade), cut(picked)], ['SEVER', cut(blade) * 2, cut(picked) * 2], ['REACH', blade.reach, picked?.reach], ['HEALTH', hero.maxHealth]];
	stats.forEach(([word, value, other], i) => {
		const x = 476 + i * 194;
		const change = other && other !== value;
		card(x, 372, 186, 112);
		label(word, x + 93, 404, 28, STONE, 'center');
		label(value, x + (change ? 48 : 93), 466, change ? 44 : 60, BONE, 'center');
		if (change) label(`▸${other}`, x + 132, 466, 44, other > value ? '#8FE08A' : '#FF8A7A', 'center');
	});
	const about = picked ? `${picked.name}: ${(TEMPERS[picked.temper] ?? picked).rule}` : 'Blades and lenses you find land here.';
	fitted(about, 476, 530, 768, 36, picked?.colour ?? BONE);
	for (let i = 0; i < 6; i++) {
		const x = BAG.x + i * BAG.step;
		const id = hero.bag[i];
		card(x, BAG.y, BAG.size, BAG.size, i === satchel.pick ? '#FFF6DC' : GEAR[id]?.colour);
		if (id) paintIcon(ctx, id, x + 62, BAG.y + 64, 92);
		label(i + 1, x + 10, BAG.y + 30, 28, WAX, 'left', 3);
	}
	note('1-6 or click  wear   ·   I  close', 226, 660);
}

// The Abbot's bar hangs over the nave. The notch at half is where his crown catches fire.
function paintBoss(run) {
	const abbot = run.monsters.find((monster) => monster.kind === 'abbot');
	if (!abbot || run.state !== 'play') return;
	const roused = abbot.phase === 2;
	panel(332, 10, 696, 116);
	label('THE UNLIT ABBOT', 680, 63, 58, roused ? '#FF9A3C' : BONE, 'center', 5);
	bar(352, 78, 656, 34, abbot.health / abbot.maxHealth, roused ? '#FF6A1E' : '#D8343C');
	box(ctx, BONE, 678, 74, 4, 42);
	label(roused ? 'PHASE II' : 'PHASE I', 364, 105, 28, '#FFFFFF', 'left', 3);
	label(abbot.health, 996, 105, 28, '#FFFFFF', 'right', 3);
}

function paintVitals({ hero, lantern, floorIndex }, x, y) {
	panel(x, y, 304, 112);
	paintIcon(ctx, 'heart', x + 28, y + 30, 40);
	bar(x + 56, y + 14, 234, 32, hero.health / hero.maxHealth, '#D8343C');
	label(`${Math.ceil(hero.health)} / ${hero.maxHealth}`, x + 173, y + 39, 25, '#FFFFFF', 'center', 3);
	paintIcon(ctx, 'flame', x + 28, y + 68, 32);
	bar(x + 56, y + 57, 234, 18, lantern.flame / 100, WAX);
	label(`${floorIndex + 1}  ${FLOORS[floorIndex].name}`, x + 16, y + 101, 20, BONE, 'left');
}

// Rooms as chambers joined by corridors, cropped to the part of the lattice in use. Unexplored ones are only dashed.
function paintFloorPlan(run, x, y, wide, tall, most) {
	const known = run.floor.rooms.filter((room) => room.seen);
	const span = (axis) => [Math.min(...known.map((r) => r[axis])), Math.max(...known.map((r) => r[axis]))];
	const [left, right] = span('x');
	const [top, bottom] = span('y');
	const w = Math.min(most * 1.2, wide / (right - left + 1));
	const h = Math.min(most, tall / (bottom - top + 1));
	const at = (room) => [x + wide / 2 + (room.x - (left + right) / 2) * w, y + tall / 2 + (room.y - (top + bottom) / 2) * h];
	const thin = Math.max(3, h * 0.05);
	const dashed = (room) => ctx.setLineDash(room.entered ? [] : [thin * 2, thin * 1.6]);
	for (const a of known) {
		for (const b of known.filter((room) => room.id > a.id && a.doors.some((door) => door.to === room.id))) {
			const seen = a.entered && b.entered;
			dashed({ entered: seen });
			strokePath(ctx, seen ? STONE : '#97866A', seen ? thin * 3 : thin * 1.5, [at(a), at(b)]);
		}
	}
	for (const room of known) {
		const here = room === run.room;
		const [cx, cy] = at(room);
		const place = [cx - w * 0.35, cy - h * 0.34, w * 0.7, h * 0.68];
		box(ctx, here ? '#FFC24A' : room.entered ? STONE : '#24282A', ...place);
		dashed(room);
		nib(ctx, here ? '#FFF6DC' : room.entered ? INK : '#97866A', here ? thin * 1.6 : thin);
		ctx.strokeRect(...place);
		if (here) {
			disc(ctx, '#C8323A', cx + (run.hero.x / 1280 - 0.5) * w * 0.42, cy + (run.hero.y / 800 - 0.5) * h * 0.34, h * 0.2);
		} else if (['vault', 'warden', 'boss', 'forge'].includes(room.kind)) paintIcon(ctx, room.kind, cx, cy, h * 0.46);
	}
	ctx.setLineDash([]);
}

function paintGearBar(run) {
	const { hero, lantern } = run;
	const away = lantern.state !== 'carried';
	ctx.save();
	if (hero.y > 690 && Math.abs(hero.x - 640) < 320 && run.state === 'play') ctx.globalAlpha = 0.35;
	const slots = [
		[hero.blade, GEAR[hero.blade].name.split(' ').pop()], ['lantern', away ? 'THROWN' : 'Lantern'],
		[hero.charm, GEAR[hero.charm]?.name ?? 'no charm'], ['draught', `Draught ${hero.draughts}`], ['satchel', `Satchel ${hero.bag.length}`],
	];
	slots.forEach(([icon, name], i) => {
		const x = BAR_X + i * (SLOT + 8);
		panel(x, BAR_Y, SLOT, SLOT);
		if (icon) {
			ctx.save();
			if ((i === 1 && away) || (i === 3 && hero.draughts < 1)) ctx.globalAlpha *= 0.3;
			paintIcon(ctx, icon, x + 54, BAR_Y + 42, 66);
			ctx.restore();
		}
		if (i === 2) box(ctx, 'rgba(14,20,32,0.75)', x + 3, BAR_Y + 3, SLOT - 6, (SLOT - 6) * (hero.charmWait / GEAR.shadestep.cooldown));
		label('1234I'[i], x + 8, BAR_Y + 24, 22, WAX, 'left', 3);
		label(name, x + SLOT / 2, BAR_Y + 92, 18, GEAR[icon]?.colour ?? (i === 1 && away ? WAX : BONE), 'center', 3);
	});
	if (hero.keys > 0) {
		const x = BAR_X + SLOTS * (SLOT + 8);
		panel(x, BAR_Y + 30, 74, 70);
		paintIcon(ctx, 'key', x + 28, BAR_Y + 65, 48);
		label(hero.keys, x + 60, BAR_Y + 74, 24, BONE, 'center');
	}
	ctx.restore();
}

function paintPrompt(run) {
	const near = thingInReach(run);
	if (!near) return paintLesson(run);
	let text = 'E  go down the stairs';
	if (near.type === 'gear') {
		const { name, rule, temper } = GEAR[near.item.kind];
		text = `E  ${name}: ${TEMPERS[temper]?.rule ?? rule}`;
	} else if (near.type === 'door') {
		const beyond = run.floor.rooms[near.door.to];
		const waiting = beyond.roster.length;
		if (near.door.locked) text = run.hero.keys > 0 ? 'E  unlock the vault' : 'Sealed: find the vault key';
		else if (beyond.entered) text = 'E  go back';
		else text = waiting > 0 ? `E  open: ${waiting} shadow${waiting > 1 ? 's' : ''}${isGreat(beyond) ? ', 1 crowned' : ''}` : 'E  open: all still';
	}
	note(text, near.x, Math.min(660, near.y + 92), run.note === 'locked' ? '#FF9A8A' : BONE);
}

// Until the first cut lands, one line at a time teaches the throw and the cut.
function paintLesson(run) {
	if (run.told.has('cut')) return;
	if (run.room.cleared) note('WASD  walk through a lit door', 640, 660);
	else if (run.lantern.state === 'carried') note('E  throw your lantern PAST a beast: its shadow swings toward you', 640, 660);
	else note('LEFT CLICK  slash the glowing shadow, not the body', 640, 660, WAX);
}

function paintTitle(run) {
	dim();
	outlined(ctx, 'HEWSHADE', 640, 250, 150, BONE, 9);
	outlined(ctx, 'Cut the shadow and the beast falls.', 640, 312, 38, WAX, 5);
	panel(270, 356, 740, 270);
	const rows = [['lantern', 'E, Q or right click', 'throw or recall your lantern'], ['billhook', 'Left click', 'slash where you aim'], ['shadestep', 'WASD and Space', 'walk and dodge'], ['satchel', '1 2 3 4', 'gear   ·   I satchel   ·   M map']];
	rows.forEach(([icon, key, what], i) => {
		paintIcon(ctx, icon, 316, 396 + i * 62, 48);
		label(key, 356, 405 + i * 62, 24, WAX, 'left');
		label(what, 622, 405 + i * 62, 24, BONE, 'left');
	});
	if (run.tick % 80 < 56) outlined(ctx, 'Click or press Enter to go down', 640, 692, 32, BONE, 5);
}

// The page after a floor, and the one after the last of them.
function paintTally(run) {
	const floor = run.state === 'report';
	const tally = floor ? run.floorTally : run.tally;
	dim();
	const [head, line, key] = {
		report: [`FLOOR ${run.floorIndex + 1} CLEARED`, `Below lies ${FLOORS[run.floorIndex + 1]?.name}.`, 'E  go down'],
		won: ['THE GREAT LIGHT BURNS', 'The Abbot falls, and Orrow has its dawn.', 'R  begin again'],
		dead: ['YOUR LIGHT WENT OUT', `Floor ${run.floorIndex + 1}: ${FLOORS[run.floorIndex].name}`, 'R  begin again'],
	}[run.state];
	outlined(ctx, head, 640, 240, 78, WAX, 7);
	outlined(ctx, line, 640, 296, 32, BONE, 5);
	panel(260, 340, 760, 200);
	[['rooms', tally.rooms], ['beasts', tally.beasts], ['by shadow', tally.byShadow], ['severed', tally.severed], ['best cut', tally.bestCut]].forEach(([word, value], i) => {
		label(value, 340 + i * 150, 446, 72, BONE, 'center');
		label(word, 340 + i * 150, 496, 26, STONE, 'center');
	});
	outlined(ctx, key, 640, 620, 44, WAX, 6);
}

function panel(x, y, w, h) {
	box(ctx, 'rgba(23,27,30,0.92)', x, y, w, h);
	nib(ctx, BRONZE, 3);
	ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}

function card(x, y, w, h, edge = '#6B5636') {
	box(ctx, '#262C30', x, y, w, h);
	nib(ctx, edge, 4);
	ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
}

function bar(x, y, w, h, share, colour) {
	box(ctx, INK, x - 3, y - 3, w + 6, h + 6);
	box(ctx, '#3A3230', x, y, w, h);
	const full = w * Math.max(0, Math.min(1, share));
	box(ctx, colour, x, y, full, h);
	box(ctx, 'rgba(255,255,255,0.22)', x, y, full, h * 0.3);
}

function label(text, x, y, size, colour, align, edge = 0) {
	outlined(ctx, text, x, y, size, colour, edge, align);
}

function fitted(text, x, y, width, most, colour) {
	label(text, x, y, fitHeadline(ctx, text, width, most), colour, 'left');
}

function note(text, x, y, colour = BONE) {
	ctx.font = `bold 21px ${DISPLAY_FONT}`;
	const wide = ctx.measureText(text).width + 32;
	const left = Math.max(12, Math.min(1268 - wide, x - wide / 2));
	panel(left, y - 28, wide, 40);
	label(text, left + wide / 2, y, 21, colour, 'center');
}

function dim() {
	box(ctx, 'rgba(11,13,16,0.62)', 0, 0, 1280, 800);
}

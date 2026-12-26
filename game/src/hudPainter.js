// Everything laid over the dungeon: vitals, gear bar, minimap, headlines, atlas, floor report and end pages.

import { GEAR } from './gearEffects.js';
import { FLOORS, isGreat } from './floorGenerator.js';
import { thingInReach } from './runRules.js';
import { INK, box, disc, nib, path, ring } from './roomPainter.js';
import { paintIcon } from './creaturePainter.js';
import { DISPLAY_FONT, outlined } from './lightAndShadowPainter.js';

const BONE = '#F2E3BF';
const WAX = '#F0B84A';
const BASALT = 'rgba(23,27,30,0.9)';
const PARCHMENT = '#D9BF8A';
const PAPER_INK = '#2A1D14';
const SLOT = 100;
const BAR_X = 640 - (SLOT * 4 + 24) / 2;
const BAR_Y = 692;

export function paintHud(ctx, run) {
	if (run.state === 'title') return paintTitle(ctx, run);
	const banner = run.banner;
	const drop = banner && banner.lines.length === 1 ? 106 : 0;
	if (banner) paintBanner(ctx, banner);
	paintVitals(ctx, run, 16, 14 + drop);
	if (run.state === 'report') paintReport(ctx, run, 812, 128);
	else if (banner?.card === 'atlas') paintAtlas(ctx, run, 872, 124, 392, 330, 'FLOOR MAP');
	else paintMinimap(ctx, run, 1040, 14 + drop);
	paintBoss(ctx, run);
	paintGearBar(ctx, run);
	if (run.state === 'play' && !run.atlas) paintPrompt(ctx, run);
	if (run.atlas) {
		dim(ctx);
		paintAtlas(ctx, run, 250, 130, 780, 540, `FLOOR MAP · ${FLOORS[run.floorIndex].name}`);
		label(ctx, 'M  close the map', 640, 652, 20, PAPER_INK, 'center');
	}
	if (run.state === 'dead' || run.state === 'won') paintEnd(ctx, run);
	return null;
}

// The largest type, up to 96 px, that keeps a headline inside `width`.
export function fitHeadline(ctx, text, width, most = 96) {
	ctx.font = `bold 100px ${DISPLAY_FONT}`;
	return Math.min(most, Math.floor((width / ctx.measureText(text).width) * 100));
}

// The gear slot under a point on the canvas, 0 to 3, or -1.
export function slotAt(x, y) {
	if (y < BAR_Y || y > BAR_Y + SLOT) return -1;
	const slot = Math.floor((x - BAR_X) / (SLOT + 8));
	return slot >= 0 && slot < 4 && (x - BAR_X) % (SLOT + 8) <= SLOT ? slot : -1;
}

function paintBanner(ctx, banner) {
	const two = banner.lines.length > 1;
	const tall = two ? 126 : 106;
	box(ctx, '#171B1E', 0, 0, 1280, tall);
	box(ctx, WAX, 0, tall, 1280, 4);
	if (two) {
		outlined(ctx, banner.lines[0], 685, 66, fitHeadline(ctx, banner.lines[0], 690, 70), BONE, 6);
		outlined(ctx, banner.lines[1], 685, 114, fitHeadline(ctx, banner.lines[1], 690, 54), WAX, 6);
	} else {
		const size = fitHeadline(ctx, banner.lines[0], 1200);
		outlined(ctx, banner.lines[0], 640, 53 + size * 0.36, size, BONE, 6);
	}
}

function paintVitals(ctx, run, x, y) {
	const { hero, lantern } = run;
	panel(ctx, x, y, 304, 112);
	paintIcon(ctx, 'heart', x + 28, y + 30, 40);
	bar(ctx, x + 56, y + 14, 234, 32, hero.health / hero.maxHealth, '#D8343C');
	label(ctx, `${Math.ceil(hero.health)} / ${hero.maxHealth}`, x + 173, y + 39, 25, '#FFFFFF', 'center', 3);
	paintIcon(ctx, 'flame', x + 28, y + 68, 32);
	bar(ctx, x + 56, y + 57, 234, 18, lantern.flame / 100, WAX);
	label(ctx, `${run.floorIndex + 1}  ${FLOORS[run.floorIndex].name}`, x + 16, y + 101, 20, BONE, 'left');
}

function paintMinimap(ctx, run, x, y) {
	panel(ctx, x, y, 224, 172);
	box(ctx, '#A9803A', x + 3, y + 3, 218, 28);
	label(ctx, `MAP · FL ${run.floorIndex + 1}/${FLOORS.length}`, x + 112, y + 25, 22, '#FFF6DC', 'center', 3);
	paintFloorPlan(ctx, run, roomCells(run, x + 8, y + 34, 208, 134, 60), '#C9AE78', '#97866A');
}

// The same floor plan on parchment, large enough to read across a table.
function paintAtlas(ctx, run, x, y, wide, tall, title) {
	sheet(ctx, x, y, wide, tall);
	label(ctx, title, x + wide / 2, y + 44, 32, PAPER_INK, 'center');
	box(ctx, '#A9803A', x + 24, y + 55, wide - 48, 3);
	paintFloorPlan(ctx, run, roomCells(run, x + 14, y + 62, wide - 28, tall - (tall > 400 ? 120 : 74), 150), '#A47A42', PAPER_INK);
}

// Rooms as chambers joined by corridors. Unexplored ones are only a dashed outline.
function paintFloorPlan(ctx, run, { rooms, links }, stone, faint) {
	const thin = Math.max(3, rooms[0].h * 0.07);
	const dash = [thin * 2, thin * 1.6];
	for (const [a, b] of links) {
		const known = a.room.entered && b.room.entered;
		if (known) link(ctx, a, b, thin * 5, PAPER_INK);
		else ctx.setLineDash(dash);
		link(ctx, a, b, known ? thin * 3 : thin * 1.5, known ? stone : faint);
		ctx.setLineDash([]);
	}
	for (const { room, cx, cy, w, h } of rooms) {
		const here = room === run.room;
		const place = [cx - w / 2, cy - h / 2, w, h];
		box(ctx, here ? '#FFC24A' : room.entered ? stone : faint === PAPER_INK ? PARCHMENT : '#24282A', ...place);
		if (here) {
			nib(ctx, PAPER_INK, thin * 4);
			ctx.strokeRect(...place);
		}
		nib(ctx, here ? '#FFF6DC' : room.entered ? PAPER_INK : faint, here ? thin * 1.6 : thin);
		if (!room.entered) ctx.setLineDash(dash);
		ctx.strokeRect(...place);
		ctx.setLineDash([]);
		if (here) {
			dot(ctx, cx + (run.hero.x / 1280 - 0.5) * w * 0.6, cy + (run.hero.y / 800 - 0.5) * h * 0.5, h * 0.24);
		} else if (['vault', 'warden', 'boss', 'forge'].includes(room.kind)) paintIcon(ctx, room.kind, cx, cy, h * 0.66);
	}
}

// Lay the known rooms out inside a box, cropped to the part of the lattice in use.
function roomCells(run, x, y, wide, tall, most) {
	const known = run.floor.rooms.filter((room) => room.seen);
	const span = (axis) => [Math.min(...known.map((r) => r[axis])), Math.max(...known.map((r) => r[axis]))];
	const [left, right] = span('x');
	const [top, bottom] = span('y');
	const w = Math.min(most * 1.2, wide / (right - left + 1));
	const h = Math.min(most, tall / (bottom - top + 1));
	const x0 = x + wide / 2 - (w * (right - left)) / 2;
	const y0 = y + tall / 2 - (h * (bottom - top)) / 2;
	const rooms = known.map((room) => ({ room, cx: x0 + (room.x - left) * w, cy: y0 + (room.y - top) * h, w: w * 0.7, h: h * 0.68 }));
	const links = rooms.flatMap((a) => rooms.filter((b) => b.room.id > a.room.id && a.room.doors.some((door) => door.to === b.room.id)).map((b) => [a, b]));
	return { rooms, links };
}

function paintGearBar(ctx, run) {
	const { hero, lantern } = run;
	const away = lantern.state !== 'carried';
	ctx.save();
	if (hero.y + run.viewY > 690 && Math.abs(hero.x - 640) < 270 && run.state === 'play') ctx.globalAlpha = 0.35;
	const slots = [
		[hero.blade, GEAR[hero.blade].name.split(' ')[0]],
		['lantern', away ? 'THROWN' : 'Lantern'],
		[hero.charm, hero.charm ? GEAR[hero.charm].name : 'no charm'],
		['draught', `Draught ${hero.draughts}`],
	];
	slots.forEach(([icon, name], i) => {
		const x = BAR_X + i * (SLOT + 8);
		panel(ctx, x, BAR_Y, SLOT, SLOT);
		if (icon) {
			ctx.save();
			if ((i === 1 && away) || (i === 3 && hero.draughts < 1)) ctx.globalAlpha *= 0.3;
			paintIcon(ctx, icon, x + 54, BAR_Y + 42, 66);
			ctx.restore();
		}
		if (i === 2 && hero.charmWait > 0) {
			const share = hero.charmWait / GEAR.shadestep.cooldown;
			box(ctx, 'rgba(14,20,32,0.75)', x + 3, BAR_Y + 3, SLOT - 6, (SLOT - 6) * share);
		}
		label(ctx, `${i + 1}`, x + 8, BAR_Y + 24, 20, WAX, 'left', 3);
		label(ctx, name, x + SLOT / 2, BAR_Y + 92, 17, i === 1 && away ? WAX : BONE, 'center', 3);
	});
	if (hero.keys > 0) {
		const x = BAR_X + 4 * (SLOT + 8);
		panel(ctx, x, BAR_Y + 30, 74, 70);
		paintIcon(ctx, 'key', x + 28, BAR_Y + 65, 48);
		label(ctx, `${hero.keys}`, x + 60, BAR_Y + 74, 24, BONE, 'center');
	}
	ctx.restore();
}

function paintPrompt(ctx, run) {
	const near = thingInReach(run);
	if (!near) return paintLesson(ctx, run);
	let text = 'E  go down the stairs';
	if (near.type === 'gear') {
		const { name, rule } = GEAR[near.item.kind];
		text = `E  ${name}: ${rule}`;
	} else if (near.type === 'door') {
		const beyond = run.floor.rooms[near.door.to];
		const waiting = beyond.roster.length;
		if (near.door.locked) text = run.hero.keys > 0 ? 'E  unlock the vault' : 'Sealed: find the vault key';
		else if (beyond.entered) text = 'E  go back';
		else text = waiting > 0 ? `E  open: ${waiting} shadow${waiting > 1 ? 's' : ''}${isGreat(beyond) ? ', 1 crowned' : ''}` : 'E  open: all still';
	}
	return note(ctx, text, near.x, Math.min(650, near.y + run.viewY + 62), run.note === 'locked' ? '#FF9A8A' : BONE);
}

// Until the first cut lands, one line at a time teaches the throw and the cut.
function paintLesson(ctx, run) {
	if (run.told.has('cut')) return;
	if (run.room.cleared) note(ctx, 'WASD  walk through a lit door', 640, 660, BONE);
	else if (run.lantern.state === 'carried') note(ctx, 'E  throw your lantern PAST a beast: its shadow swings toward you', 640, 660, BONE);
	else note(ctx, 'LEFT CLICK  slash the glowing shadow, not the body', 640, 660, WAX);
}

function paintBoss(ctx, run) {
	const abbot = run.monsters.find((monster) => monster.kind === 'abbot');
	if (!abbot || run.state !== 'play') return;
	panel(ctx, 380, 16, 520, 62);
	label(ctx, 'THE UNLIT ABBOT', 640, 42, 22, BONE, 'center');
	bar(ctx, 394, 50, 492, 18, abbot.health / abbot.maxHealth, '#D8343C');
}

function paintReport(ctx, run, x, y) {
	const tally = run.floorTally;
	sheet(ctx, x, y, 452, 530);
	const pace = tally.fights > 0 ? Math.round(tally.fightSeconds / tally.fights) : 0;
	const rows = [['door', tally.rooms, 'rooms'], ['shadowcut', tally.byShadow, 'by shadow'], ['harrow', tally.bestCut, 'best cut'], ['clock', `${pace}s`, 'per room']];
	rows.forEach(([icon, value, word], i) => {
		const rowY = y + 74 + i * 124;
		if (i > 0) box(ctx, '#B0915A', x + 28, rowY - 63, 396, 4);
		paintIcon(ctx, icon, x + 82, rowY, 96);
		label(ctx, `${value}`, x + 160, rowY + 30, 82, PAPER_INK, 'left');
		label(ctx, word, x + 424, rowY + 34, 26, '#6B4A2A', 'right');
	});
	if (run.state === 'report') note(ctx, 'E  go down', x + 226, y + 568, BONE);
}

function paintTitle(ctx, run) {
	dim(ctx);
	outlined(ctx, 'HEWSHADE', 640, 250, 150, BONE, 9);
	outlined(ctx, 'Cut the shadow and the beast falls.', 640, 312, 38, WAX, 5);
	sheet(ctx, 270, 356, 740, 270);
	const rows = [['lantern', 'E, Q or right click', 'throw or recall your lantern'], ['billhook', 'Left click', 'slash where you aim'], ['shadestep', 'WASD and Space', 'walk and dodge'], ['draught', '1 2 3 4', 'use a gear slot   ·   M map']];
	rows.forEach(([icon, key, what], i) => {
		const y = 396 + i * 62;
		paintIcon(ctx, icon, 316, y, 48);
		label(ctx, key, 356, y + 9, 24, PAPER_INK, 'left');
		label(ctx, what, 622, y + 9, 24, '#6B4A2A', 'left');
	});
	if (run.tick % 80 < 56) outlined(ctx, 'Click or press Enter to go down', 640, 692, 32, BONE, 5);
}

function paintEnd(ctx, run) {
	const { tally } = run;
	dim(ctx);
	const won = run.state === 'won';
	outlined(ctx, won ? 'THE GREAT LIGHT BURNS' : 'YOUR LIGHT WENT OUT', 640, 240, 78, won ? WAX : BONE, 7);
	outlined(ctx, won ? 'The Abbot falls, and Orrow has its dawn.' : `Floor ${run.floorIndex + 1} of ${FLOORS.length}: ${FLOORS[run.floorIndex].name}`, 640, 296, 32, BONE, 5);
	sheet(ctx, 320, 340, 640, 220);
	const facts = [['door', tally.rooms, 'rooms'], ['skirmish', tally.beasts, 'beasts'], ['shadowcut', tally.byShadow, 'by shadow'], ['harrow', tally.bestCut, 'best cut']];
	facts.forEach(([icon, value, word], i) => {
		const x = 400 + i * 160;
		paintIcon(ctx, icon, x, 396, 76);
		label(ctx, `${value}`, x, 496, 58, PAPER_INK, 'center');
		label(ctx, word, x, 532, 24, '#6B4A2A', 'center');
	});
	outlined(ctx, 'R  begin again', 640, 640, 44, WAX, 6);
}

function panel(ctx, x, y, w, h) {
	ctx.fillStyle = BASALT;
	nib(ctx, '#A9803A', 3);
	ctx.fillRect(x, y, w, h);
	ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}

function sheet(ctx, x, y, w, h) {
	box(ctx, INK, x - 5, y - 5, w + 10, h + 10);
	box(ctx, PARCHMENT, x, y, w, h);
	nib(ctx, '#A9803A', 3);
	ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
}

function bar(ctx, x, y, w, h, share, colour) {
	box(ctx, INK, x - 3, y - 3, w + 6, h + 6);
	box(ctx, '#3A3230', x, y, w, h);
	const full = w * Math.max(0, Math.min(1, share));
	box(ctx, colour, x, y, full, h);
	box(ctx, 'rgba(255,255,255,0.22)', x, y, full, h * 0.3);
}

function label(ctx, text, x, y, size, colour, align, edge = 0) {
	outlined(ctx, text, x, y, size, colour, edge, align);
}

function note(ctx, text, x, y, colour) {
	ctx.font = `bold 21px ${DISPLAY_FONT}`;
	const wide = ctx.measureText(text).width + 32;
	const left = Math.max(12, Math.min(1268 - wide, x - wide / 2));
	panel(ctx, left, y - 28, wide, 40);
	label(ctx, text, left + wide / 2, y, 21, colour, 'center');
}

function link(ctx, a, b, width, colour) {
	nib(ctx, colour, width);
	path(ctx, [[a.cx, a.cy], [b.cx, b.cy]]);
	ctx.stroke();
}

function dot(ctx, x, y, r) {
	disc(ctx, '#FFE3A1', x, y, r);
	nib(ctx, '#C8323A', r * 0.6);
	ring(ctx, x, y, r);
}

function dim(ctx) {
	box(ctx, 'rgba(11,13,16,0.62)', 0, 0, 1280, 800);
}

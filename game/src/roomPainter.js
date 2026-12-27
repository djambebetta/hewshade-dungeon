// Paints the stone of a room: floor slabs, walls, pillars, braziers, doorways, stairs and the light under each door.

import { doorway, isGreat, FLOORS } from './floorGenerator.js';
import { STAIRS } from './runRules.js';

export const INK = '#0E1420';
const ROOM_WIDE = 1280;
const ROOM_TALL = 800;
const baked = new Map();

export function roomPicture(run) {
	const { floorIndex, room } = run;
	const key = `${run.seed}/${floorIndex}/${room.id}`;
	if (!baked.has(key)) {
		if (baked.size > 6) baked.clear();
		const canvas = document.createElement('canvas');
		canvas.width = ROOM_WIDE;
		canvas.height = ROOM_TALL;
		const ctx = canvas.getContext('2d');
		const plan = FLOORS[floorIndex];
		const salt = room.id * 17 + floorIndex * 91;
		const tint = (amount) => shade(plan.stone, amount);
		paintSlabs(ctx, tint, salt);
		paintInlay(ctx, room, plan, tint);
		for (let row = 2; row < 9; row++) for (let column = 1; column < 15; column++) paintWear(ctx, plan, tint, column * 80, row * 80, column, row, salt);
		paintWalls(ctx, tint, salt);
		baked.set(key, canvas);
	}
	return baked.get(key);
}

export function paintDoors(ctx, run) {
	for (const door of run.room.doors) paintDoor(ctx, door, run.floor.rooms[door.to], run.room.cleared);
}

// The strip of light under a closed door, crossed by the shadows of the beasts that really wait inside.
export function paintDoorSpill(ctx, run, door, paintShade) {
	const beyond = run.floor.rooms[door.to];
	if (beyond.entered) return;
	const great = isGreat(beyond);
	const vault = beyond.kind === 'vault';
	const place = doorway(door);
	const near = great ? 150 : 56;
	const far = great ? 215 : 92;
	const long = great ? 300 : 150;
	pushTo(ctx, place.x, place.y);
	if (run.monsters.length > 0) ctx.globalAlpha = 0.45;
	ctx.rotate(Math.atan2(-place.dy, -place.dx) - Math.PI / 2);
	const glow = ctx.createLinearGradient(0, 0, 0, long);
	blend(glow, [[0, 'rgba(255,220,144,0.94)'], [0.7, 'rgba(255,196,112,0.78)'], [1, 'rgba(226,98,43,0)']]);
	fillPath(ctx, glow, [[-near, 0], [near, 0], [far, long], [-far, long]]);
	ctx.clip();
	const shown = vault ? ['chest'] : beyond.roster.slice(0, 3);
	if (beyond.kind === 'market') shown.push('chandler');
	for (let index = shown.length - 1; index >= 0; index -= 1) {
		const slot = shown.length === 3 ? [1, 0, 2][index] : index;
		const spread = shown.length === 1 ? 0 : slot / (shown.length - 1) - 0.5;
		const tall = great ? (index === 0 ? 212 : 140) : vault ? 64 : Math.min(118, 84 + index * 12);
		pushTo(ctx, spread * near * 1.5, -6);
		ctx.scale(1, -1);
		for (const [colour, swell] of [['#FFF0C4', 3], [INK, 0]]) paintShade(ctx, shown[index], tall, great && index === 0, colour, swell);
		ctx.restore();
	}
	ctx.restore();
}

export function paintPillar(ctx, square, stone) {
	const { x, y, size } = square;
	const top = y - 62;
	box(ctx, shade(stone, 0.52), x + 4, top + 50, size - 8, size + 10);
	box(ctx, shade(stone, 0.66), x + 4, top + 50, 22, size + 10);
	nib(ctx, INK, 3);
	for (let row = 0; row < 2; row++) line(ctx, x + 6, top + 82 + row * 32, x + size - 6, top + 82 + row * 32);
	box(ctx, shade(stone, 1.02), x - 2, top, size + 4, 54);
	box(ctx, shade(stone, 1.18), x + 6, top + 6, size - 12, 34);
	ctx.lineWidth = 4;
	ctx.strokeRect(x - 2, top, size + 4, 54);
	ctx.strokeRect(x + 4, top + 54, size - 8, size + 6);
}

export function paintBrazier(ctx, { x, y }, tick) {
	const side = x < 200 ? -1 : x > 1080 ? 1 : 0;
	pushTo(ctx, x + side * 26, y - 14);
	const glow = ctx.createRadialGradient(0, -30, 6, 0, -30, 120);
	blend(glow, [[0, 'rgba(255,190,96,0.75)'], [1, 'rgba(226,98,43,0)']]);
	box(ctx, glow, -120, -150, 240, 240);
	nib(ctx, INK, 7);
	for (const [colour, tall, wide] of [['#E2622B', 54, 21], ['#FFC24A', 38, 14], ['#FFF1C8', 20, 7]]) {
		const lean = (grain(tick >> 3, x, tall) - 0.5) * 12;
		fillPath(ctx, colour, [[-wide, -4], [-wide * 0.8, -tall * 0.5], [lean, -tall], [wide * 0.9, -tall * 0.45], [wide, -4]]);
		if (tall > 50) ctx.stroke();
	}
	fillPath(ctx, '#4A4038', [[-30, -8], [30, -8], [16, 16], [-16, 16]]);
	box(ctx, '#B07A3A', -30, -10, 60, 6);
	ctx.restore();
}

export function paintStairs(ctx) {
	const { x, y } = STAIRS;
	box(ctx, INK, x - 96, y - 66, 192, 112);
	['#A9C6CF', '#7E9BA6', '#56707C', '#34464F', '#1A242C'].forEach((colour, i) => box(ctx, colour, x - 84 + i * 9, y + 24 - i * 20, 168 - i * 18, 17));
	nib(ctx, '#B9A98A', 9);
	ctx.strokeRect(x - 96, y - 66, 192, 112);
	nib(ctx, INK, 3);
	ctx.strokeRect(x - 102, y - 72, 204, 124);
}

export function shade(colour, amount) {
	const value = parseInt(colour.slice(1), 16);
	const part = (shift) => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * amount)));
	return `rgb(${part(16)},${part(8)},${part(0)})`;
}

export function grain(a, b, c = 0) {
	let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Flagstones seen from above: square, flat, with thin dark joints, and here and there one slab as big as four.
function paintSlabs(ctx, tint, salt) {
	box(ctx, tint(0.78), 0, 0, ROOM_WIDE, ROOM_TALL);
	for (let row = 2; row < 9; row++) {
		for (let column = 1; column < 15; column++) {
			box(ctx, tint(1.12 + grain(column, row, salt) * 0.16), column * 80 + 1, row * 80 + 1, 77, 77);
		}
	}
	for (let row = 2; row < 8; row += 2) {
		for (let column = 1 + (row % 4) / 2; column < 14; column += 2) {
			if (grain(column, row, salt + 5) < 0.3) box(ctx, tint(1.14 + grain(row, column, salt) * 0.14), column * 80 + 1, row * 80 + 1, 157, 157);
		}
	}
}

// One pattern let into each floor, in the floor's own second colour: a runner down a hall, a seal where a warden
// waits, the Chandler's rug, or a frame or a diamond.
function paintInlay(ctx, room, plan, tint) {
	const [cx, cy] = [640, 440];
	const lay = (points) => {
		ctx.globalAlpha = 0.72;
		fillPath(ctx, plan.stain, points);
		ctx.globalAlpha = 0.8;
		for (const [colour, width] of [[tint(0.5), 9], [tint(1.7), 4]]) {
			nib(ctx, colour, width);
			path(ctx, points, true);
			ctx.stroke();
		}
	};
	const slab = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
	const diamond = (x, y, w, h) => [[x - w, y], [x, y - h], [x + w, y], [x, y + h]];
	ctx.save();
	if (room.kind === 'market') paintRug(ctx);
	else if (isGreat(room)) {
		ctx.globalAlpha = 0.55;
		disc(ctx, plan.stain, cx, cy, 230);
		ctx.globalAlpha = 0.8;
		for (const [r, width] of [[230, 8], [205, 3], [120, 6]]) {
			nib(ctx, tint(1.45), width);
			ring(ctx, cx, cy, r);
		}
		for (let i = 0; i < 12; i++) {
			const [ux, uy] = [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)];
			strokePath(ctx, tint(1.45), 4, [[cx + ux * 124, cy + uy * 124], [cx + ux * 202, cy + uy * 202]]);
		}
	} else if (room.template === 'hall' || room.template === 'pair') {
		lay(slab(84, 340, 1112, room.template === 'hall' ? 120 : 200));
		const middle = room.template === 'hall' ? 400 : cy;
		for (let x = 160; x < 1200; x += 160) lay(diamond(x, middle, 44, 34));
	} else if (room.template === 'four') {
		lay(slab(240, 280, 800, 24));
		lay(slab(240, 596, 800, 24));
		lay(diamond(cx, cy, 170, 110));
		lay(diamond(cx, cy, 90, 58));
	} else {
		lay(diamond(cx, cy, 400, 220));
		ctx.globalAlpha = 1;
		fillPath(ctx, tint(1.2), diamond(cx, cy, 320, 176));
		lay(diamond(cx, cy, 150, 82));
	}
	ctx.restore();
}

function paintRug(ctx) {
	for (let y = 344; y < 690; y += 14) for (const x of [198, 1066]) box(ctx, '#D8B878', x, y, 16, 5);
	for (const [colour, inset] of [['#2A1216', 0], ['#8E2F2A', 6], ['#D9A44A', 20], ['#6E2028', 27]]) box(ctx, colour, 210 + inset, 336 + inset, 860 - inset * 2, 354 - inset * 2);
	nib(ctx, '#D9A44A', 4);
	for (const x of [310, 640, 970]) {
		path(ctx, [[x - 90, 513], [x, 450], [x + 90, 513], [x, 576]], true);
		ctx.stroke();
	}
}

function paintWear(ctx, plan, tint, x, y, column, row, salt) {
	const luck = grain(column + 40, row, salt);
	if (luck < 0.06) {
		const [corner, inward] = luck < 0.03 ? [x + 78, -1] : [x + 2, 1];
		fillPath(ctx, tint(0.5), [[corner, y + 2], [corner + inward * 22, y + 2], [corner + inward * 10, y + 12], [corner, y + 20]]);
	} else if (luck < 0.2) {
		strokePath(ctx, tint(0.6), 2, [[x + 12, y + 14], [x + 32 + luck * 40, y + 34], [x + 40, y + 50], [x + 62, y + 70]]);
	} else if (luck > 0.86) {
		ctx.globalAlpha = 0.3;
		for (let i = 0; i < 5; i++) {
			disc(ctx, plan.stain, x + 14 + grain(column, i, salt) * 52, y + 14 + grain(row, i, salt + 3) * 52, 8 + i * 2, 5 + i);
		}
		ctx.globalAlpha = 1;
	}
}

// The north wall is the only one seen from the front: a pale cap, a dark face, and its shadow on the floor at its
// foot. Of the other three only the tops show.
function paintWalls(ctx, tint, salt) {
	box(ctx, tint(0.34), 0, 0, ROOM_WIDE, 160);
	for (let row = 0; row < 2; row++) {
		for (let column = -1; column < 9; column++) box(ctx, tint(0.4 + grain(column, row, salt + 9) * 0.08), column * 160 + row * 80 + 2, 44 + row * 58, 156, 55);
	}
	for (let x = 80; x <= 1200; x += 280) {
		box(ctx, tint(0.3), x - 24, 40, 48, 120);
		box(ctx, tint(0.52), x - 18, 40, 30, 120);
	}
	box(ctx, tint(1.02), 0, 0, ROOM_WIDE, 36);
	box(ctx, tint(1.3), 0, 32, ROOM_WIDE, 5);
	box(ctx, INK, 0, 37, ROOM_WIDE, 5);
	const foot = ctx.createLinearGradient(0, 160, 0, 212);
	blend(foot, [[0, 'rgba(14,20,32,0.82)'], [0.4, 'rgba(14,20,32,0.5)'], [1, 'rgba(14,20,32,0)']]);
	box(ctx, foot, 80, 160, 1120, 52);
	for (const x of [0, 1200]) {
		box(ctx, tint(0.46), x, 0, 80, ROOM_TALL);
		for (let row = 0; row < 10; row++) box(ctx, tint(0.58 + grain(x, row, salt) * 0.12), x + 4, row * 80 + 2, 72, 76);
		box(ctx, tint(1.02), x === 0 ? 72 : 1200, 160, 8, 560);
	}
	box(ctx, tint(0.46), 0, 720, ROOM_WIDE, 80);
	for (let column = 0; column < 16; column++) box(ctx, tint(0.58 + grain(column, 77, salt) * 0.12), column * 80 + 2, 730, 76, 66);
	box(ctx, tint(1.02), 72, 720, 1136, 8);
	nib(ctx, INK, 4);
	ctx.strokeRect(80, 160, 1120, 560);
}

function paintDoor(ctx, door, beyond, unlocked) {
	const place = doorway(door);
	const great = isGreat(beyond);
	const vault = beyond.kind === 'vault';
	const metal = vault ? '#4E8C7C' : great ? '#D79A3C' : '#B07A3A';
	if (door.side !== 'north') return paintSideDoor(ctx, place, metal, beyond, door.locked, unlocked);
	const wide = great ? 150 : 62;
	const high = great ? 118 : 112;
	pushTo(ctx, place.x, 160);
	for (const [grow, colour] of [[14, INK], [8, metal], [-8, INK]]) {
		arch(ctx, wide + grow, high + grow - 2);
		ctx.fillStyle = colour;
		ctx.fill();
	}
	ctx.save();
	arch(ctx, wide - 12, high - 14);
	ctx.clip();
	if (beyond.entered) {
		box(ctx, '#05070B', -wide, -high, wide * 2, high);
	} else {
		box(ctx, vault ? '#2C5A50' : '#5E3A22', -wide, -high, wide * 2, high);
		nib(ctx, INK, 4);
		for (let x = -wide; x <= wide; x += 24) line(ctx, x, -high, x, 0);
		line(ctx, 0, -high, 0, 0);
		box(ctx, metal, -wide, -high * 0.68, wide * 2, 9);
		ctx.fillRect(-wide, -high * 0.25, wide * 2, 9);
		box(ctx, '#FFE3A1', -wide, -7, wide * 2, 7);
	}
	ctx.restore();
	if (door.locked) paintSeal(ctx, 0, -high * 0.45, 26);
	if (great) paintCrown(ctx, 0, -high * 0.3, 1.7);
	if (!unlocked) paintBars(ctx, wide - 12, high - 30);
	ctx.restore();
}

function paintSideDoor(ctx, place, metal, beyond, locked, unlocked) {
	const half = isGreat(beyond) ? 92 : 62;
	pushTo(ctx, place.x, place.y);
	ctx.rotate(Math.atan2(place.dy, place.dx) - Math.PI / 2);
	box(ctx, INK, -half - 14, -6, half * 2 + 28, 92);
	box(ctx, metal, -half - 10, -4, 18, 84);
	ctx.fillRect(half - 8, -4, 18, 84);
	box(ctx, beyond.entered ? '#05070B' : beyond.kind === 'vault' ? '#2C5A50' : '#5E3A22', -half + 10, 4, half * 2 - 20, 76);
	if (!beyond.entered) {
		box(ctx, metal, -half + 10, 38, half * 2 - 20, 8);
		box(ctx, '#FFE3A1', -half + 10, 0, half * 2 - 20, 7);
	}
	if (locked) paintSeal(ctx, 0, 42, 24);
	if (isGreat(beyond)) paintCrown(ctx, 0, 60, 1.2);
	if (!unlocked) {
		ctx.fillStyle = '#7C8A90';
		for (let x = -half + 16; x < half - 10; x += 22) ctx.fillRect(x, -4, 9, 26);
	}
	ctx.restore();
}

function paintSeal(ctx, x, y, r) {
	disc(ctx, INK, x, y, r + 5);
	disc(ctx, '#7FC4B0', x, y, r);
	disc(ctx, INK, x, y - r * 0.2, r * 0.28);
	ctx.fillRect(x - r * 0.12, y - r * 0.1, r * 0.24, r * 0.62);
}

export function paintCrown(ctx, x, y, size, colour = '#F0B84A', edge = INK) {
	const points = [[-22, 0], [-26, -24], [-13, -12], [0, -32], [13, -12], [26, -24], [22, 0]];
	nib(ctx, edge, 3);
	ctx.lineJoin = 'round';
	fillPath(ctx, colour, points.map(([px, py]) => [x + px * size, y + py * size]));
	ctx.stroke();
}

function paintBars(ctx, wide, high) {
	ctx.lineCap = 'round';
	for (let x = -wide + 12; x < wide; x += 26) {
		for (const [colour, width] of [[INK, 11], ['#7C8A90', 6]]) strokePath(ctx, colour, width, [[x, -high], [x, -2]]);
	}
}

function arch(ctx, wide, high) {
	const spring = Math.min(high * 0.62, wide);
	ctx.beginPath();
	ctx.moveTo(-wide, 0);
	ctx.lineTo(-wide, -high + spring);
	ctx.quadraticCurveTo(-wide, -high, 0, -high);
	ctx.quadraticCurveTo(wide, -high, wide, -high + spring);
	ctx.lineTo(wide, 0);
	ctx.closePath();
}

function line(ctx, x1, y1, x2, y2) {
	path(ctx, [[x1, y1], [x2, y2]]);
	ctx.stroke();
}

export function box(ctx, colour, x, y, w, h) {
	ctx.fillStyle = colour;
	ctx.fillRect(x, y, w, h);
}

export function disc(ctx, colour, x, y, rx, ry = rx) {
	ctx.fillStyle = colour;
	ctx.beginPath();
	ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
	ctx.fill();
}

export function ring(ctx, x, y, rx, ry = rx) {
	ctx.beginPath();
	ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
	ctx.stroke();
}

export function pushTo(ctx, x, y) {
	ctx.save();
	ctx.translate(x, y);
}

export function path(ctx, points, closed = false) {
	ctx.beginPath();
	for (const [x, y] of points) ctx.lineTo(x, y);
	if (closed) ctx.closePath();
}

export function fillPath(ctx, colour, points) {
	path(ctx, points, true);
	ctx.fillStyle = colour;
	ctx.fill();
}

export function strokePath(ctx, colour, width, points) {
	nib(ctx, colour, width);
	path(ctx, points);
	ctx.stroke();
}

export function nib(ctx, colour, width) {
	ctx.strokeStyle = colour;
	ctx.lineWidth = width;
}

export function blend(gradient, stops) {
	for (const [at, colour] of stops) gradient.addColorStop(at, colour);
}

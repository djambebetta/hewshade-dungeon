// Paints the stone of a room: floor slabs, walls, pillars, doorways, stairs and the light under each door.

import { doorway, isGreat, FLOORS } from './floorGenerator.js';
import { STAIRS } from './runRules.js';

export const INK = '#0E1420';
const ROOM_WIDE = 1280;
const ROOM_TALL = 800;
const baked = new Map();

// The empty room, painted once and kept.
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
		paintSlabs(ctx, plan, salt);
		paintWalls(ctx, plan, salt);
		baked.set(key, canvas);
	}
	return baked.get(key);
}

// Every doorway of the room: arch, leaf, bars, seal or crown.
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
	ctx.rotate(Math.atan2(-place.dy, -place.dx) - Math.PI / 2);
	const glow = ctx.createLinearGradient(0, 0, 0, long);
	blend(glow, [[0, vault ? 'rgba(255,226,130,0.95)' : 'rgba(255,218,150,0.92)'], [0.65, vault ? 'rgba(240,184,74,0.55)' : 'rgba(240,170,90,0.6)'], [1, 'rgba(226,98,43,0)']]);
	path(ctx, [[-near, 0], [near, 0], [far, long], [-far, long]], true);
	ctx.fillStyle = glow;
	ctx.fill();
	ctx.clip();
	const shown = vault ? ['chest'] : beyond.roster.slice(0, 3);
	if (beyond.kind === 'forge') shown.push('anvil');
	// The crowned beast stands in the middle, its escort to either side.
	const order = shown.length === 3 ? [1, 0, 2] : shown.map((_, i) => i);
	order.forEach((index, slot) => {
		const spread = shown.length === 1 ? 0 : slot / (shown.length - 1) - 0.5;
		const tall = great ? (index === 0 ? 212 : 140) : vault ? 64 : Math.min(118, 84 + index * 12);
		pushTo(ctx, spread * near * 1.5, -6);
		ctx.scale(1, -1);
		paintShade(ctx, shown[index], tall, great && index === 0);
		ctx.restore();
	});
	ctx.restore();
}

// One pillar, drawn standing so that beasts can pass behind it.
export function paintPillar(ctx, square, stone) {
	const { x, y, size } = square;
	const top = y - 62;
	box(ctx, shade(stone, 0.52), x + 4, top + 50, size - 8, size + 10);
	box(ctx, shade(stone, 0.66), x + 4, top + 50, 22, size + 10);
	nib(ctx, INK, 3);
	for (let row = 0; row < 2; row += 1) line(ctx, x + 6, top + 82 + row * 32, x + size - 6, top + 82 + row * 32);
	box(ctx, shade(stone, 1.02), x - 2, top, size + 4, 54);
	box(ctx, shade(stone, 1.18), x + 6, top + 6, size - 12, 34);
	ctx.lineWidth = 4;
	ctx.strokeRect(x - 2, top, size + 4, 54);
	ctx.strokeRect(x + 4, top + 54, size - 8, size + 6);
}

// The open stair down, with cold air rising from the floor below.
export function paintStairs(ctx, tick) {
	const { x, y } = STAIRS;
	box(ctx, INK, x - 96, y - 66, 192, 112);
	['#A9C6CF', '#7E9BA6', '#56707C', '#34464F', '#1A242C'].forEach((colour, i) => box(ctx, colour, x - 84 + i * 9, y + 24 - i * 20, 168 - i * 18, 17));
	nib(ctx, '#B9A98A', 9);
	ctx.strokeRect(x - 96, y - 66, 192, 112);
	nib(ctx, INK, 3);
	ctx.strokeRect(x - 102, y - 72, 204, 124);
	for (let i = 0; i < 5; i += 1) {
		const rise = (tick * 0.6 + i * 26) % 130;
		ctx.globalAlpha = 0.3 * (1 - rise / 130);
		disc(ctx, '#A9C6CF', x - 64 + i * 32, y - 10 - rise, 20, 30);
	}
	ctx.globalAlpha = 1;
}

// Scale a #rrggbb colour's brightness.
export function shade(colour, amount) {
	const value = parseInt(colour.slice(1), 16);
	const part = (shift) => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * amount)));
	return `rgb(${part(16)},${part(8)},${part(0)})`;
}

// Repeatable grain from three whole numbers, 0 to 1.
export function grain(a, b, c = 0) {
	let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function paintSlabs(ctx, plan, salt) {
	box(ctx, shade(plan.stone, 0.45), 0, 0, ROOM_WIDE, ROOM_TALL);
	for (let row = 2; row < 9; row += 1) {
		const shift = row % 2 ? 40 : 0;
		for (let column = 0; column < 16; column += 1) {
			const x = column * 80 + shift;
			const y = row * 80;
			const tone = 0.93 + grain(column, row, salt) * 0.17;
			box(ctx, shade(plan.stone, tone), x + 2, y + 2, 76, 76);
			box(ctx, shade(plan.stone, tone * 1.12), x + 2, y + 2, 76, 4);
			box(ctx, shade(plan.stone, tone * 0.82), x + 2, y + 73, 76, 5);
			paintWear(ctx, plan, x, y, column, row, salt);
		}
	}
}

function paintWear(ctx, plan, x, y, column, row, salt) {
	const luck = grain(column + 40, row, salt);
	if (luck < 0.2) {
		ctx.fillStyle = shade(plan.stone, 0.5);
		ctx.beginPath();
		const corner = luck < 0.1 ? 78 : 2;
		const inward = luck < 0.1 ? -1 : 1;
		ctx.moveTo(x + corner, y + 2);
		ctx.lineTo(x + corner + inward * 22, y + 2);
		ctx.lineTo(x + corner + inward * 10, y + 12);
		ctx.lineTo(x + corner, y + 20);
		ctx.fill();
	} else if (luck < 0.34) {
		nib(ctx, shade(plan.stone, 0.6), 2);
		path(ctx, [[x + 12, y + 14], [x + 32 + luck * 40, y + 34], [x + 40, y + 50], [x + 62, y + 70]]);
		ctx.stroke();
	} else if (luck > 0.86) {
		ctx.fillStyle = plan.stain;
		ctx.globalAlpha = 0.3;
		for (let i = 0; i < 5; i += 1) {
			ctx.beginPath();
			ctx.ellipse(x + 14 + grain(column, i, salt) * 52, y + 14 + grain(row, i, salt + 3) * 52, 8 + i * 2, 5 + i, 0, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}
}

function paintWalls(ctx, plan, salt) {
	const { stone } = plan;
	box(ctx, shade(stone, 0.34), 0, 0, ROOM_WIDE, 160);
	for (let row = 0; row < 4; row += 1) {
		for (let column = -1; column < 17; column += 1) {
			const x = column * 80 + (row % 2) * 40;
			box(ctx, shade(stone, 0.58 + grain(column, row, salt + 9) * 0.16), x + 2, 22 + row * 34, 76, 31);
			box(ctx, shade(stone, 0.86), x + 2, 22 + row * 34, 76, 3);
		}
	}
	box(ctx, shade(stone, 0.3), 0, 0, ROOM_WIDE, 20);
	// The wall's foot throws a soft dark band on the floor.
	const foot = ctx.createLinearGradient(0, 160, 0, 190);
	blend(foot, [[0, 'rgba(14,20,32,0.6)'], [1, 'rgba(14,20,32,0)']]);
	box(ctx, foot, 80, 160, 1120, 30);
	for (const x of [0, 1200]) {
		box(ctx, shade(stone, 0.36), x, 0, 80, ROOM_TALL);
		for (let row = 0; row < 10; row += 1) {
			box(ctx, shade(stone, 0.44 + grain(x, row, salt) * 0.1), x + 5, row * 80 + 3, 70, 74);
		}
		box(ctx, shade(stone, 0.8), x === 0 ? 72 : 1200, 160, 8, 560);
	}
	box(ctx, shade(stone, 0.36), 0, 720, ROOM_WIDE, 80);
	for (let column = 0; column < 16; column += 1) {
		box(ctx, shade(stone, 0.44 + grain(column, 77, salt) * 0.1), column * 80 + 3, 731, 74, 64);
	}
	box(ctx, shade(stone, 0.8), 72, 720, 1136, 8);
	nib(ctx, INK, 4);
	ctx.strokeRect(80, 160, 1120, 560);
}

function paintDoor(ctx, door, beyond, unlocked) {
	const place = doorway(door);
	const great = isGreat(beyond);
	const vault = beyond.kind === 'vault';
	const metal = vault ? '#4E8C7C' : great ? '#D79A3C' : '#B07A3A';
	if (door.side !== 'north') {
		paintSideDoor(ctx, place, metal, beyond, door.locked, unlocked);
		return;
	}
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
	// Seen from above: the doorway cuts straight through the wall.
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

// The five-pointed crown that marks a warden's door and a warden's head.
export function paintCrown(ctx, x, y, size, colour = '#F0B84A', edge = INK) {
	const points = [[-22, 0], [-26, -24], [-13, -12], [0, -32], [13, -12], [26, -24], [22, 0]];
	path(ctx, points.map(([px, py]) => [x + px * size, y + py * size]), true);
	ctx.fillStyle = colour;
	nib(ctx, edge, 4);
	ctx.lineJoin = 'round';
	ctx.stroke();
	ctx.fill();
}

function paintBars(ctx, wide, high) {
	ctx.lineCap = 'round';
	for (let x = -wide + 12; x < wide; x += 26) {
		nib(ctx, INK, 11);
		line(ctx, x, -high, x, -2);
		nib(ctx, '#7C8A90', 6);
		line(ctx, x, -high, x, -2);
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

// Small brushes every painter shares: a filled box, an ellipse, a run of points, a line style, a gradient.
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

export function pushTo(ctx, x, y) {
	ctx.save();
	ctx.translate(x, y);
}

export function path(ctx, points, closed = false) {
	ctx.beginPath();
	for (const [x, y] of points) ctx.lineTo(x, y);
	if (closed) ctx.closePath();
}

export function nib(ctx, colour, width) {
	ctx.strokeStyle = colour;
	ctx.lineWidth = width;
}

export function blend(gradient, stops) {
	for (const [at, colour] of stops) gradient.addColorStop(at, colour);
}

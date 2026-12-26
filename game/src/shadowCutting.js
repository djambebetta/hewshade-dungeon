// The one rule of HEWSHADE: bodies are armour, shadows are flesh.
// This file knows the shape of a shadow and what a blade can cut.

const SAMPLE_STEP = 10;
const SAMPLES_ACROSS = [-1, -0.5, 0, 0.5, 1];

// The shadow a body throws away from a light, or null when the light does not reach it.
export function castShadow(light, body, blocks) {
	const dx = body.x - light.x;
	const dy = body.y - light.y;
	const d = Math.hypot(dx, dy);
	if (d < 1 || d > light.radius || wallBetween(light, body, blocks)) return null;
	const ux = dx / d;
	const uy = dy / d;
	const full = Math.min(3.6 * body.h, Math.max(0.6 * body.h, body.h * (0.55 + d / 170)));
	const w0 = 0.9 * body.r;
	const w1 = Math.min(3 * w0, w0 * (1 + full / Math.max(d, 60)));
	let len = 0;
	while (len < full) {
		const reach = body.r + len + SAMPLE_STEP;
		if (blocks(body.x + ux * reach, body.y + uy * reach)) break;
		len += SAMPLE_STEP;
	}
	return { owner: body, light, x: body.x, y: body.y, ux, uy, r: body.r, d, len: Math.min(len, full), full, w0, w1 };
}

// A point on the shadow: `t` runs 0 to 1 from the body's edge to the tip, `v` runs -1 to 1 across it.
export function shadowPoint(shadow, t, v) {
	const along = shadow.r + shadow.len * t;
	const side = v * halfWidth(shadow, t);
	return { x: shadow.x + shadow.ux * along - shadow.uy * side, y: shadow.y + shadow.uy * along + shadow.ux * side };
}

// True when (x, y) lies on the shadow, give or take `slack` pixels.
export function shadowCovers(shadow, x, y, slack = 0) {
	const dx = x - shadow.x;
	const dy = y - shadow.y;
	const along = dx * shadow.ux + dy * shadow.uy - shadow.r;
	if (along < -slack || along > shadow.len + slack) return false;
	const across = Math.abs(dy * shadow.ux - dx * shadow.uy);
	const t = Math.max(0, Math.min(1, along / Math.max(1, shadow.len)));
	return across <= halfWidth(shadow, t) + slack;
}

// Where a blade cuts one shadow, or null. The owner's body shields whatever lies behind it.
function cutPoint(blade, shadow) {
	let best = null;
	let bestScore = Infinity;
	for (const p of samplesOf(shadow)) {
		if (!bladeCovers(blade, p.x, p.y)) continue;
		if (segmentDistance(blade.x, blade.y, p.x, p.y, shadow.x, shadow.y) < shadow.r) continue;
		const score = Math.abs(turnFromAim(blade, p.x, p.y)) * 40 + Math.abs(p.v) * 30;
		if (score < bestScore) [bestScore, best] = [score, p];
	}
	return best;
}

// Every shadow a blade cuts, one cut per beast. With `chain`, a cut runs on into every shadow touching it.
export function cutShadows(blade, shadows, chain = false) {
	const cuts = [];
	const taken = new Set();
	for (const shadow of shadows) {
		if (taken.has(shadow.owner)) continue;
		const point = cutPoint(blade, shadow);
		if (!point) continue;
		taken.add(shadow.owner);
		cuts.push({ shadow, x: point.x, y: point.y, t: point.t, from: null });
	}
	if (!chain) return cuts;
	for (let i = 0; i < cuts.length; i += 1) {
		for (const shadow of shadows) {
			if (taken.has(shadow.owner) || !shadowsTouch(cuts[i].shadow, shadow)) continue;
			taken.add(shadow.owner);
			const middle = shadowPoint(shadow, 0.45, 0);
			cuts.push({ shadow, x: middle.x, y: middle.y, t: 0.45, from: cuts[i] });
		}
	}
	return cuts;
}

// True when a blade meets the body itself.
export function strikesBody(blade, body) {
	const d = Math.hypot(body.x - blade.x, body.y - blade.y);
	if (d <= body.r) return true;
	if (d - body.r > blade.reach) return false;
	const turn = Math.abs(turnFromAim(blade, body.x, body.y));
	if (blade.width) return turn < Math.PI / 2 && Math.sin(turn) * d <= blade.width + body.r;
	return turn <= blade.arc / 2 + Math.asin(Math.min(1, body.r / d));
}

// True when two shadows overlap or lie within six pixels of each other.
function shadowsTouch(a, b) {
	return samplesOf(a).some((p) => shadowCovers(b, p.x, p.y, 6)) || samplesOf(b).some((p) => shadowCovers(a, p.x, p.y, 6));
}

// True when a blade swung in any direction from (x, y) could cut this shadow.
export function shadowInReach(x, y, reach, shadow) {
	return cutPoint({ x, y, ax: 1, ay: 0, reach, arc: Math.PI * 2 }, shadow) !== null;
}

// True when a wall or pillar stands on the straight line between two points.
function wallBetween(a, b, blocks) {
	const d = Math.hypot(b.x - a.x, b.y - a.y);
	const steps = Math.ceil(d / 16);
	for (let i = 1; i < steps; i += 1) {
		if (blocks(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps)) return true;
	}
	return false;
}

function halfWidth(shadow, t) {
	return shadow.w0 + (shadow.w1 - shadow.w0) * t * (shadow.len / Math.max(1, shadow.full));
}

function samplesOf(shadow) {
	const points = [];
	for (let along = 0; along <= shadow.len; along += SAMPLE_STEP) {
		const t = along / Math.max(1, shadow.len);
		for (const v of SAMPLES_ACROSS) points.push({ ...shadowPoint(shadow, t, v), t, v });
	}
	return points;
}

function bladeCovers(blade, x, y) {
	const d = Math.hypot(x - blade.x, y - blade.y);
	if (d > blade.reach) return false;
	const turn = Math.abs(turnFromAim(blade, x, y));
	if (blade.width) return turn < Math.PI / 2 && Math.sin(turn) * d <= blade.width;
	return turn <= blade.arc / 2;
}

function turnFromAim(blade, x, y) {
	const dx = x - blade.x;
	const dy = y - blade.y;
	return Math.atan2(blade.ax * dy - blade.ay * dx, blade.ax * dx + blade.ay * dy);
}

function segmentDistance(ax, ay, bx, by, px, py) {
	const dx = bx - ax;
	const dy = by - ay;
	const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
	return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

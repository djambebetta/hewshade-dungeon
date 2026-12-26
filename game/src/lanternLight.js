// The lantern: carried, thrown, planted and called back, and how far its flame reaches.

const THROW_RANGE = 420;
const THROW_HEIGHT = 200;
const TRAIL_SECONDS = 1.5;
const FLIGHT_SECONDS = 0.35;
const RETURN_SECONDS = 0.28;
const CARRIED_DRAIN = 0.3;

export function newLantern(hero, flame = 100) {
	return { state: 'carried', x: hero.x, y: hero.y, z: 0, flame, t: 0, fromX: 0, fromY: 0, toX: 0, toY: 0, throwFromX: 0, throwFromY: 0, throwTrailTimer: 0 };
}

// Throw the lantern toward a point. Where it left the hand is kept while its trail of embers burns.
export function throwLantern(lantern, hero, x, y, blocks) {
	if (lantern.state !== 'carried') return false;
	const dx = x - hero.x;
	const dy = y - hero.y;
	const wanted = Math.min(THROW_RANGE, Math.hypot(dx, dy));
	const angle = Math.atan2(dy, dx);
	let reach = 0;
	while (reach < wanted) {
		const next = Math.min(wanted, reach + 8);
		if (blocks(hero.x + Math.cos(angle) * (next + 18), hero.y + Math.sin(angle) * (next + 18))) break;
		reach = next;
	}
	Object.assign(lantern, {
		state: 'flying', t: 0, fromX: hero.x, fromY: hero.y, throwFromX: hero.x, throwFromY: hero.y, throwTrailTimer: TRAIL_SECONDS,
		toX: hero.x + Math.cos(angle) * reach, toY: hero.y + Math.sin(angle) * reach,
	});
	return true;
}

export function recallLantern(lantern) {
	if (lantern.state !== 'planted' && lantern.state !== 'flying') return false;
	Object.assign(lantern, { state: 'returning', t: 0, fromX: lantern.x, fromY: lantern.y, throwTrailTimer: 0 });
	return true;
}

// A point on the last throw's arc: `t` runs 0 at the hand to 1 where it lands.
export function throwPoint(lantern, t) {
	const { throwFromX: x, throwFromY: y, toX, toY } = lantern;
	return { x: x + (toX - x) * t, y: y + (toY - y) * t, z: Math.sin(t * Math.PI) * THROW_HEIGHT };
}

export function stepLantern(lantern, hero, dt, plantedDrain) {
	lantern.throwTrailTimer = Math.max(0, lantern.throwTrailTimer - dt);
	const drain = lantern.state === 'carried' ? CARRIED_DRAIN : plantedDrain;
	lantern.flame = Math.max(0, lantern.flame - drain * dt);
	if (lantern.state === 'carried') {
		lantern.x = hero.x;
		lantern.y = hero.y;
		lantern.z = 0;
		return null;
	}
	if (lantern.state === 'planted') return null;
	const returning = lantern.state === 'returning';
	lantern.t = Math.min(1, lantern.t + dt / (returning ? RETURN_SECONDS : FLIGHT_SECONDS));
	const endX = returning ? hero.x : lantern.toX;
	const endY = returning ? hero.y : lantern.toY;
	lantern.x = lantern.fromX + (endX - lantern.fromX) * lantern.t;
	lantern.y = lantern.fromY + (endY - lantern.fromY) * lantern.t;
	lantern.z = Math.sin(lantern.t * Math.PI) * THROW_HEIGHT * (returning ? 0.45 : 1);
	if (lantern.t < 1) return null;
	lantern.state = returning ? 'carried' : 'planted';
	lantern.z = 0;
	return returning ? 'caught' : 'planted';
}

// The flame feeds the light: a full lantern reaches 450 px, a dying one still reaches 190.
export function lanternAsLight(lantern) {
	return { x: lantern.x, y: lantern.y, radius: 190 + 2.6 * lantern.flame, carried: lantern.state === 'carried' };
}

export function feedFlame(lantern, amount) {
	lantern.flame = Math.max(0, Math.min(100, lantern.flame + amount));
}

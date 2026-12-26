// The lantern: carried, thrown, planted and called back, and how far its flame reaches.

const THROW_RANGE = 420;
const FLIGHT_SECONDS = 0.35;
const RETURN_SECONDS = 0.28;
const CARRIED_DRAIN = 0.3;

// A lit lantern in the hero's hand.
export function newLantern(hero, flame = 100) {
	return { state: 'carried', x: hero.x, y: hero.y, z: 0, flame, t: 0, fromX: 0, fromY: 0, toX: 0, toY: 0 };
}

// Throw the lantern toward a point.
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
		state: 'flying', t: 0, fromX: hero.x, fromY: hero.y,
		toX: hero.x + Math.cos(angle) * reach, toY: hero.y + Math.sin(angle) * reach,
	});
	return true;
}

// Call the lantern back from anywhere in the room.
export function recallLantern(lantern) {
	if (lantern.state !== 'planted' && lantern.state !== 'flying') return false;
	Object.assign(lantern, { state: 'returning', t: 0, fromX: lantern.x, fromY: lantern.y });
	return true;
}

// Move a lantern in flight and burn its flame.
export function stepLantern(lantern, hero, dt, plantedDrain) {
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
	lantern.z = Math.sin(lantern.t * Math.PI) * 90;
	if (lantern.t < 1) return null;
	lantern.state = returning ? 'carried' : 'planted';
	lantern.z = 0;
	return returning ? 'caught' : 'planted';
}

// The flame feeds the light: a full lantern reaches 450 px, a dying one still reaches 190.
function lightRadius(lantern) {
	return 190 + 2.6 * lantern.flame;
}

// The lantern as a light source for casting shadows.
export function lanternAsLight(lantern) {
	return { x: lantern.x, y: lantern.y, radius: lightRadius(lantern), carried: lantern.state === 'carried' };
}

// Add or remove flame, kept between 0 and 100.
export function feedFlame(lantern, amount) {
	lantern.flame = Math.max(0, Math.min(100, lantern.flame + amount));
}

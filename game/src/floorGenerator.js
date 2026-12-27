// Digs the nine floors from a seed: rooms, doors, what waits inside and where a brazier burns on the wall.

const LATTICE_WIDE = 5;
const LATTICE_TALL = 4;

// One row to a floor. `lead` stands in every fight room; `dusk` is the colour of the dark between the lights.
export const FLOORS = [
	{ name: 'The Tallow Cellars', stone: '#94714C', stain: '#6B3F26', dusk: '#565260', rooms: 7, beasts: [4, 5], roster: ['gnarl', 'wickmoth', 'stilter'], lead: 'gnarl', warden: 'stilter', health: 1, damage: 1, drain: 1 },
	{ name: 'The Kiln Galleries', stone: '#A84E2C', stain: '#5E2418', dusk: '#5A4E58', rooms: 7, beasts: [4, 5], roster: ['gnarl', 'wickmoth', 'stilter', 'kilnback'], lead: 'kilnback', warden: 'kilnback', health: 1.2, damage: 1.1, drain: 1.2 },
	{ name: 'The Drowned Stair', stone: '#5E9488', stain: '#1F4F58', dusk: '#4C6068', rooms: 8, beasts: [5, 7], roster: ['gnarl', 'wickmoth', 'stilter', 'gnarl'], lead: 'stilter', warden: 'wickmoth', health: 1.4, damage: 1.2, drain: 1.35 },
	{ name: 'The Salt Cloister', stone: '#B4C6C6', stain: '#6F9AA8', dusk: '#535E72', rooms: 8, beasts: [5, 6], roster: ['gnarl', 'stilter', 'stitcher', 'stitcher'], lead: 'stitcher', warden: 'stitcher', health: 1.6, damage: 1.3, drain: 1.5 },
	{ name: 'The Wax Market', stone: '#C09A4C', stain: '#8A3A22', dusk: '#5C5460', rooms: 9, beasts: [5, 6], roster: ['gnarl', 'wickmoth', 'stilter', 'kilnback', 'stitcher'], lead: 'wickmoth', warden: 'gnarl', health: 1.8, damage: 1.4, drain: 1.65 },
	{ name: 'The Copper Undercroft', stone: '#8E7A55', stain: '#2F7C6C', dusk: '#525662', rooms: 10, beasts: [6, 8], roster: ['gnarl', 'wickmoth', 'stilter', 'kilnback'], lead: 'stilter', warden: 'stilter', health: 2, damage: 1.5, drain: 1.8 },
	{ name: 'The Bone Orchard', stone: '#B08E86', stain: '#6E3A44', dusk: '#5A5262', rooms: 10, beasts: [6, 8], roster: ['gnarl', 'stilter', 'stitcher', 'wickmoth'], lead: 'stitcher', warden: 'stitcher', health: 2.2, damage: 1.6, drain: 2 },
	{ name: 'The Black Foundry', stone: '#6A6A70', stain: '#B0461E', dusk: '#544C54', rooms: 10, beasts: [6, 8], roster: ['gnarl', 'stilter', 'stitcher', 'kilnback'], lead: 'kilnback', warden: 'kilnback', health: 2.4, damage: 1.7, drain: 2.2 },
	{ name: 'The Unlit Nave', stone: '#5F5A78', stain: '#2B2A44', dusk: '#454A62', rooms: 9, beasts: [6, 8], roster: ['gnarl', 'wickmoth', 'stilter', 'stitcher'], lead: 'stitcher', warden: 'abbot', health: 2.6, damage: 1.8, drain: 2.4 },
];

const SIDES = {
	north: { dx: 0, dy: -1, back: 'south' },
	south: { dx: 0, dy: 1, back: 'north' },
	east: { dx: 1, dy: 0, back: 'west' },
	west: { dx: -1, dy: 0, back: 'east' },
};
const BRAZIER_PLACES = [[96, 270], [96, 480], [96, 690], [1184, 270], [1184, 480], [1184, 690]];
// Doorways keep clear of the corner panels, the gear bar, the bag strip and every pillar.
const DOOR_PLACES = { north: [500, 640, 800], south: [170, 240], east: [360, 600], west: [360, 600] };
const PILLARS = {
	open: [],
	pair: [[4, 5], [11, 5]],
	four: [[4, 3], [11, 3], [4, 6], [11, 6]],
	hall: [[2, 3], [5, 3], [10, 3], [13, 3], [2, 6], [5, 6], [10, 6], [13, 6]],
};

export function seededRandom(seed) {
	let state = (seed >>> 0) || 1;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

export function digFloor(seed, index) {
	for (let attempt = 0; attempt < 200; attempt++) {
		const rand = seededRandom(seed * 7919 + index * 104729 + attempt * 31);
		const floor = tryFloor(rand, index);
		if (floor) return floor;
	}
	throw new Error(`no sound layout for seed ${seed}, floor ${index + 1}`);
}

// The test every body, light and shadow uses: is this point inside stone?
export function roomBlocks(room) {
	const pillars = pillarSquares(room);
	return (x, y) => x < 80 || x > 1200 || y < 160 || y > 720 || pillars.some((p) => x > p.x && x < p.x + 80 && y > p.y && y < p.y + 80);
}

export function pillarSquares(room) {
	return PILLARS[room.template].map(([column, row]) => ({ x: column * 80, y: row * 80, size: 80 }));
}

export function doorway(door) {
	const { dx, dy } = SIDES[door.side];
	if (door.side === 'north') return { x: door.at, y: 160, dx, dy };
	if (door.side === 'south') return { x: door.at, y: 720, dx, dy };
	return { x: door.side === 'west' ? 80 : 1200, y: door.at, dx, dy };
}

// Wardens and the Abbot wait behind a great crowned door.
export const isGreat = (room) => room.kind === 'warden' || room.kind === 'boss';

export function oppositeSide(side) {
	return SIDES[side].back;
}

// Pick standing places for a room's beasts, spread out and away from where the hero comes in.
export function standingPlaces(room, count, hero, rand) {
	const blocks = roomBlocks(room);
	const places = [];
	for (let tries = 0; places.length < count && tries < 600; tries++) {
		const x = 170 + rand() * 940;
		const y = 250 + rand() * 390;
		const patience = 1 - tries / 700;
		if ([[0, 0], [-50, 0], [50, 0], [0, -50], [0, 50]].some(([dx, dy]) => blocks(x + dx, y + dy))) continue;
		if (Math.hypot(x - hero.x, y - hero.y) < 340 * patience) continue;
		if (places.some((p) => Math.hypot(p.x - x, p.y - y) < 150 * patience)) continue;
		places.push({ x, y });
	}
	return places;
}

function tryFloor(rand, index) {
	const plan = FLOORS[index];
	const rooms = [];
	const taken = new Map();
	const cellKey = (x, y) => x + y * LATTICE_WIDE;
	const add = (x, y, kind) => {
		const room = { id: rooms.length, x, y, kind, doors: [], template: 'open', roster: [], braziers: [], cleared: false, entered: false, seen: false, loot: [], husks: [] };
		rooms.push(room);
		taken.set(cellKey(x, y), room);
		return room;
	};
	const branch = (from, kind, locked = false) => {
		const free = Object.keys(SIDES).filter((side) => {
			const x = from.x + SIDES[side].dx;
			const y = from.y + SIDES[side].dy;
			return x >= 0 && y >= 0 && x < LATTICE_WIDE && y < LATTICE_TALL && !taken.has(cellKey(x, y));
		});
		if (free.length === 0) return null;
		const side = pick(rand, free);
		const room = add(from.x + SIDES[side].dx, from.y + SIDES[side].dy, kind);
		joinRooms(rand, from, room, side, locked);
		return room;
	};
	const entry = add(Math.floor(rand() * LATTICE_WIDE), Math.floor(rand() * LATTICE_TALL), 'entry');
	const fights = plan.rooms - 4;
	const path = [entry];
	for (let i = 0; i < fights; i++) {
		const next = branch(path[path.length - 1], 'skirmish');
		if (!next) return null;
		path.push(next);
	}
	const deepest = index === FLOORS.length - 1;
	const warden = branch(path[path.length - 1], deepest ? 'boss' : 'warden');
	const market = branch(pick(rand, path.slice(1, 4)), 'market');
	const vault = branch(pick(rand, path), 'vault', true);
	if (!warden || !market || !vault) return null;

	for (const room of path.slice(1)) {
		room.roster = rosterFor(rand, plan, index, path.indexOf(room));
		room.template = pick(rand, ['open', 'pair', 'four', 'hall']);
	}
	path[fights].template = 'hall'; // two rows of stone always lead up to the warden's door
	warden.roster = deepest ? ['abbot'] : [plan.warden, 'gnarl', 'gnarl'];
	vault.roster = [plan.roster[plan.roster.length - 1], 'gnarl', 'wickmoth'];
	vault.template = 'four';
	const key = pick(rand, path.slice(1));
	for (const room of rooms) hangBraziers(rand, room, deepest ? 0 : index === 0 ? 1 : 2);
	return { index, rooms, entryRoom: entry.id, stairsRoom: warden.id, keyRoom: key.id, vaultRoom: vault.id };
}

// A brazier is a second light: it burns all the time, and beasts near it throw a second shadow.
function hangBraziers(rand, room, count) {
	const free = BRAZIER_PLACES.filter(([x, y]) => room.doors.every((door) => {
		const place = doorway(door);
		return Math.hypot(place.x - x, place.y - y) > 85;
	}));
	while (free.length > 0 && room.braziers.length < count) {
		const [[x, y]] = free.splice(Math.floor(rand() * free.length), 1);
		if (room.braziers.some((other) => other.x === x)) continue;
		room.braziers.push({ x, y, radius: 390, carried: false, weak: true, brazier: true });
	}
}

function rosterFor(rand, plan, index, depth) {
	const [fewest, most] = plan.beasts;
	const count = fewest + Math.floor(rand() * (most - fewest + 1));
	if (index === 0 && depth === 1) return ['gnarl', 'gnarl', 'wickmoth'];
	const roster = [plan.lead, 'gnarl'];
	while (roster.length < count) {
		const kind = pick(rand, plan.roster);
		const heavy = kind === 'kilnback' && roster.includes('kilnback');
		roster.push(heavy ? 'gnarl' : kind);
	}
	return roster;
}

function joinRooms(rand, a, b, side, locked) {
	const back = SIDES[side].back;
	a.doors.push({ side, at: pick(rand, DOOR_PLACES[side]), to: b.id, locked });
	b.doors.push({ side: back, at: pick(rand, DOOR_PLACES[back]), to: a.id, locked: false });
}

function pick(rand, list) {
	return list[Math.floor(rand() * list.length)];
}

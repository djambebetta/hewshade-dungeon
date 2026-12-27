// Turns keys and mouse into intentions the rules understand.

import { slotAt, satchelCellAt } from './hudPainter.js';

const MOVES = {
	KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
	KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const PRESSES = {
	Space: ['dodge', 'confirm'], Enter: ['confirm'], KeyE: ['use', 'confirm'], KeyQ: ['lantern'], KeyJ: ['swing'],
	Digit1: ['swing'], Digit2: ['lantern'], Digit3: ['charm'], Digit4: ['drink'], KeyM: ['atlas'], KeyI: ['satchel'],
	Escape: ['close'], Digit5: [], Digit6: [], KeyR: ['restart'],
};
const SLOT_PRESSES = ['swing', 'lantern', 'charm', 'drink', 'satchel'];

export function idleIntent() {
	return { moveX: 0, moveY: 0, aim: null, click: null, digit: 0 };
}

export function listenForIntent(canvas) {
	const held = new Set();
	let pressed = new Set();
	let mouse = null;
	let click = null;
	let mouseHeld = false;
	let digit = 0;

	const place = (event) => {
		const box = canvas.getBoundingClientRect();
		return { x: ((event.clientX - box.left) / box.width) * 1280, y: ((event.clientY - box.top) / box.height) * 800 };
	};
	window.addEventListener('keydown', (event) => {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (!MOVES[event.code] && !PRESSES[event.code]) return;
		event.preventDefault();
		if (!event.repeat) for (const press of PRESSES[event.code] ?? []) pressed.add(press);
		if (event.code.startsWith('Digit')) digit = Number(event.code.slice(5));
		held.add(event.code);
	});
	window.addEventListener('keyup', (event) => held.delete(event.code));
	window.addEventListener('blur', () => {
		held.clear();
		mouseHeld = false;
	});
	window.addEventListener('mouseup', () => { mouseHeld = false; });
	window.addEventListener('mousemove', (event) => { mouse = place(event); });
	canvas.addEventListener('contextmenu', (event) => event.preventDefault());
	canvas.addEventListener('mousedown', (event) => {
		event.preventDefault();
		canvas.focus();
		mouse = place(event);
		const slot = slotAt(mouse.x, mouse.y);
		if (event.button === 2) pressed.add('lantern');
		if (event.button !== 0) return;
		pressed.add('confirm');
		if (slot >= 0) pressed.add(SLOT_PRESSES[slot]);
		else {
			click = mouse;
			mouseHeld = true;
		}
	});

	return function readIntent() {
		const intent = { ...idleIntent(), aim: mouse, click, digit };
		for (const code of held) {
			intent.moveX += MOVES[code]?.[0] ?? 0;
			intent.moveY += MOVES[code]?.[1] ?? 0;
		}
		intent.moveX = Math.sign(intent.moveX);
		intent.moveY = Math.sign(intent.moveY);
		for (const press of pressed) intent[press] = true;
		if (mouse) intent.cell = satchelCellAt(mouse.x, mouse.y);
		if (!click && mouseHeld) intent.swing = true;
		pressed = new Set();
		click = null;
		digit = 0;
		return intent;
	};
}

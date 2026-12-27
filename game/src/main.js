// Starts HEWSHADE and runs its loop. The imports are in reading order: the rule first, the pictures last.

import './shadowCutting.js';
import './lanternLight.js';
import './gearEffects.js';
import './marketStall.js';
import './monsterBehaviour.js';
import { FLOORS } from './floorGenerator.js';
import './floorObjective.js';
import './heroMovement.js';
import { beginRun, stepRun } from './runRules.js';
import './roomPainter.js';
import './creaturePainter.js';
import { paintScene } from './lightAndShadowPainter.js';
import { paintHud } from './hudPainter.js';
import { listenForIntent } from './inputIntent.js';
import { stageScene } from './floorVignettes.js';

const TICK = 1 / 60;
const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const asked = new URLSearchParams(window.location.search);

if (asked.has('shot')) showShot(Number(asked.get('shot')), Number(asked.get('seed')) || 1);
else startDelve(Number(asked.get('seed')) || Math.floor(Math.random() * 1e9) + 1);

function startDelve(seed) {
	const run = beginRun(seed);
	const readIntent = listenForIntent(canvas);
	if (asked.has('test')) window.__hewshade = run;
	let last = null;
	let owed = 0;
	const frame = (now) => {
		owed = Math.min(0.1, owed + (now - (last ?? now)) / 1000);
		last = now;
		while (owed >= TICK) {
			stepRun(run, readIntent(), TICK);
			owed -= TICK;
		}
		paint(run, false);
		announceStatus(run);
		window.requestAnimationFrame(frame);
	};
	window.requestAnimationFrame(frame);
}

function showShot(number, seed) {
	try {
		const run = stageScene(number, seed);
		paint(run, true);
		window.requestAnimationFrame(() => {
			paint(run, true);
			window.__shotReady = true;
		});
	} catch (error) {
		window.__shotError = error.message;
	}
}

function paint(run, steady) {
	paintScene(ctx, run, steady);
	paintHud(ctx, run);
}

function announceStatus(run) {
	const { state, floorIndex, room, monsters } = run;
	const words = state === 'play' ? `Floor ${floorIndex + 1}, ${FLOORS[floorIndex].name}. ${room.cleared ? 'The room is clear.' : `Beasts left: ${monsters.length}.`}`
		: { title: 'HEWSHADE. Press Enter to begin.', report: 'Floor cleared. Press E to go down.', dead: 'Your light went out. Press R.', won: 'You won. Press R.' }[state];
	if (status.textContent !== words) status.textContent = words;
}

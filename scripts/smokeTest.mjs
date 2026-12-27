// Plays the real page with real keys and a real mouse. Run: node scripts/smokeTest.mjs
// (see browserPage.mjs for PLAYWRIGHT and CHROMIUM). ?test=1 exposes the run as window.__hewshade.
import { openBrowser } from './browserPage.mjs';

const { openPage, close } = await openBrowser();
const { page, faults } = await openPage('?seed=7&test=1');
let failures = 0;
const check = (name, passed, detail) => {
  if (!passed) failures += 1;
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}: ${detail}`);
};
const look = (read) => page.evaluate(`(() => { const run = window.__hewshade; return ${read}; })()`);

await page.waitForFunction(() => window.__hewshade);
check('title page', (await look('run.state')) === 'title', await look('run.state'));
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__hewshade.state === 'play');

const before = await look('run.hero.x');
await page.keyboard.down('KeyD');
await page.waitForTimeout(600);
await page.keyboard.up('KeyD');
const moved = (await look('run.hero.x')) - before;
check('hold D', moved > 80 && moved < 260, `moved ${Math.round(moved)} px`);

// One Gnarl held still in an open room, then a real throw and a real swing.
await page.evaluate(async () => {
  const { enterRoom } = await import('./src/runRules.js');
  const { spawnMonster } = await import('./src/monsterBehaviour.js');
  const { FLOORS } = await import('./src/floorGenerator.js');
  const run = window.__hewshade;
  const room = run.floor.rooms.find((r) => r.kind === 'skirmish');
  room.template = 'open';
  enterRoom(run, room.id);
  const gnarl = spawnMonster('gnarl', 690, 400, FLOORS[0]);
  gnarl.wait = 600;
  Object.assign(run, { monsters: [gnarl], banner: null, waiting: [] });
  Object.assign(run.hero, { x: 500, y: 560 });
});
await page.mouse.move(838, 312);
await page.keyboard.press('KeyE');
await page.waitForFunction(() => window.__hewshade.lantern.state === 'planted');
await page.mouse.click(545, 486);
await page.waitForTimeout(500);
check('throw, then slash the shadow', (await look('run.monsters[0]?.health')) === 24, `Gnarl at ${await look('run.monsters[0]?.health')} of 48`);
await page.keyboard.press('KeyQ');
await page.waitForTimeout(500);
check('recall', (await look('run.lantern.state')) === 'carried', await look('run.lantern.state'));
await page.keyboard.press('KeyM');
await page.waitForTimeout(100);
check('atlas', await look('run.atlas'), 'opens with M');
await page.keyboard.press('KeyM');
await page.waitForTimeout(100);
await page.keyboard.press('KeyI');
await page.waitForTimeout(100);
const stood = await look('JSON.stringify([run.hero.x, run.time, run.lantern.state])');
check('satchel', await look('run.satchel !== null'), 'opens with I');
await page.keyboard.press('KeyQ');
await page.keyboard.press('KeyD');
await page.mouse.click(300, 400);
await page.waitForTimeout(200);
check('satchel swallows input', (await look('JSON.stringify([run.hero.x, run.time, run.lantern.state])')) === stood, 'Q, D and a click did nothing');
await page.keyboard.press('KeyI');

const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE', 'KeyQ', 'Digit1', 'Digit3', 'Digit4', 'KeyR', 'Enter'];
for (let i = 0; i < 150; i += 1) {
  const key = keys[(i * 7 + (i >> 3)) % keys.length];
  await page.keyboard.down(key);
  await page.mouse.click(140 + ((i * 197) % 1000), 200 + ((i * 131) % 460), { button: i % 5 ? 'left' : 'right' });
  await page.waitForTimeout(190);
  await page.keyboard.up(key);
}
check('30 seconds of input', (await look('run.tick')) > 1000, `${await look('run.tick')} ticks`);
check('no errors, no outside requests', faults.length === 0, faults.join('; ') || 'none');
await close();
process.exitCode = failures === 0 ? 0 : 1;

// Captures the screenshots listed in shots.json, each twice, and refuses any that differ, are too large, or whose
// run in this browser is not the very run Node plays from the same seed. Each page replays minutes of play first.
// Run: node scripts/captureShots.mjs   (see browserPage.mjs for PLAYWRIGHT and CHROMIUM)
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { openBrowser } from './browserPage.mjs';

const MAX_BYTES = 240_000;
const root = new URL('../', import.meta.url);
const shots = JSON.parse(readFileSync(new URL('shots.json', root), 'utf8'));
const { openPage, close } = await openBrowser();
const { stageScene } = await import('../game/src/floorVignettes.js');
const places = (run) => JSON.stringify([run.tick, run.hero, run.lantern, run.monsters, run.loot, run.floorTally]);

async function capture(query, quality) {
  const { page, faults } = await openPage(query);
  await page.waitForFunction(() => window.__shotReady || window.__shotError, null, { timeout: 120_000 });
  const error = await page.evaluate(() => window.__shotError);
  if (error || faults.length > 0) throw new Error([error, ...faults].filter(Boolean).join('; '));
  const image = await page.screenshot({ type: 'jpeg', quality });
  await page.close();
  return image;
}

mkdirSync(new URL('screenshots/', root), { recursive: true });
for (const { name, query } of shots) {
  try {
    const asked = new URLSearchParams(query);
    const [number, seed] = [Number(asked.get('shot')), Number(asked.get('seed'))];
    const { page } = await openPage('?seed=1');
    const inBrowser = await page.evaluate(async ([n, s, read]) => {
      const game = await import('./src/floorVignettes.js');
      return new Function(`return ${read}`)()(game.stageScene(n, s));
    }, [number, seed, places.toString()]);
    await page.close();
    if (inBrowser !== places(stageScene(number, seed))) throw new Error('the browser and Node played different runs');
    let quality = 92;
    let image = await capture(query, quality);
    while (image.length > MAX_BYTES && quality > 60) image = await capture(query, (quality -= 4));
    if (image.length > MAX_BYTES) throw new Error(`${image.length} bytes at quality ${quality}`);
    if (!image.equals(await capture(query, quality))) throw new Error('two captures differ');
    writeFileSync(new URL(`screenshots/${name}`, root), image);
    console.log(`OK    ${name}: ${image.length} bytes at quality ${quality}, twice the same`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}
for (const file of readdirSync(new URL('screenshots/', root))) if (!shots.some(({ name }) => name === file)) rmSync(new URL(`screenshots/${file}`, root));
await close();

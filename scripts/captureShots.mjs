// Captures the screenshots listed in shots.json, each twice, and refuses any that differ or are too large.
// Run: node scripts/captureShots.mjs   (see browserPage.mjs for PLAYWRIGHT and CHROMIUM)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { openBrowser } from './browserPage.mjs';

const MAX_BYTES = 240_000;
const root = new URL('../', import.meta.url);
const shots = JSON.parse(readFileSync(new URL('shots.json', root), 'utf8'));
const { openPage, close } = await openBrowser();

async function capture(query, quality) {
  const { page, faults } = await openPage(query);
  await page.waitForFunction(() => window.__shotReady || window.__shotError, null, { timeout: 20_000 });
  const error = await page.evaluate(() => window.__shotError);
  if (error || faults.length > 0) throw new Error([error, ...faults].filter(Boolean).join('; '));
  const image = await page.screenshot({ type: 'jpeg', quality });
  await page.close();
  return image;
}

mkdirSync(new URL('screenshots/', root), { recursive: true });
for (const { name, query } of shots) {
  try {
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
await close();

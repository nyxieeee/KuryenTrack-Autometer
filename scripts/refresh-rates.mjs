import { rename, writeFile } from 'node:fs/promises';
import { refreshRates, snapshotUrl } from './meralco.mjs';

try {
  const feed = await refreshRates();
  const temporary = new URL(`./meralco-rates.${process.pid}.tmp`, snapshotUrl);
  await writeFile(temporary, JSON.stringify(feed, null, 2) + '\n');
  await rename(temporary, snapshotUrl);
  console.log(`Updated Meralco rate for ${feed.latest}: ₱${feed.rates[feed.latest].phpPerKwh}/kWh.`);
} catch (error) {
  console.error('Meralco feed refresh failed:', error.message);
  process.exitCode = 1;
}

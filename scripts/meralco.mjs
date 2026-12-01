import { readFile } from 'node:fs/promises';

const homepage = 'https://www.meralco.com.ph/';
const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const snapshotUrl = new URL('../public/meralco-rates.json', import.meta.url);

export function parsePublishedRate(html) {
  const heading = /<dt\b[^>]*>\s*([a-z]+)\s+Residential Rate\s*<\/dt>/i.exec(html);
  if (!heading) throw new Error('Meralco residential rate heading was not found.');
  const entry = /<dd\b[^>]*>([\s\S]*?)<\/dd>/i.exec(html.slice(heading.index + heading[0].length).trim())?.[1];
  const value = entry && /<data\b[^>]*\bvalue="(\d+(?:\.\d+)?)"/i.exec(entry)?.[1];
  const description = entry && /<p\b[^>]*statistics-grid__description[^>]*>([^<]+)<\/p>/i.exec(entry)?.[1];
  const month = months.findIndex(name => name.toLowerCase() === heading[1].toLowerCase());
  const year = description && new RegExp(`\\b${months[month]}\\s+(20\\d{2})\\b`, 'i').exec(description)?.[1];
  const phpPerKwh = Number(value);
  if (month < 0 || !year || !Number.isFinite(phpPerKwh) || phpPerKwh <= 0 || phpPerKwh > 100) {
    throw new Error('Meralco did not publish a verifiable amount and billing month in the expected format.');
  }
  return { month: `${year}-${String(month + 1).padStart(2, '0')}`, phpPerKwh };
}

export async function refreshRates() {
  const baseline = JSON.parse(await readFile(snapshotUrl, 'utf8'));
  const response = await fetch(homepage, { signal: AbortSignal.timeout(6500) });
  if (!response.ok) throw new Error(`Meralco returned HTTP ${response.status}.`);
  const {month, phpPerKwh} = parsePublishedRate(await response.text());
  if (month < baseline.latest) throw new Error('Meralco returned an older billing month than the saved feed.');
  const known = baseline.rates[month];
  return {
    latest: month,
    checkedAt: new Date().toISOString(),
    rates: {
      ...baseline.rates,
      [month]: { phpPerKwh, source: known?.phpPerKwh === phpPerKwh ? known.source : homepage },
    },
  };
}

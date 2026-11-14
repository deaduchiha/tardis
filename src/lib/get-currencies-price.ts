import * as cheerio from 'cheerio';

export async function getLatestPricesFromTJGU() {
  // scrape data from tgju
  const URL = 'https://www.tgju.org/currency';
  // A slow or blocked site must not leave the admin's button spinning
  const data = await fetch(URL, { signal: AbortSignal.timeout(10_000) }).then((r) => r.text());
  const $ = cheerio.load(data);

  const extractPrice = (marketSlug: string): number => {
    const row = $(`tr[data-market-nameslug="${marketSlug}"]`);
    const priceText = row.find('td.nf').first().text().trim();

    if (!priceText) {
      throw new TypeError(`Price not found for market ${marketSlug}`);
    }

    const numeric = Number(priceText.replace(/,/g, ''));
    if (!Number.isFinite(numeric)) {
      throw new TypeError(`Invalid price value for market ${marketSlug}: "${priceText}"`);
    }

    return rialToToman(numeric);
  };

  const USD = extractPrice('price_dollar_rl');
  const EUR = extractPrice('price_eur');
  const AED = extractPrice('price_aed');
  const IRT = 1;

  console.warn({
    USD,
    EUR,
    AED,
    IRT,
  });

  return {
    USD,
    EUR,
    AED,
    IRT,
  };
}

function rialToToman(rial: number): number {
  if (!Number.isFinite(rial)) {
    throw new TypeError('Invalid Rial amount');
  }
  return rial / 10;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { calculateSearchCreditCost, MAX_ADS_PER_SEARCH } from '../../lib/upstash';
import {
  calculateCountrySaturationCredits,
  calculateTotalSaturationCredits,
} from './saturationCalculator';

test('Test 1: Search Jacket France with Load More 2x -> 150 ads = 3 credits (not 1, not 10)', () => {
  assert.ok(MAX_ADS_PER_SEARCH >= 1000);
  // First load (50 ads)
  assert.equal(calculateSearchCreditCost(50), 1);
  // Load More #1 (100 ads total)
  assert.equal(calculateSearchCreditCost(100), 2);
  // Load More #2 (150 ads total)
  assert.equal(calculateSearchCreditCost(150), 3);
  // Unlimited progression
  assert.equal(calculateSearchCreditCost(151), 4);
  assert.equal(calculateSearchCreditCost(200), 4);
  assert.equal(calculateSearchCreditCost(1), 1);
  assert.equal(calculateSearchCreditCost(15), 1); // old 0.5 rule DELETED
});

test('Test 2: Saturation 1 country, 100 ads = 2 credits', () => {
  assert.equal(calculateCountrySaturationCredits(100), 2);
  const res = calculateTotalSaturationCredits([{ countryCode: 'FR', adCount: 100 }]);
  assert.equal(res.totalAds, 100);
  assert.equal(res.totalCredits, 2);
});

test('Test 3: Saturation 2 countries, 50 ads each = 100 total = 2 credits', () => {
  const res = calculateTotalSaturationCredits([
    { countryCode: 'US', adCount: 50 },
    { countryCode: 'EG', adCount: 50 },
  ]);
  assert.equal(res.totalAds, 100);
  assert.equal(res.totalCredits, 2);
});

test('Test 4: Search from cache = 0 credits even for 100 ads', () => {
  assert.equal(calculateSearchCreditCost(100, { fromCache: true }), 0);
  assert.equal(calculateSearchCreditCost(150, { fromCache: true }), 0);
  assert.equal(calculateSearchCreditCost(100, { staleFallback: true }), 0);
  assert.equal(calculateSearchCreditCost(0), 0);
});

test('Test 5: No "حد أقصى 30" text remains in UI or locales', () => {
  const dirs = ['src/locales', 'src/components', 'src/utils'];
  const badHits: string[] = [];

  const scanDir = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDir(full);
      } else if (/\.(json|ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
        const text = fs.readFileSync(full, 'utf8');
        if (text.includes('حد أقصى 30')) {
          badHits.push(full);
        }
      }
    }
  };

  for (const d of dirs) {
    if (fs.existsSync(d)) scanDir(d);
  }
  assert.deepEqual(badHits, []);
});

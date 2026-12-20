// Run: node pricing.test.mjs   (checks the money rules with your own examples)
import assert from 'node:assert/strict';
import { DEFAULT_PRICING as P, customerFood, merchantFood, normalizePricing } from './functions/_lib/pricing.js';

// food 150 (< 200): delivery 35 + platform 5 = 190, VAT 5.6% = 10.64 -> 11, customer pays 201
assert.deepEqual(customerFood(150, P), { foodTotal: 150, deliveryFee: 35, platformFee: 5, vat: 11, customerTotal: 201 });
// food 199 is still below 200, food 200 is free delivery
assert.equal(customerFood(199, P).deliveryFee, 35);
assert.equal(customerFood(200, P).deliveryFee, 0);
// food 500: free delivery, (500+5)=505, VAT 28.28 -> 28, customer pays 533
assert.deepEqual(customerFood(500, P), { foodTotal: 500, deliveryFee: 0, platformFee: 5, vat: 28, customerTotal: 533 });
// merchant for food 500: commission 100, platform 5, VAT 28 -> gets 367
assert.deepEqual(merchantFood(500, P), { commission: 100, platformFee: 5, vat: 28, payout: 367 });
// merchant for food 150: commission 30, platform 5, VAT 8.4 -> gets 106.6
assert.deepEqual(merchantFood(150, P), { commission: 30, platformFee: 5, vat: 8.4, payout: 106.6 });
// admin changes numbers, bad values fall back to defaults
assert.equal(normalizePricing({ platformFee: 7, vatPercent: 'abc', commissionPercent: -1 }).platformFee, 7);
assert.equal(normalizePricing({ vatPercent: 'abc' }).vatPercent, 5.6);
assert.equal(normalizePricing({ commissionPercent: -1 }).commissionPercent, 20);
console.log('pricing OK');

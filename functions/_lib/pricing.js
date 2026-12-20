// ONE place for the food-order money rules (server side). Numbers come from Firestore config/pricing (admin edits them),
// these defaults are used when a value is missing.
//
// Customer pays   = food + delivery + platform fee + VAT   (delivery is free when food >= freeDeliveryMin)
//                   VAT = vatPercent % of (food + delivery + platform fee), rounded to a whole taka (the rider collects cash)
// Merchant gets   = food - commission - platform fee - VAT
//                   commission = commissionPercent % of food,  VAT = vatPercent % of food
export const DEFAULT_PRICING = {
  freeDeliveryMin: 200,     // food total at or above this: free delivery
  foodDeliveryFee: 35,      // delivery fee below that
  platformFee: 5,
  vatPercent: 5.6,
  commissionPercent: 20,
};

const r2 = x => Math.round(x * 100) / 100;
const pick = (v, d) => (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);

export function normalizePricing(raw) {
  const r = raw || {};
  const p = {};
  for (const k of Object.keys(DEFAULT_PRICING)) p[k] = pick(r[k], DEFAULT_PRICING[k]);
  return p;
}

export function customerFood(food, p) {
  const deliveryFee = food >= p.freeDeliveryMin ? 0 : p.foodDeliveryFee;
  const platformFee = p.platformFee;
  const base = food + deliveryFee + platformFee;
  const vat = Math.round(base * p.vatPercent / 100);
  return { foodTotal: food, deliveryFee, platformFee, vat, customerTotal: base + vat };
}

export function merchantFood(food, p) {
  const commission = r2(food * p.commissionPercent / 100);
  const platformFee = p.platformFee;
  const vat = r2(food * p.vatPercent / 100);
  return { commission, platformFee, vat, payout: Math.max(0, r2(food - commission - platformFee - vat)) };
}

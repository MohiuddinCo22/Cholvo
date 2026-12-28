/* CHOLVO merchant wallet: the ONE place that works out what a merchant has earned and what is still to be paid.
   Used by the merchant page and the admin page, so both always show the same balance.

   One delivered parcel  = COD collected - delivery charge - COD charge
   One delivered food    = the restaurant payout saved on the food order
   Both                  - money the rider already gave the shop (orders.merchantPay)
   Balance               = all delivered orders - CHOLVO paid the merchant + merchant paid CHOLVO
   A delivered order without a delivery charge (or payout) yet is left out and counted in `waiting`. */
(() => {
  const n = v => Number(v) || 0, r2 = v => Math.round(v * 100) / 100 || 0;
  function line(o, foodByTn = {}) {
    const isFood = o.type === 'food', f = isFood ? foodByTn[o.tn] : null, direct = n(o.merchantPay);
    if (isFood) {
      const ok = !!f && f.merchantPayout !== undefined, food = ok ? n(f.merchantPayout) : 0;
      return { ok, isFood, cod: 0, del: 0, fee: 0, food, direct, net: r2(food - direct) };
    }
    const cod = n(o.cod), del = n(o.deliveryCharge);
    // bookings from the Merchant app carry no codFee: the same percentage (pricing.js) applies to them
    const fee = o.codFee !== undefined ? n(o.codFee) : r2(cod * window.CholvoCalc.RATES.codPercent / 100);
    return { ok: o.deliveryCharge !== undefined, isFood, cod, del, fee, food: 0, direct, net: r2(cod - del - fee - direct) };
  }
  const group = o => o.status === 'Delivered' ? 'delivered' : o.status === 'Cancelled' ? 'cancelled' : 'active';
  function sum(orders, foodByTn, pays) {
    const s = { total: orders.length, delivered: 0, cancelled: 0, active: 0, waiting: 0, coming: 0, cod: 0, del: 0, fee: 0, food: 0, direct: 0, net: 0, paid: 0, received: 0 };
    for (const o of orders) {
      const g = group(o), l = line(o, foodByTn); s[g]++;
      if (g === 'active' && l.ok) s.coming += l.net;
      if (g !== 'delivered') continue;
      if (!l.ok) { s.waiting++; continue; }
      for (const k of ['cod', 'del', 'fee', 'food', 'direct', 'net']) s[k] += l[k];
    }
    for (const p of pays || []) s[p.kind === 'received' ? 'received' : 'paid'] += n(p.amount);
    for (const k of ['coming', 'cod', 'del', 'fee', 'food', 'direct', 'net', 'paid', 'received']) s[k] = r2(s[k]);
    s.balance = r2(s.net - s.paid + s.received);
    s.rate = s.delivered + s.cancelled ? Math.round(s.delivered / (s.delivered + s.cancelled) * 100) : null;
    return s;
  }
  window.CholvoWallet = { line, group, sum, METHODS: { cash: 'Cash', bkash: 'bKash', nagad: 'Nagad', bank: 'Bank', adjustment: 'Adjustment' } };
})();

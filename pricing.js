/* CHOLVO parcel rates: the ONE place to change a price.
   Used by the website calculator, the coverage map, the merchant booking form and the admin page. */
(() => {
  const RATES = {
    sameCity: { base: 65, firstExtra: 10, expressAdd: 45 },   // 0.5 kg regular home = 65, up to 1 kg +10, express home = 110
    otherDistrict: { base: 115, firstExtra: 20 },             // 0.5 kg = 115, up to 1 kg = 135
    perKgAfterFirst: 20, pointDiscount: 15, codPercent: 1, maxKg: 600
  };
  function charge(same, w, svc, del) {
    const r = same ? RATES.sameCity : RATES.otherDistrict;
    const regular = r.base + (w > .5 ? r.firstExtra : 0) + RATES.perKgAfterFirst * Math.ceil(Math.max(0, +(w - 1).toFixed(4)));
    if (svc === 'express') return same && del === 'home' ? regular + RATES.sameCity.expressAdd : null;
    return del === 'point' ? regular - RATES.pointDiscount : regular;
  }
  window.CholvoCalc = { charge, RATES };
})();

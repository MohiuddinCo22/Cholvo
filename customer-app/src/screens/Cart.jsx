import React, { useEffect, useState } from 'react';
import { auth } from '../firebase.js';
import { useApp } from '../store.jsx';
import { Empty, Header, Icon, Spinner } from '../ui.jsx';
import { routeKm, postCholvoApi } from '../api.js';
import { deliveryCharge } from '../util.js';

export default function Cart({ nav }) {
  const { t, n, profile, refreshProfile, cart, cartLines, cartTotal, cartAdd, cartClear, selAddr, toast } = useApp();
  const [km, setKm] = useState(null), [fee, setFee] = useState(null), [est, setEst] = useState(false), [calc, setCalc] = useState(false);
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [foodIdem, setFoodIdem] = useState(null);
  const rest = { id: cart.rid, name: cart.rname, address: cart.raddr };

  // delivery fee = road distance restaurant -> my address (same price table as the website)
  useEffect(() => {
    if (!cart.rid || !selAddr || !cart.raddr) { setFee(null); setKm(null); return undefined; }
    let live = true; setCalc(true); setEst(false);
    routeKm(cart.raddr, selAddr.text)
      .then(d => { if (live) { setKm(d); setFee(deliveryCharge(d)); } })
      .catch(() => { if (live) { setKm(null); setFee(100); setEst(true); } })
      .finally(() => { if (live) setCalc(false); });
    return () => { live = false; };
  }, [cart.rid, cart.raddr, selAddr && selAddr.text]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cartLines.length) return <div className="page"><Header title={t('cart')} onBack={nav.back} /><Empty icon="cart" title={t('cartEmpty')} text={t('cartEmptySub')} action={<button type="button" className="btnPrimary slim" onClick={() => { nav.back(); nav.openBrowse({}); }}>{t('browseFood')}</button>} /></div>;

  const total = cartTotal + (fee || 0);

  async function place() {
    if (!selAddr) { toast(t('needAddress')); nav.go('addresses'); return; }
    if (fee == null) return;
    const u = auth.currentUser;
    if (!u) { nav.requireAuth(place); return; }
    setBusy(true);
    try {
      const p = profile || await refreshProfile();       // right after login the context may not hold the profile yet
      if (!p) { setBusy(false); toast(t('errNotCustomer')); return; }
      const items = cartLines.map(i => ({ menuItemId: i.id, qty: i.qty }));
      const payload = {
        restaurantId: cart.rid, address: selAddr.text.slice(0, 300), items,
        deliveryFee: fee, ...(km != null ? { distanceKm: km } : {}),
        ...(note.trim() ? { note: note.trim().slice(0, 200) } : {}),
      };
      const signature = JSON.stringify(payload);
      const makeKey = () => { const bytes = new Uint8Array(16); crypto.getRandomValues(bytes); return 'food-create-' + [...bytes].map(x => x.toString(16).padStart(2, '0')).join(''); };
      const idemKey = foodIdem?.signature === signature ? foodIdem.key : makeKey();
      if (foodIdem?.signature !== signature) setFoodIdem({ signature, key: idemKey });
      await postCholvoApi('/legacy/food-orders', payload, idemKey);
      setFoodIdem(null);
      cartClear();
      nav.reset('orders', { name: 'done', props: { kind: 'food' } });
    } catch (e) {
      toast(e && e.code === 'RESTAURANT_CLOSED' ? t('storeClosedNote') : e && e.code === 'MENU_ITEM_UNAVAILABLE' ? t('orderFail') : t('orderFail'));
    }
    setBusy(false);
  }

  return <div className="page cartPage">
    <Header title={t('yourCart')} sub={cart.rname} onBack={nav.back} />
    <div className="card">
      {cartLines.map(i => <div key={i.id} className="cartLine">
        <span className="cl1"><b>{i.name}</b><small>৳{n(i.price)}</small></span>
        <span className="stepper"><button type="button" onClick={() => cartAdd(rest, i, -1)} aria-label="-"><Icon n="minus" size={16} /></button><b>{n(i.qty)}</b><button type="button" onClick={() => cartAdd(rest, i, 1)} aria-label="+"><Icon n="plus" size={16} /></button></span>
        <b className="cl3">৳{n(i.price * i.qty)}</b>
      </div>)}
      <label className="noteBox"><span>{t('noteToRest')}</span><input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder={t('notePh')} /></label>
    </div>

    <div className="card">
      <div className="cardHead"><h4><Icon n="pin" size={18} />{t('deliveryAddress')}</h4><button type="button" className="linkBtn" onClick={() => nav.go('addresses')}>{selAddr ? t('change') : t('add')}</button></div>
      {selAddr ? <p className="addrText"><b>{selAddr.label ? t('lbl_' + selAddr.label) : ''}</b>{selAddr.text}</p> : <p className="sub">{t('needAddress')}</p>}
    </div>

    <div className="card">
      <div className="cardHead"><h4><Icon n="cash" size={18} />{t('payment')}</h4></div>
      <p className="payOpt"><Icon n="check" size={16} />{t('codFull')}</p>
    </div>

    <div className="card bill">
      <div className="row"><span>{t('foodTotal')}</span><b>৳{n(cartTotal)}</b></div>
      <div className="row"><span>{t('deliveryFee')}{km != null ? ` (${n(km.toFixed(1))} km)` : ''}{est ? ` · ${t('estimated')}` : ''}</span><b>{calc ? <Spinner /> : fee == null ? '—' : '৳' + n(fee)}</b></div>
      <div className="row total"><span>{t('totalCod')}</span><b>{fee == null ? '—' : '৳' + n(total)}</b></div>
    </div>

    <div className="stickyAct">
      <button type="button" className="btnPrimary" disabled={busy || calc || (selAddr && fee == null)} onClick={place}>{busy ? <><Spinner />{t('wait')}</> : <>{t('placeOrder')} · ৳{fee == null ? n(cartTotal) : n(total)}<Icon n="next" size={18} /></>}</button>
    </div>
  </div>;
}

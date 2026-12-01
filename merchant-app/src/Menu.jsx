import React, { useEffect, useMemo, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { shrinkMenuPhoto, shrinkStorePhoto } from './media.js';
import { useBack } from './back.js';
import { Empty, Field, Icon, Sheet, Skeleton, Spinner } from './ui.jsx';

const tk = n => '৳' + (Number(n) || 0).toLocaleString('en-US');
const QUICK = { Restaurant: ['Burger', 'Biryani', 'Fast Food', 'Chinese', 'Drinks', 'Dessert'], Shop: ['Clothing', 'Electronics', 'Grocery', 'Cosmetics', 'Accessories'] };
const BLANK = { name: '', price: '', category: '', description: '', available: true, photo: '' };

// Merchant-side menu / product manager. Data: restaurants/{uid} (store profile) + restaurants/{uid}/menu/{itemId}.
export default function Menu({ user, merchant, onBack }) {
  const isFood = merchant.businessType !== 'Shop';
  const kind = isFood ? 'খাবার' : 'প্রোডাক্ট';
  const [store, setStore] = useState(undefined), [items, setItems] = useState(null), [err, setErr] = useState('');
  const [view, setView] = useState('manage'), [cat, setCat] = useState('all'), [form, setForm] = useState(null), [editId, setEditId] = useState(''), [busy, setBusy] = useState(false), [ferr, setFerr] = useState('');
  const [del, setDel] = useState(null), [setup, setSetup] = useState({ address: '', phone: merchant.businessPhone || merchant.phone || '' }), [photoBusy, setPhotoBusy] = useState(false);
  useBack(true, onBack); // phone Back leaves the menu page (open sheets close first)
  const fileRef = useRef(null);
  const coverRef = useRef(null);
  const [sp, setSp] = useState(null), [spBusy, setSpBusy] = useState(false), [spErr, setSpErr] = useState('');
  const storeRef = doc(db, 'restaurants', user.uid), col = collection(db, 'restaurants', user.uid, 'menu');

  useEffect(() => {
    const a = onSnapshot(storeRef, s => setStore(s.exists() ? s.data() : null), e => { setStore(null); setErr('স্টোর তথ্য লোড হয়নি (' + (e.code || 'error') + ')'); });
    const b = onSnapshot(col, s => { setItems(s.docs.map(d => ({ id: d.id, ...d.data() }))); setErr(''); }, e => { setItems([]); setErr('মেনু লোড হয়নি (' + (e.code || 'error') + ')'); });
    return () => { a(); b(); };
  }, [user.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const cats = useMemo(() => [...new Set((items || []).map(i => i.category).filter(Boolean))], [items]);
  const shown = useMemo(() => (items || []).filter(i => cat === 'all' || i.category === cat)
    .sort((x, y) => (y.createdAt?.toMillis?.() || 0) - (x.createdAt?.toMillis?.() || 0)), [items, cat]);
  const inStock = (items || []).filter(i => i.available).length;

  async function createStore(e) {
    e.preventDefault(); setBusy(true); setFerr('');
    try {
      await setDoc(storeRef, { name: merchant.businessName || 'Store', address: setup.address.trim(), phone: setup.phone.trim(), businessType: merchant.businessType || '', active: true, open: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } catch (x) { setFerr(x.code === 'permission-denied' ? 'স্টোর তৈরির অনুমতি নেই। সাপোর্টে যোগাযোগ করুন।' : 'স্টোর সেভ করা যায়নি। ইন্টারনেট পরীক্ষা করুন।'); }
    setBusy(false);
  }
  async function pickCover(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    setSpBusy(true); setSpErr('');
    try { const photo = await shrinkStorePhoto(f); setSp(s => ({ ...s, photo })); } catch (_) { setSpErr('ছবিটি পড়া যায়নি। অন্য ছবি দিন।'); }
    setSpBusy(false);
  }
  async function saveProfile(e) {
    e.preventDefault(); setSpBusy(true); setSpErr('');
    try { await updateDoc(storeRef, { photo: sp.photo, cuisine: sp.cuisine.trim(), updatedAt: serverTimestamp() }); setSp(null); }
    catch (x) { setSpErr(x.code === 'permission-denied' ? 'সেভ করার অনুমতি নেই। সাপোর্টে যোগাযোগ করুন।' : 'সেভ করা যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।'); }
    setSpBusy(false);
  }
  const toggleOpen = () => updateDoc(storeRef, { open: !(store.open !== false), updatedAt: serverTimestamp() }).catch(() => setErr('স্টোরের অবস্থা বদলানো যায়নি।'));
  const toggleItem = i => updateDoc(doc(col, i.id), { available: !i.available, updatedAt: serverTimestamp() }).catch(() => setErr('আইটেম আপডেট করা যায়নি।'));

  // turn many items on/off at once (whole menu or one category)
  async function setMany(list, val) {
    const diff = list.filter(i => !!i.available !== val);
    if (!diff.length) return;
    try {
      for (let k = 0; k < diff.length; k += 400) {
        const b = writeBatch(db);
        diff.slice(k, k + 400).forEach(i => b.update(doc(col, i.id), { available: val, updatedAt: serverTimestamp() }));
        await b.commit();
      }
    } catch (_) { setErr('আপডেট করা যায়নি। ইন্টারনেট পরীক্ষা করুন।'); }
  }

  const openNew = () => { setEditId(''); setForm({ ...BLANK }); setFerr(''); };
  const openEdit = i => { setEditId(i.id); setForm({ name: i.name || '', price: String(i.price ?? ''), category: i.category || '', description: i.description || '', available: i.available !== false, photo: i.photo || '' }); setFerr(''); };
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function pick(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    setPhotoBusy(true); setFerr('');
    try { set('photo', await shrinkMenuPhoto(f)); } catch (_) { setFerr('ছবিটি পড়া যায়নি। অন্য ছবি দিন।'); }
    setPhotoBusy(false);
  }

  async function save(e) {
    e.preventDefault();
    const price = Number(form.price);
    if (!form.name.trim()) return setFerr('আইটেমের নাম লিখুন।');
    if (!(price > 0)) return setFerr('সঠিক দাম লিখুন।');
    setBusy(true); setFerr('');
    const data = { name: form.name.trim(), price, category: form.category.trim(), description: form.description.trim(), available: form.available, photo: form.photo, updatedAt: serverTimestamp() };
    try {
      if (editId) await updateDoc(doc(col, editId), data); else await addDoc(col, { ...data, createdAt: serverTimestamp() });
      setForm(null);
    } catch (x) { setFerr(x.code === 'permission-denied' ? 'সেভ করার অনুমতি নেই। (স্টোর অ্যাক্টিভ আছে কিনা দেখুন)' : 'সেভ করা যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।'); }
    setBusy(false);
  }
  async function remove() {
    setBusy(true);
    try { await deleteDoc(doc(col, del.id)); setDel(null); } catch (_) { setErr('মুছে ফেলা যায়নি।'); setDel(null); }
    setBusy(false);
  }

  const header = <header className="subHeader">
    <button className="roundBtn" onClick={onBack} type="button" aria-label="Back"><Icon n="back" /></button>
    <div><b>{isFood ? 'আমার মেনু' : 'আমার প্রোডাক্ট'}</b><small>{merchant.businessName || 'Store'}</small></div>
  </header>;

  if (store === undefined) return <section className="page">{header}<div className="pageBody"><Skeleton h={90} /><Skeleton h={110} /><Skeleton h={110} /></div></section>;

  if (store === null) return <section className="page">{header}<form className="pageBody" onSubmit={createStore}>
    <div className="card setupCard">
      <span className="emptyArt"><Icon n="store" size={34} /></span>
      <h3>আপনার {isFood ? 'রেস্টুরেন্ট' : 'শপ'} চালু করুন</h3>
      <p>একবার ঠিকানা দিন। এরপর {kind} যোগ করলে Cholvo অর্ডার অ্যাপে কাস্টমাররা দেখতে পাবে।</p>
      <Field label="স্টোরের ঠিকানা" icon="pin"><textarea rows="2" placeholder="দোকান/রোড/এলাকা" value={setup.address} onChange={e => setSetup(s => ({ ...s, address: e.target.value }))} required /></Field>
      <Field label="স্টোর ফোন" icon="phone"><input inputMode="numeric" pattern="01[0-9]{9}" placeholder="01XXXXXXXXX" value={setup.phone} onChange={e => setSetup(s => ({ ...s, phone: e.target.value }))} required /></Field>
      {err && <div className="err"><Icon n="alert" size={16} />{err}</div>}
      {ferr && <div className="err"><Icon n="alert" size={16} />{ferr}</div>}
      <button className="btnPrimary" disabled={busy}>{busy ? <><Spinner />অপেক্ষা করুন…</> : 'স্টোর চালু করুন'}</button>
    </div>
  </form></section>;

  const open = store.open !== false;
  const all = items || [], byCat = {};
  all.forEach(i => { const k = i.category || 'অন্যান্য'; (byCat[k] = byCat[k] || []).push(i); });
  const stockView = items === null ? <><Skeleton h={90} /><Skeleton h={90} /></> : all.length === 0
    ? <Empty icon="utensils" title={'এখনো কোনো ' + kind + ' নেই'} text={'আগে "' + (isFood ? 'মেনু তৈরি' : 'প্রোডাক্ট তৈরি') + '" ট্যাবে আইটেম যোগ করুন।'} />
    : <>
      <div className="stockSum">
        <div><b>{inStock}</b> অন · <b>{all.length - inStock}</b> অফ<small>শুধু অন করা আইটেম কাস্টমার অ্যাপে দেখা যাবে</small></div>
        <span><button type="button" onClick={() => setMany(all, true)}>সব অন</button><button type="button" onClick={() => setMany(all, false)}>সব অফ</button></span>
      </div>
      {Object.entries(byCat).map(([k, list]) => <section className="stockGroup" key={k}>
        <header><b>{k}</b><small>{list.filter(i => i.available).length}/{list.length} অন</small>
          <button type="button" onClick={() => setMany(list, true)}>সব অন</button><button type="button" onClick={() => setMany(list, false)}>সব অফ</button></header>
        {[...list].sort((a, b) => String(a.name).localeCompare(String(b.name))).map(i => <div className={'stockRow' + (i.available ? '' : ' out')} key={i.id}>
          <span className="mThumb xs">{i.photo ? <img src={i.photo} alt="" loading="lazy" /> : <Icon n="image" size={18} />}</span>
          <div><b>{i.name}</b><small className="mPrice">{tk(i.price)}</small></div>
          <button type="button" role="switch" aria-checked={!!i.available} aria-label={i.name + ' অন/অফ'} className={'switch' + (i.available ? ' on' : '')} onClick={() => toggleItem(i)} />
        </div>)}
      </section>)}
    </>;
  const quick = (QUICK[merchant.businessType] || QUICK.Restaurant).filter(q => q !== form?.category);

  return <section className="page">
    {header}
    <div className="pageBody">
      <div className="storeBar">
        <span className={'storeIc' + (open ? ' on' : '')}><Icon n="store" size={22} /></span>
        <div className="sb"><b>{open ? 'স্টোর খোলা আছে' : 'স্টোর বন্ধ'}</b><small>{open ? 'কাস্টমাররা এখন অর্ডার দিতে পারবে' : 'নতুন অর্ডার নেওয়া বন্ধ'}</small></div>
        <button type="button" role="switch" aria-checked={open} aria-label="স্টোর খোলা/বন্ধ" className={'switch' + (open ? ' on' : '')} onClick={toggleOpen} />
      </div>

      <button type="button" className="storeProfile" onClick={() => { setSp({ photo: store.photo || '', cuisine: store.cuisine || '' }); setSpErr(''); }}>
        <span className="spCover">{store.photo ? <img src={store.photo} alt="" /> : <Icon n="camera" size={26} />}</span>
        <span className="spTx"><b>{store.photo ? 'স্টোরের ছবি ও ধরন বদলান' : 'স্টোরের কভার ছবি যোগ করুন'}</b><small>{store.cuisine || 'কাস্টমার অ্যাপে আপনার ' + (isFood ? 'রেস্টুরেন্টের' : 'শপের') + ' ছবি দেখা যাবে'}</small></span>
        <Icon n="edit" size={18} />
      </button>

      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={view === 'manage'} className={view === 'manage' ? 'on' : ''} onClick={() => setView('manage')}><Icon n="edit" size={16} />{isFood ? 'মেনু তৈরি' : 'প্রোডাক্ট তৈরি'}</button>
        <button type="button" role="tab" aria-selected={view === 'stock'} className={view === 'stock' ? 'on' : ''} onClick={() => setView('stock')}><Icon n="check" size={16} />অন / অফ</button>
      </div>
      {err && <div className="err"><Icon n="alert" size={16} />{err}</div>}
      {view === 'stock' ? stockView : <>
      <button type="button" className="btnPrimary" onClick={openNew}><Icon n="plus" size={20} />নতুন {kind} যোগ করুন</button>

      {items === null ? <><Skeleton h={110} /><Skeleton h={110} /></> : items.length === 0
        ? <Empty icon="utensils" title={'এখনো কোনো ' + kind + ' নেই'} text="ছবি, নাম ও দাম দিয়ে প্রথম আইটেম যোগ করুন।" />
        : <>
          <div className="sectionTitle"><h2>{items.length}টি আইটেম</h2><span className="live"><i />{inStock}টি স্টকে</span></div>
          {cats.length > 0 && <div className="filters" role="tablist">{[['all', 'সব'], ...cats.map(c => [c, c])].map(([k, l]) => <button key={k} role="tab" aria-selected={cat === k} className={cat === k ? 'on' : ''} onClick={() => setCat(k)}>{l}</button>)}</div>}
          {shown.map(i => <article key={i.id} className={'mItem' + (i.available ? '' : ' out')}>
            <div className="mThumb">{i.photo ? <img src={i.photo} alt={i.name} loading="lazy" /> : <Icon n="image" size={28} />}</div>
            <div className="mBody">
              <b>{i.name}</b>
              {i.category && <small className="mCat">{i.category}</small>}
              {i.description && <small className="mDesc">{i.description}</small>}
              <span className="mPrice">{tk(i.price)}</span>
              <div className="mActions">
                <span className={'badge ' + (i.available ? 'on' : 'off')}>{i.available ? 'অন' : 'অফ'}</span>
                <small>{i.available ? 'কাস্টমার দেখছে' : 'লুকানো'}</small>
                <button type="button" className="roundBtn sm" onClick={() => openEdit(i)} aria-label="এডিট"><Icon n="edit" size={16} /></button>
                <button type="button" className="roundBtn sm danger" onClick={() => setDel(i)} aria-label="মুছুন"><Icon n="trash" size={16} /></button>
              </div>
            </div>
          </article>)}
        </>}
      </>}
    </div>

    <Sheet open={!!form} onClose={() => !busy && setForm(null)}>
      {form && <form className="authForm" onSubmit={save} noValidate>
        <h3>{editId ? 'আইটেম এডিট করুন' : 'নতুন ' + kind + ' যোগ করুন'}</h3>
        <button type="button" className="photoDrop" onClick={() => fileRef.current.click()} disabled={photoBusy}>
          {form.photo ? <><img src={form.photo} alt="" /><span className="chg"><Icon n="camera" size={16} />বদলান</span></>
            : photoBusy ? <Spinner /> : <><Icon n="camera" size={30} /><b>ছবি তুলুন বা বেছে নিন</b><small>ভালো ছবিতে বেশি অর্ডার আসে</small></>}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
        {form.photo && <button type="button" className="linkBtn left" onClick={() => set('photo', '')}><Icon n="trash" size={15} />ছবি সরান</button>}
        <Field label="নাম" icon="tag"><input value={form.name} maxLength={80} placeholder={isFood ? 'যেমন: চিকেন বিরিয়ানি' : 'প্রোডাক্টের নাম'} onChange={e => set('name', e.target.value)} /></Field>
        <Field label="দাম (৳)" icon="tag"><input type="number" inputMode="decimal" min="1" placeholder="0" value={form.price} onChange={e => set('price', e.target.value)} /></Field>
        <Field label="ক্যাটাগরি" icon="grid" optional><input value={form.category} maxLength={40} placeholder="যেমন: Burger" onChange={e => set('category', e.target.value)} /></Field>
        <div className="filters tight">{quick.map(q => <button type="button" key={q} onClick={() => set('category', q)}>{q}</button>)}</div>
        <Field label="বিবরণ" icon="doc" optional><textarea rows="2" maxLength={300} placeholder="উপকরণ, সাইজ বা বিশেষত্ব" value={form.description} onChange={e => set('description', e.target.value)} /></Field>
        <label className="chk"><input type="checkbox" checked={form.available} onChange={e => set('available', e.target.checked)} />এখন স্টকে আছে</label>
        {ferr && <div className="err"><Icon n="alert" size={16} />{ferr}</div>}
        <button className="btnPrimary" disabled={busy || photoBusy}>{busy ? <><Spinner />সেভ হচ্ছে…</> : 'সেভ করুন'}</button>
        <button type="button" className="btnGhost" disabled={busy} onClick={() => setForm(null)}>বাতিল</button>
      </form>}
    </Sheet>

    <Sheet open={!!sp} onClose={() => !spBusy && setSp(null)}>
      {sp && <form className="authForm" onSubmit={saveProfile} noValidate>
        <h3>স্টোরের ছবি ও ধরন</h3>
        <button type="button" className="photoDrop wide169" onClick={() => coverRef.current.click()} disabled={spBusy}>
          {sp.photo ? <><img src={sp.photo} alt="" /><span className="chg"><Icon n="camera" size={16} />বদলান</span></>
            : spBusy ? <Spinner /> : <><Icon n="camera" size={30} /><b>কভার ছবি তুলুন বা বেছে নিন</b><small>আড়াআড়ি (landscape) ছবি সবচেয়ে ভালো দেখায়</small></>}
        </button>
        <input ref={coverRef} type="file" accept="image/*" hidden onChange={pickCover} />
        {sp.photo && <button type="button" className="linkBtn left" onClick={() => setSp(s => ({ ...s, photo: '' }))}><Icon n="trash" size={15} />ছবি সরান</button>}
        <Field label={isFood ? 'খাবারের ধরন' : 'দোকানের ধরন'} icon="tag" optional><input value={sp.cuisine} maxLength={80} placeholder={isFood ? 'যেমন: বিরিয়ানি, কাচ্চি, ফাস্ট ফুড' : 'যেমন: মুদি, ফার্মেসি, ইলেকট্রনিক্স'} onChange={e => setSp(s => ({ ...s, cuisine: e.target.value }))} /></Field>
        {spErr && <div className="err"><Icon n="alert" size={16} />{spErr}</div>}
        <button className="btnPrimary" disabled={spBusy}>{spBusy ? <><Spinner />অপেক্ষা করুন…</> : 'সেভ করুন'}</button>
        <button type="button" className="btnGhost" disabled={spBusy} onClick={() => setSp(null)}>বাতিল</button>
      </form>}
    </Sheet>

    <Sheet open={!!del} onClose={() => !busy && setDel(null)}>
      {del && <>
        <span className="sheetIcon danger"><Icon n="trash" size={26} /></span>
        <h3>“{del.name}” মুছবেন?</h3>
        <p>মুছে ফেললে কাস্টমাররা আর এটি দেখতে পাবে না।</p>
        <button type="button" className="btnDanger" disabled={busy} onClick={remove}>{busy ? <><Spinner />অপেক্ষা করুন…</> : 'হ্যাঁ, মুছুন'}</button>
        <button type="button" className="btnGhost" disabled={busy} onClick={() => setDel(null)}>না, রেখে দিন</button>
      </>}
    </Sheet>
  </section>;
}

import React, { useEffect, useState } from 'react';
import { getMerchantApi, patchMerchantApi } from './cholvoApi.js';
import { Icon, Spinner } from './ui.jsx';

const valid = (lat, lng) => Number.isFinite(Number(lat)) && Number(lat) >= -90 && Number(lat) <= 90 && Number.isFinite(Number(lng)) && Number(lng) >= -180 && Number(lng) <= 180;

export default function BranchPickupSettings({ merchantId, onBack }) {
  const [branches, setBranches] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [busy, setBusy] = useState(''), [notice, setNotice] = useState('');
  async function load() {
    setLoading(true); setError('');
    try {
      const result = await getMerchantApi(`/merchants/${encodeURIComponent(merchantId)}/branches`);
      setBranches((result.branches || []).map(branch => ({ ...branch, latitude: branch.pickupLocation?.latitude == null ? '' : String(branch.pickupLocation.latitude), longitude: branch.pickupLocation?.longitude == null ? '' : String(branch.pickupLocation.longitude) })));
    } catch (e) { setError(e?.message || 'Branch list লোড করা যায়নি।'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [merchantId]);
  function update(branchId, patch) { setBranches(rows => rows.map(row => row.branchId === branchId ? { ...row, ...patch } : row)); }
  function locate(branch) {
    setError(''); setNotice('');
    if (!navigator.geolocation) { setError('এই ডিভাইসে GPS সুবিধা নেই।'); return; }
    setBusy('gps:' + branch.branchId);
    navigator.geolocation.getCurrentPosition(position => {
      update(branch.branchId, { latitude: position.coords.latitude.toFixed(7), longitude: position.coords.longitude.toFixed(7) });
      setBusy(''); setNotice(branch.name + ' branch-এর GPS নেওয়া হয়েছে। Save চাপুন।');
    }, e => { setBusy(''); setError(e.code === 1 ? 'Location permission দিন।' : 'GPS পাওয়া যায়নি। আবার চেষ্টা করুন।'); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
  }
  async function save(branch) {
    if (!valid(branch.latitude, branch.longitude)) { setError('সঠিক Latitude ও Longitude দিন।'); return; }
    setBusy('save:' + branch.branchId); setError(''); setNotice('');
    try {
      const pickupLocation = { latitude: Number(branch.latitude), longitude: Number(branch.longitude) };
      await patchMerchantApi(`/merchants/${encodeURIComponent(merchantId)}/branches/${encodeURIComponent(branch.branchId)}`, { pickupLocation });
      update(branch.branchId, { pickupLocation });
      setNotice(branch.name + ' branch-এর Pickup GPS সংরক্ষণ হয়েছে।');
    } catch (e) { setError(e?.message || 'GPS সংরক্ষণ করা যায়নি।'); }
    finally { setBusy(''); }
  }
  return <div className="mainContent">
    <div className="pageHeading"><button type="button" className="linkBtn" onClick={onBack}>← Back</button><h1>Branch Pickup GPS</h1><p>প্রতিটি শাখার দোকান/রেস্টুরেন্টের Pickup স্থানের GPS দিন। GPS ছাড়া শাখার অর্ডার Automatic Dispatch-এ পাঠানো যাবে না।</p></div>
    {error && <div className="err" role="alert"><Icon n="alert" size={16} />{error}</div>}
    {notice && <div className="success"><Icon n="check" size={17} />{notice}</div>}
    {loading ? <div className="empty"><Spinner /> Branch লোড হচ্ছে…</div> : branches.length === 0 ? <div className="empty">আপনার কোনো Branch পাওয়া যায়নি।</div> : branches.map(branch => <section className="card" key={branch.branchId} style={{ marginBottom: 14, padding: 16, borderRadius: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}><b>{branch.name}</b><small>{branch.active ? 'Active' : 'Inactive'}</small></div>
      <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 12px' }}>{branch.address || 'ঠিকানা দেওয়া নেই'}</p>
      {branch.serviceAreaId && <small style={{ display: 'block', marginBottom: 8 }}>Service Area: {branch.serviceAreaId}</small>}
      <label className="fld"><span className="fldLabel">Latitude</span><input type="number" step="any" value={branch.latitude} disabled={!branch.active} onChange={e => update(branch.branchId, { latitude: e.target.value })} placeholder="22.3569" /></label>
      <label className="fld"><span className="fldLabel">Longitude</span><input type="number" step="any" value={branch.longitude} disabled={!branch.active} onChange={e => update(branch.branchId, { longitude: e.target.value })} placeholder="91.7832" /></label>
      {branch.pickupLocation && <small style={{ display: 'block', color: 'var(--success, #18864b)', margin: '4px 0 10px' }}>বর্তমান GPS: {branch.pickupLocation.latitude}, {branch.pickupLocation.longitude}</small>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btnGhost slim" disabled={!branch.active || busy === 'gps:' + branch.branchId} onClick={() => locate(branch)}>{busy === 'gps:' + branch.branchId ? <><Spinner />GPS নিচ্ছে…</> : <><Icon n="locate" size={17} />Current GPS নিন</>}</button>
        <button type="button" className="btnPrimary" style={{ flex: 1, width: 'auto' }} disabled={!branch.active || busy === 'save:' + branch.branchId} onClick={() => save(branch)}>{busy === 'save:' + branch.branchId ? <><Spinner />সংরক্ষণ হচ্ছে…</> : 'GPS Save করুন'}</button>
      </div>
      {!branch.active && <small className="hint">Inactive branch-এর GPS পরিবর্তন করা যাবে না।</small>}
    </section>)}
    <button type="button" className="btnGhost" onClick={load} disabled={loading}>Refresh Branch List</button>
  </div>;
}

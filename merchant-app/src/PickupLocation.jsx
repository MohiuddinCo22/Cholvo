import React, { useState } from 'react';
import { Icon, Spinner } from './ui.jsx';
const valid = p => p && Number.isFinite(p.latitude) && p.latitude >= -90 && p.latitude <= 90 && Number.isFinite(p.longitude) && p.longitude >= -180 && p.longitude <= 180;
export default function PickupLocation({ value, onChange }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  function locate() {
    setError('');
    if (!navigator.geolocation) { setError('এই ডিভাইসে GPS সুবিধা নেই।'); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(pos => { onChange({ latitude: Number(pos.coords.latitude.toFixed(7)), longitude: Number(pos.coords.longitude.toFixed(7)) }); setBusy(false); }, e => { setBusy(false); setError(e.code === 1 ? 'Location permission দিন।' : 'GPS পাওয়া যায়নি। আবার চেষ্টা করুন।'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
  return <div className="pickupGpsBox"><b><Icon n="pin" size={17} /> Pickup GPS (ঐচ্ছিক)</b><p>দোকান/রেস্টুরেন্টের Pickup স্থানে দাঁড়িয়ে GPS নিন।</p><button type="button" className="btnGhost slim" disabled={busy} onClick={locate}>{busy ? <><Spinner />GPS নেওয়া হচ্ছে…</> : <><Icon n="locate" size={17} />বর্তমান অবস্থান নিন</>}</button>{valid(value) ? <small className="gpsOk"><Icon n="check" size={15} /> {value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}</small> : <small>GPS দেওয়া হয়নি — Admin পরে Map থেকে যোগ করতে পারবেন।</small>}{error && <small className="err">{error}</small>}</div>;
}

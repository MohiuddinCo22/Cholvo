import React, { useState } from 'react';
import { Field, Icon, Spinner } from './ui.jsx';

const valid = p => p && Number.isFinite(p.latitude) && p.latitude >= -90 && p.latitude <= 90 && Number.isFinite(p.longitude) && p.longitude >= -180 && p.longitude <= 180;
export default function PickupLocation({ value, onChange, required = false }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  function locate() {
    setError('');
    if (!navigator.geolocation) { setError('এই ডিভাইসে GPS সুবিধা নেই।'); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(pos => {
      const next = { latitude: Number(pos.coords.latitude.toFixed(7)), longitude: Number(pos.coords.longitude.toFixed(7)) };
      onChange(next); setBusy(false);
    }, err => {
      setBusy(false);
      setError(err.code === 1 ? 'Location permission দিন, অথবা পরে আবার চেষ্টা করুন।' : err.code === 3 ? 'GPS পেতে সময় শেষ হয়েছে। আবার চেষ্টা করুন।' : 'বর্তমান অবস্থান পাওয়া যায়নি।');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
  return <div className="card pickupGpsCard">
    <div className="cardHead"><h4><Icon n="pin" size={18} />Pickup GPS Location</h4><span className="sub">{required ? 'প্রয়োজনীয়' : 'ঐচ্ছিক'}</span></div>
    <p className="sub">Pickup ঠিকানার জায়গায় অবস্থান নিশ্চিত করে GPS দিন। শুধু ঠিকানা লিখলে GPS নিজে থেকে তৈরি হবে না।</p>
    <button type="button" className="btnSoft" onClick={locate} disabled={busy}>{busy ? <><Spinner />GPS নেওয়া হচ্ছে…</> : <><Icon n="locate" size={18} />বর্তমান অবস্থান নিন</>}</button>
    {valid(value) ? <p className="gpsCoordinates"><Icon n="check" size={16} /> {value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}</p> : <p className="sub">এখনো GPS দেওয়া হয়নি</p>}
    {error && <p className="err" role="alert">{error}</p>}
    {required && !valid(value) && <p className="sub warnTx">স্বয়ংক্রিয় Dispatch-এর জন্য Pickup GPS প্রয়োজন হবে।</p>}
  </div>;
}

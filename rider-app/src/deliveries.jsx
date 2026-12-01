import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { updateLocation } from './riderApi.js';
import { MAP } from './config.js';
import { useLang } from './i18n.js';
import { isFood, isMine } from './util.js';
import { OrderCard } from './orders.jsx';
import './strings.js';

const metres = (a, b, c, d) => {
  const R = 6371000, r = x => x * Math.PI / 180, dLat = r(c - a), dLng = r(d - b);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// Watches the phone's GPS. While the rider is ONLINE the position is saved on riders/{uid}
// (at most every 20 s, and only when moved ~15 m or after a minute) so Cholvo and, later, customers can see it.
// Works while the app is open. Tracking with the screen off needs a native background-location plugin (a later step).
export function useGps(riderId, online) {
  const [pos, setPos] = useState(null), [gpsErr, setGpsErr] = useState('');
  const last = useRef({ t: 0, lat: 0, lng: 0 });
  useEffect(() => {
    if (!riderId) return undefined;
    if (!navigator.geolocation) { setGpsErr('error'); return undefined; }
    last.current = { t: 0, lat: 0, lng: 0 };
    const id = navigator.geolocation.watchPosition(p => {
      const lat = p.coords.latitude, lng = p.coords.longitude, now = Date.now(), l = last.current;
      setPos({ lat, lng }); setGpsErr('');
      if (!online) return;
      if (now - l.t > 20000 && (now - l.t > 60000 || metres(l.lat, l.lng, lat, lng) > 15)) {
        last.current = { t: now, lat, lng };
        updateLocation({ latitude: lat, longitude: lng, accuracyMeters: p.coords.accuracy, heading: p.coords.heading, speedKph: Number.isFinite(p.coords.speed) && p.coords.speed >= 0 ? p.coords.speed * 3.6 : undefined }).catch(() => {});
      }
    }, e => setGpsErr(e && e.code === 1 ? 'denied' : 'error'), { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [riderId, online]);
  return { pos, gpsErr };
}

export function Deliveries({ rider, orders, pos, gpsErr, setOpen, toggle, busy }) {
  const { t } = useLang();
  const el = useRef(null), map = useRef(null), pin = useRef(null);
  const [kind, setKind] = useState('food');
  const online = !!rider.isOnline;

  useEffect(() => {
    const m = L.map(el.current, { zoomControl: false }).setView(MAP.center, MAP.zoom);
    L.tileLayer(MAP.tiles, { maxZoom: 19, attribution: MAP.attribution }).addTo(m);
    map.current = m;
    const id = setTimeout(() => m.invalidateSize(), 250);
    return () => { clearTimeout(id); m.remove(); map.current = null; pin.current = null; };
  }, []);

  useEffect(() => {
    if (!map.current || !pos) return;
    const ll = [pos.lat, pos.lng];
    if (!pin.current) {
      pin.current = L.marker(ll, { icon: L.divIcon({ className: 'riderPin', html: '<span>🏍️</span>', iconSize: [38, 38], iconAnchor: [19, 19] }) }).addTo(map.current);
      map.current.setView(ll, 15);
    } else pin.current.setLatLng(ll);
  }, [pos]);

  const mine = orders.filter(o => isMine(o) && (kind === 'food' ? isFood(o) : !isFood(o)));
  const here = () => { if (map.current && pos) map.current.setView([pos.lat, pos.lng], 16); };

  return <div className="deliv">
    <div className="mapWrap">
      <div ref={el} className="mapEl" />
      <button type="button" className={'mapOnline ' + (online ? 'on' : 'off')} disabled={busy} onClick={toggle}>{online ? t('online') : t('offline')}</button>
      <button type="button" className="mapHere" onClick={here} aria-label={t('myLocation')}>◎</button>
      {gpsErr === 'denied' && <div className="mapMsg">{t('gpsDenied')}</div>}
      {!pos && !gpsErr && <div className="mapMsg">{t('gpsWait')}</div>}
    </div>
    <div className="subTabs">
      <button type="button" className={kind === 'food' ? 'on' : ''} onClick={() => setKind('food')}>{t('foodOrders')}</button>
      <button type="button" className={kind === 'parcel' ? 'on' : ''} onClick={() => setKind('parcel')}>{t('parcelOrders')}</button>
    </div>
    <div className="delivList">
      {rider.zone && <small className="zoneTag">{t('zoneLabel')}: {rider.zone}</small>}
      {mine.length === 0
        ? <div className="emptyState"><b style={{ color: 'var(--orange)' }}>{t('noPending')}</b><small>{t('stayZone')}</small></div>
        : mine.map(o => <OrderCard key={o.id} o={o} onOpen={() => setOpen(o.id)} />)}
    </div>
  </div>;
}

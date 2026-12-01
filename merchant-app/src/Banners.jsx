import React, { useEffect, useRef, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { db, IS_STAGING } from './firebase.js';

// The banner pictures are files in the website repo's banners/ folder; the admin panel manages the list.
const BASE = (IS_STAGING ? 'https://dev-rider-management.cholvo.pages.dev' : 'https://cholvo.pages.dev') + '/banners/';

export default function BannerSlider() {
  const [list, setList] = useState([]), [bad, setBad] = useState({}), [idx, setIdx] = useState(0);
  const box = useRef(null), cur = useRef(0);

  useEffect(() => {
    let live = true;
    getDocs(collection(db, 'banners')).then(s => {
      if (!live) return;
      setList(s.docs.map(d => ({ id: d.id, ...d.data() })).filter(b => b.active === true && b.file).sort((a, b) => (a.order || 0) - (b.order || 0)));
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  const shown = list.filter(b => !bad[b.id]);

  // slides automatically every 4 seconds
  useEffect(() => {
    if (shown.length < 2) return undefined;
    const t = setInterval(() => {
      const n = (cur.current + 1) % shown.length;
      if (box.current) box.current.scrollTo({ left: n * box.current.clientWidth, behavior: 'smooth' });
    }, 4000);
    return () => clearInterval(t);
  }, [shown.length]);

  function onScroll(e) {
    const w = e.target.clientWidth;
    if (!w) return;
    const i = Math.round(e.target.scrollLeft / w);
    if (i !== cur.current) { cur.current = i; setIdx(i); }
  }

  if (!shown.length) return null;
  return <section className="bannerWrap" aria-label="Offers">
    <div className="bannerTrack" ref={box} onScroll={onScroll}>
      {shown.map(b => <div className="bannerSlide" key={b.id}>
        <img src={BASE + b.file} alt={b.title || 'Offer'} onError={() => setBad(x => ({ ...x, [b.id]: true }))} />
      </div>)}
    </div>
    {shown.length > 1 && <div className="bannerDots">{shown.map((b, i) => <i key={b.id} className={i === idx ? 'on' : ''} />)}</div>}
  </section>;
}

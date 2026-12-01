import React, { useEffect, useState } from 'react';

// Opening animation: white (the same white as the logo picture), logo in the middle.
// Looks the same as the native launch screen (android-res/drawable/splash.xml), then animates and fades away.
export default function Splash({ onDone, ms = 2300 }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setOut(true), ms), b = setTimeout(onDone, ms + 450);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [ms, onDone]);
  return <div className={'splash' + (out ? ' out' : '')} aria-hidden="true">
    <div className="splashStage">
      <span className="ring r1" /><span className="ring r2" />
      <img className="splashLogo" src="/cholvo-logo.jpg" alt="" />
    </div>
    <div className="splashBar"><i /></div>
  </div>;
}

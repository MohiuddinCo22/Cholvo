import React from 'react';
import './update.css';

// Cholvo-branded update screen. Used for both cases:
//   optional  -> floating card over the app, with "Update Now" and "Later"
//   mandatory -> full screen, "Update Now" only (the app behind it is not even loaded)
// Release notes are shown as plain text (never as HTML).
export default function UpdateView({ info, text, appName, logo, onLater }) {
  const mand = info.mode === 'mandatory';
  return <div className={'cvUpd' + (mand ? ' cvUpdMand' : '')} role="dialog" aria-modal="true" aria-labelledby="cvUpdTitle">
    <div className="cvUpdCard">
      <div className="cvUpdHead">
        <span className="cvUpdLogo"><img src={logo} alt="" /></span>
        <small>{appName}</small>
        <span className="cvUpdBadge">{mand ? text.badgeMand : text.badge}</span>
      </div>
      <div className="cvUpdBody">
        <h2 id="cvUpdTitle">{mand ? text.titleMand : text.title}</h2>
        <p className="cvUpdLead">{mand ? text.leadMand : text.lead}</p>
        <div className="cvUpdVer">
          <span><small>{text.current}</small><b>{info.current}</b></span>
          <i aria-hidden="true">→</i>
          <span className="new"><small>{text.newVer}</small><b>{info.version}</b></span>
        </div>
        {info.notes.length > 0 && <div className="cvUpdNotes">
          <h3>{text.notes}</h3>
          <ul>{info.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>}
        <p className="cvUpdHow">{text.how}</p>
        <a className="cvUpdBtn" href={info.url} target="_blank" rel="noreferrer">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="m7 11 5 5 5-5" /><path d="M5 20h14" /></svg>
          {text.now}
        </a>
        {!mand && <button type="button" className="cvUpdLater" onClick={onLater}>{text.later}</button>}
      </div>
    </div>
  </div>;
}

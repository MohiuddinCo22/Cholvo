import React from 'react';
import BannerSlider from './Banners.jsx';
import { fmt } from './OrderCard.jsx';
import { CountUp, Empty, Icon, Skeleton, StatusChip } from './ui.jsx';

const tk = n => '৳' + (Number(n) || 0).toLocaleString('en-US');

// Home screen (matches the CHOLVO Merchant Partner design). All data comes from props; nothing is hard-coded.
export default function Home({ t, merchantName, isFood, orders, todayCount, wallet, foodNew, err, success, go }) {
  const recent = (orders || []).slice(0, 3);
  return <>
    <section className="greet">
      <div><h1>{t('greet')}</h1><p>{t('greet.sub')}</p><small>{merchantName}</small></div>
      <span className="greetArt" aria-hidden="true"><Icon n="bike" size={74} sw={1.3} /></span>
    </section>

    <section className="walletRow">
      <div className="wallet">
        <span className="wIc"><Icon n="wallet" size={26} /></span>
        <div className="wTxt"><small>{t('wallet')}</small><b>{tk(wallet)}</b></div>
        <button type="button" className="wAdd" onClick={() => go('addMoney')}>{t('addMoney')}<Icon n="plus" size={15} sw={2.6} /></button>
      </div>
      <button type="button" className="todayCard" onClick={() => go('orders')}>
        <small><Icon n="list" size={15} />{t('today')}</small>
        <span><b><CountUp value={orders === null ? null : todayCount} /></b><Icon n="right" size={16} /></span>
      </button>
    </section>

    <section className="qa4" aria-label="Quick actions">
      <button type="button" onClick={() => go('store')}><span><Icon n="store" size={26} /></span>{t('qa.store')}</button>
      <button type="button" onClick={() => go('schedule')}><span><Icon n="calendar" size={26} /></span>{t('qa.schedule')}</button>
      <button type="button" onClick={() => go('support')}><span><Icon n="headset" size={26} /></span>{t('qa.support')}</button>
      <button type="button" onClick={() => go('more')}><span><Icon n="dots" size={26} /></span>{t('qa.more')}</button>
    </section>

    <button type="button" className={'foodBar' + (foodNew ? ' hot' : '')} onClick={() => go('food')}>
      <span className="fbIc"><Icon n="bell" size={24} />{foodNew > 0 && <i className="foBadge">{foodNew}</i>}</span>
      <div><b>{foodNew ? foodNew + t('food.new') : t(isFood ? 'food' : 'shop')}</b><small>{foodNew ? t('food.newSub') : t('food.sub')}</small></div>
      <Icon n="right" size={18} />
    </button>

    <section className="bookBox">
      <div className="bbHead">
        <span className="bbIc"><Icon n="box" size={28} /></span>
        <div><h2>{t('book')}</h2><p>{t('book.sub')}</p></div>
        <span className="bbPill"><Icon n="bolt" size={14} sw={2.4} />{t('book.quick')}</span>
      </div>
      <div className="bbTiles">
        <button type="button" className="bbTile" style={{ backgroundImage: 'url(/book-photo.jpg)' }} onClick={() => go('bookPhoto')}>
          <span className="bbLbl"><Icon n="camera" size={22} /><b>{t('book.photo')}</b><small>{t('book.photoSub')}</small></span>
        </button>
        <span className="bbOr">{t('or')}</span>
        <button type="button" className="bbTile" style={{ backgroundImage: 'url(/book-voice.jpg)' }} onClick={() => go('bookVoice')}>
          <span className="bbStar"><Icon n="star" size={13} sw={2.4} />{t('book.popular')}</span>
          <span className="bbLbl"><Icon n="mic" size={22} /><b>{t('book.voice')}</b><small>{t('book.voiceSub')}</small></span>
        </button>
      </div>
    </section>

    <button type="button" className="manualRow" onClick={() => go('bookManual')}>
      <span className="mrIc"><Icon n="keyboard" size={28} /></span>
      <div><b>{t('manual')}</b><small>{t('manual.sub')}</small></div>
      <Icon n="right" size={20} sw={2.4} />
    </button>

    <BannerSlider />
    {success}

    <section className="recentBox">
      <div className="rbHead"><h2><Icon n="clock" size={22} />{t('recent')}</h2><button type="button" onClick={() => go('orders')}>{t('seeAll')}<Icon n="right" size={16} /></button></div>
      {err && <div className="err"><Icon n="alert" size={16} />{err}</div>}
      {orders === null ? <Skeleton h={64} />
        : recent.length === 0 ? <Empty title={t('recent.empty')} />
        : recent.map(o => <button type="button" key={o.id} className="rbRow" onClick={() => go('track', o.tn)}>
          <span className="rbThumb"><Icon n="box" size={26} /></span>
          <div><b>#{o.tn}</b><small>{fmt(o.createdAt)}</small></div>
          <StatusChip status={o.status} />
        </button>)}
    </section>
  </>;
}

import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import UpdateGate from './UpdateGate.jsx';
import './styles.css';
import './ui.css';

// If a screen ever crashes, show a message with a reload button instead of closing the app; the error is kept for support.
class Guard extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { try { localStorage.setItem('rdLastError', String((err && err.stack) || err).slice(0, 1500) + '\n' + String(info && info.componentStack).slice(0, 500)); } catch (_) {} }
  render() {
    if (!this.state.err) return this.props.children;
    return <main className="lg"><div className="lgForm" style={{ textAlign: 'center' }}>
      <h1>Something went wrong</h1>
      <p className="lgSub">Please reload. If it happens again, tell Cholvo support.</p>
      <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, color: '#a52f2b', textAlign: 'left' }}>{String(this.state.err && this.state.err.message || this.state.err).slice(0, 300)}</pre>
      <button className="lgBtn" onClick={() => location.reload()}>Reload</button></div></main>;
  }
}
createRoot(document.getElementById('root')).render(<Guard><UpdateGate><App /></UpdateGate></Guard>);

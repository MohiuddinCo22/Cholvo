import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AppProvider } from './store.jsx';
import { OrdersProvider } from './data.js';
import { initBack } from './back.js';
import './styles.css';

initBack();

class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { bad: false }; }
  static getDerivedStateFromError() { return { bad: true }; }
  render() {
    if (!this.state.bad) return this.props.children;
    return <div className="crash"><img src="/cholvo-logo.png" alt="" width="64" height="64" /><b>Something went wrong</b><button type="button" className="btnPrimary slim" onClick={() => location.reload()}>Reload</button></div>;
  }
}

createRoot(document.getElementById('root')).render(<Boundary><AppProvider><OrdersProvider><App /></OrdersProvider></AppProvider></Boundary>);

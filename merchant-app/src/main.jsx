import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import UpdateGate from './UpdateGate.jsx';
import './styles.css';
import { initBack } from './back.js';
initBack();
createRoot(document.getElementById('root')).render(<UpdateGate><App /></UpdateGate>);

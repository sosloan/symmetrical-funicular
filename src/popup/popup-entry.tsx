import React from 'react';
import { createRoot } from 'react-dom/client';
import Popup from './popup';
import './popup.css';

// Entry point for the popup React app
const container = document.getElementById('popup-root');
if (container) {
  const root = createRoot(container);
  root.render(<Popup />);
} else {
  console.error('Popup root element not found');
}

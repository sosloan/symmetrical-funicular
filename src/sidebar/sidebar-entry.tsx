import React from 'react';
import { createRoot } from 'react-dom/client';
import { Sidebar } from './Sidebar';
import '../styles/sidebar.css';

// Entry point for the sidebar React app
const container = document.getElementById('sidebar-root');
if (container) {
  const root = createRoot(container);
  root.render(<Sidebar />);
} else {
  console.error('Sidebar root element not found');
}

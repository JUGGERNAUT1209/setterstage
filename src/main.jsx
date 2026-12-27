import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles.css';
import { useStore } from './store.js';

if (import.meta.env.DEV) window.__sf = useStore; // debugging handle in dev only

createRoot(document.getElementById('root')).render(<App />);

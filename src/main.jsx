import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { installGlobalDebug } from './lib/debugLogger.js';
import { registerAppServiceWorker } from './lib/registerServiceWorker.js';
import './styles/app.css';

installGlobalDebug();

registerAppServiceWorker();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);

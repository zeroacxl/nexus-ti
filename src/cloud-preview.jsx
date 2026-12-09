import React from 'react';
import { createRoot } from 'react-dom/client';
import CloudLoginPreview from './components/CloudLoginPreview.jsx';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <CloudLoginPreview />
  </React.StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initReporting } from './lib/report';
import { registerServiceWorker } from './lib/registerServiceWorker';
import './index.css';

initReporting();
registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

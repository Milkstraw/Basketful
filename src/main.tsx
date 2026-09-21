import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initReporting } from './lib/report';
import { requestPersistentStorage } from './lib/persistStorage';
import { registerServiceWorker } from './lib/registerServiceWorker';
import './index.css';

initReporting();
registerServiceWorker();
requestPersistentStorage();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

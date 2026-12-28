import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { purgeLegacyTextbookAndDraftStorage } from './shared/storage';
import './index.css';

purgeLegacyTextbookAndDraftStorage();

createRoot(document.getElementById('root')!).render(<App />);

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Registration can be blocked in restricted preview iframes; fail silently.
    });
  });
}

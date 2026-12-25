import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { dispatchGmpQuotaExceeded } from './lib/mapsQuota.ts';

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

// Register Google Maps quota/auth failure listeners before React mounts
if (typeof window !== 'undefined') {
  window.gm_authFailure = () => {
    dispatchGmpQuotaExceeded();
  };

  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    try {
      const joined = args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ');
      if (/OverQuotaMapError|QuotaExceededError|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT/i.test(joined)) {
        dispatchGmpQuotaExceeded();
      }
    } catch {
      // Ignore inspection errors
    }
    originalConsoleError(...args);
  };
}

createRoot(document.getElementById('root')!).render(<App />);

import { prepareSessionRecovery } from "./hooks/sceneSession/sessionPersistence";
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './styles/design-system.css';
import { ensureProjectAssetRuntime } from './lib/creatorProjectAssets';

const render = () => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
// Restored project references must be served before the first image is requested.
Promise.allSettled([ensureProjectAssetRuntime(), prepareSessionRecovery()]).then(results => {
  for (const result of results) if (result.status === "rejected") console.warn("Startup recovery:", result.reason);
  render();
});

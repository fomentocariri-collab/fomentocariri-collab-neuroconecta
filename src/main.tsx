import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './contexts/AuthContext';
import { AccessProvider } from './contexts/AccessContext';
import { FocusTimerProvider } from './contexts/FocusTimerContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SaveNoticeBanner } from './components/SaveNoticeBanner';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <AccessProvider>
          <FocusTimerProvider>
            <App />
            <SaveNoticeBanner />
          </FocusTimerProvider>
        </AccessProvider>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
);


import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { AnnouncementBar } from '@/components/layout/AnnouncementBar';
import { UpdateManager } from '@/components/layout/UpdateManager';
import { DevtoolsGuard } from '@/components/guard/DevtoolsGuard';
import { PointerFx } from '@/components/fx/PointerFx';
import { SlideIndicators } from '@/components/fx/SlideIndicators';
import { BackToTop } from '@/components/fx/BackToTop';
import { queryClient } from '@/lib/queryClient';
import { AuthProvider } from '@/providers/AuthProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { startPwa } from '@/lib/pwa';
import { watchShelf } from '@/features/convert/shelf';
import '@/styles/kaned.css';
import { SearchTracker } from '@/components/layout/SearchTracker';
import '@/styles/app.css';
import '@/features/subjects/subject-detail.css';
import '@/features/subjects/pathway.css';
import '@/styles/mobile-shell.css';

startPwa();
watchShelf();

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element in index.html');

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <DevtoolsGuard />
            <PointerFx />
            <SlideIndicators />
            <BackToTop />
            <AnnouncementBar />
            <SearchTracker />
            <UpdateManager />
            <App />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

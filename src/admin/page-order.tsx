import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/globals.css'
import { Toaster } from '@/components/ui/sonner'
import { ErrorBoundary } from './components/ErrorBoundary'
import { PageOrder } from './pages/PageOrder'

const root = document.getElementById('werocket-admin-root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary standalone>
        <div id="werocket-app" className="werocket-wrap bg-background">
          <PageOrder postType={root.dataset.postType ?? 'page'} label={root.dataset.label ?? 'Pages'} />
          <Toaster richColors position="bottom-right" />
        </div>
      </ErrorBoundary>
    </StrictMode>
  )
}

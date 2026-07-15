// fake commit
import {
  QueryClientProvider,
} from '@tanstack/react-query'
import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { ThemeProvider } from './components/theme-provider.tsx'
import { DirectionProvider } from './components/ui/direction.tsx'
import { Toaster } from './components/ui/sonner.tsx'
import { queryClient } from './query-client'
import { router } from './routes'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <DirectionProvider dir="rtl" direction="rtl">
        <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
          <RouterProvider router={router} />
        </ThemeProvider>
        <Toaster
          richColors
          theme="light"
          style={{ fontFamily: 'unset' }}
          position="bottom-right"
          closeButton
        />
      </DirectionProvider>
    </QueryClientProvider>
  </StrictMode>,
)

// Keyboard shortcuts for navigation same as browser back/forward
window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === '[') {
    window.history.back()
  }
  if ((e.metaKey || e.ctrlKey) && e.key === ']') {
    window.history.forward()
  }
})

import {
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { DirectionProvider } from './components/ui/direction.tsx'
import { Toaster } from './components/ui/sonner.tsx'
import { router } from './routes'
import './index.css'

const queryClient = new QueryClient()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <DirectionProvider dir="rtl" direction="rtl">
        <RouterProvider router={router} />
        <Toaster
          richColors
          theme="light"
          style={{ fontFamily: 'unset' }}
          position="bottom-center"
        />
      </DirectionProvider>
    </QueryClientProvider>
  </StrictMode>,
)

// Use contextBridge
window.ipcRenderer.on('main-process-message', (_event, message) => {
  console.log(message)
})

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === '[') {
    const isLoginPage = !window.location.hash || window.location.hash === '#/' || window.location.hash === '#'
    if (isLoginPage)
      return
    window.history.back()
  }
  if ((e.metaKey || e.ctrlKey) && e.key === ']') {
    window.history.forward()
  }
})

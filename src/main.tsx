import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'

import App from './App.tsx'
import { DirectionProvider } from './components/ui/direction.tsx'
import { Toaster } from './components/ui/sonner.tsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DirectionProvider dir="rtl" direction="rtl">
      <App />

      <Toaster
        richColors
        theme="light"
        style={{ fontFamily: 'unset' }}
        position="bottom-center"
      />
    </DirectionProvider>
  </StrictMode>,
)

// Use contextBridge
window.ipcRenderer.on('main-process-message', (_event, message) => {
  console.log(message)
})

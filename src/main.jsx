import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import SandboxBoundary from './SandboxBoundary.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SandboxBoundary><App /></SandboxBoundary>
  </StrictMode>,
)

import './RecordIcons.css'

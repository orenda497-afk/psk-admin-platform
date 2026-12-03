import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import './styles/ops2-tokens.css'
import { isOps2Active } from './lib/ops2'

// VITE_OPS2 is off by default. When off, <html> gets no extra class and no token is applied, so the UI is unchanged.
if (isOps2Active()) document.documentElement.classList.add('ops2')

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

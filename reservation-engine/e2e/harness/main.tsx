// Test harness only: renders the real Website Operations screens. The backend is replaced at the network layer by the test.
import React from 'react'
import ReactDOM from 'react-dom/client'
import '../../../src/index.css'
import WebsiteOperations from '../../../src/website/WebsiteOperations'
import TechnicalConsole from '../../../src/website/TechnicalConsole'
const Page = location.hash === '#tech' ? TechnicalConsole : WebsiteOperations
ReactDOM.createRoot(document.getElementById('root')!).render(<Page />)

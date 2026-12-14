import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { DepartmentDataProvider } from './context/DepartmentDataContext.jsx'
import FacultyRoute from './faculty/FacultyRoute.jsx'
import LabRoute from './lab/LabRoute.jsx'

const route = window.location.pathname.replace(/\/+$/, '')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {route === '/faculty' ? (
      <FacultyRoute />
    ) : (
      <DepartmentDataProvider>
        {route === '/lab' ? <LabRoute /> : <App />}
      </DepartmentDataProvider>
    )}
  </StrictMode>,
)

if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Service worker registration failed or unsupported in current context
      });
    });
  } else {
    // A worker left over from a production preview would serve stale
    // modules to the dev server, so remove it during development.
    navigator.serviceWorker.getRegistrations()
      .then((registrations) => registrations.forEach((r) => r.unregister()))
      .catch(() => {});
  }
}

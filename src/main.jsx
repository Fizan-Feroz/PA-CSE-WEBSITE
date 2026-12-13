import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { DepartmentDataProvider } from './context/DepartmentDataContext.jsx'
import FacultyRoute from './faculty/FacultyRoute.jsx'

const isFacultyRoute = window.location.pathname.replace(/\/+$/, '') === '/faculty'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isFacultyRoute ? (
      <FacultyRoute />
    ) : (
      <DepartmentDataProvider>
        <App />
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

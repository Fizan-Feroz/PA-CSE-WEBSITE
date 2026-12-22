import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './settings/displayPrefs.js'
import App from './App.jsx'
import { DepartmentDataProvider } from './context/DepartmentDataContext.jsx'
import FacultyRoute from './faculty/FacultyRoute.jsx'
import LabRoute from './lab/LabRoute.jsx'
import FeedbackRoute from './feedback/FeedbackRoute.jsx'

const route = window.location.pathname.replace(/\/+$/, '')
const feedbackId = /^\/feedback\/([A-Za-z0-9-]{1,40})$/.exec(route)?.[1]

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {route === '/faculty' ? (
      <FacultyRoute />
    ) : feedbackId ? (
      <FeedbackRoute formId={feedbackId} />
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

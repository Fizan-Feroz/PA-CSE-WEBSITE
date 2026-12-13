const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

let gisScriptPromise = null;

export function loadGoogleIdentityScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In requires a browser environment.'));
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google.accounts.id);
  }

  if (gisScriptPromise) {
    return gisScriptPromise;
  }

  gisScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;

    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve(window.google.accounts.id);
      } else {
        gisScriptPromise = null;
        script.remove();
        reject(new Error('Google Identity Services loaded without accounts API.'));
      }
    };

    script.onerror = () => {
      gisScriptPromise = null;
      script.remove();
      reject(new Error('Could not load Google Sign-In script. Check network or content blockers.'));
    };

    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

export function renderGoogleSignInButton(containerEl, { clientId, onCredential }) {
  if (!containerEl || !clientId || !window.google?.accounts?.id) return;

  const availableWidth = containerEl.clientWidth || 260;
  const buttonWidth = Math.min(280, Math.max(200, availableWidth));

  containerEl.replaceChildren();

  window.google.accounts.id.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response?.credential) {
        onCredential(response.credential);
      }
    },
    auto_select: false,
    cancel_on_tap_outside: true
  });

  window.google.accounts.id.renderButton(containerEl, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'signin_with',
    shape: 'rectangular',
    logo_alignment: 'left',
    width: buttonWidth
  });
}

export function disableGoogleAutoSelect() {
  try {
    window.google?.accounts?.id?.disableAutoSelect?.();
  } catch {
    // Ignore if GIS is not loaded.
  }
}

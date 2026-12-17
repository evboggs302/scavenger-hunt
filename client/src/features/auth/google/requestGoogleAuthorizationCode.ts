const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const GIS_LOAD_TIMEOUT_MS = 8_000;

type GoogleCodeResponse = {
  code?: string;
  error?: string;
};

type GoogleCodeError = {
  type?: string;
};

type GoogleCodeClientConfig = {
  client_id: string;
  scope: string;
  ux_mode: "popup";
  callback: (response: GoogleCodeResponse) => void;
  error_callback: (error: GoogleCodeError) => void;
};

type GoogleCodeClient = {
  requestCode: () => void;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initCodeClient: (config: GoogleCodeClientConfig) => GoogleCodeClient;
        };
      };
    };
  }
}

export class MissingGoogleClientIdError extends Error {
  constructor() {
    super("Google sign-in failed.");
    this.name = "MissingGoogleClientIdError";
  }
}

const isGoogleIdentityReady = () =>
  Boolean(window.google?.accounts?.oauth2?.initCodeClient);

const scriptReadyState = (script: HTMLScriptElement) =>
  (script as HTMLScriptElement & { readyState?: string }).readyState;

let googleIdentityLoad: Promise<void> | null = null;
let googleIdentityLoadTimeout: ReturnType<typeof setTimeout> | undefined;

const loadGoogleIdentityServices = () => {
  if (isGoogleIdentityReady()) {
    return Promise.resolve();
  }
  if (googleIdentityLoad) {
    return googleIdentityLoad;
  }

  let settled = false;
  const pending = new Promise<void>((resolve, reject) => {
    const clearLoadTimeout = () => {
      if (googleIdentityLoadTimeout) {
        clearTimeout(googleIdentityLoadTimeout);
        googleIdentityLoadTimeout = undefined;
      }
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      clearLoadTimeout();
      googleIdentityLoad = null;
      reject(new Error("Google sign-in failed."));
    };
    const finish = (script: HTMLScriptElement) => {
      script.dataset.gis = isGoogleIdentityReady() ? "loaded" : "error";
      if (isGoogleIdentityReady()) {
        if (settled) return;
        settled = true;
        clearLoadTimeout();
        googleIdentityLoad = null;
        resolve();
        return;
      }
      fail();
    };

    googleIdentityLoadTimeout = setTimeout(fail, GIS_LOAD_TIMEOUT_MS);

    const watchScript = (script: HTMLScriptElement) => {
      script.addEventListener("load", () => finish(script), { once: true });
      script.addEventListener(
        "error",
        () => {
          script.dataset.gis = "error";
          fail();
        },
        { once: true }
      );
      if (isGoogleIdentityReady()) {
        finish(script);
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`
    );
    if (existing) {
      if (existing.dataset.gis === "error") {
        existing.remove();
      } else if (
        existing.dataset.gis === "loaded" ||
        scriptReadyState(existing) === "complete" ||
        scriptReadyState(existing) === "loaded"
      ) {
        finish(existing);
        return;
      } else {
        watchScript(existing);
        return;
      }
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    watchScript(script);
    document.head.appendChild(script);
  });

  if (!settled) {
    googleIdentityLoad = pending;
  }
  return pending;
};

export const resetGoogleIdentityLoadForTests = () => {
  if (googleIdentityLoadTimeout) {
    clearTimeout(googleIdentityLoadTimeout);
    googleIdentityLoadTimeout = undefined;
  }
  googleIdentityLoad = null;
};

export const requestGoogleAuthorizationCode = async () => {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new MissingGoogleClientIdError();
  }

  await loadGoogleIdentityServices();
  const initCodeClient = window.google?.accounts?.oauth2?.initCodeClient;
  if (!initCodeClient) {
    throw new Error("Google sign-in failed.");
  }

  return new Promise<string | null>((resolve, reject) => {
    let settled = false;
    const finish = (code: string | null, failed = false) => {
      if (settled) return;
      settled = true;
      if (failed) {
        reject(new Error("Google sign-in failed."));
        return;
      }
      resolve(code);
    };

    const client = initCodeClient({
      client_id: clientId,
      scope: "openid email profile",
      ux_mode: "popup",
      callback: (response) => {
        const code = response.code?.trim();
        if (code) {
          finish(code);
          return;
        }
        finish(null, Boolean(response.error));
      },
      error_callback: (error) => {
        finish(null, error.type !== "popup_closed");
      },
    });
    client.requestCode();
  });
};

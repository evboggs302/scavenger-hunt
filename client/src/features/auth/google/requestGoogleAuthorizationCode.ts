const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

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

const loadGoogleIdentityServices = () =>
  new Promise<void>((resolve, reject) => {
    if (window.google?.accounts?.oauth2?.initCodeClient) {
      resolve();
      return;
    }

    const fail = () => reject(new Error("Google sign-in failed."));
    const finish = () => {
      if (window.google?.accounts?.oauth2?.initCodeClient) {
        resolve();
        return;
      }
      fail();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener("load", finish, { once: true });
      existing.addEventListener("error", fail, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", finish, { once: true });
    script.addEventListener("error", fail, { once: true });
    document.head.appendChild(script);
  });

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

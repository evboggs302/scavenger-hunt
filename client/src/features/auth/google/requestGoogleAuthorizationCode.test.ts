import {
  requestGoogleAuthorizationCode,
  resetGoogleIdentityLoadForTests,
} from "./requestGoogleAuthorizationCode";

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

describe("requestGoogleAuthorizationCode", () => {
  const requestCode = vi.fn();
  const initCodeClient = vi.fn();

  const installGoogle = () => {
    window.google = {
      accounts: {
        oauth2: {
          initCodeClient,
        },
      },
    };
  };

  beforeEach(() => {
    requestCode.mockReset();
    initCodeClient.mockReset();
    initCodeClient.mockImplementation(() => ({ requestCode }));
    installGoogle();
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "client-id.apps.googleusercontent.com");
  });

  afterEach(() => {
    resetGoogleIdentityLoadForTests();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    delete window.google;
    document
      .querySelectorAll(`script[src="${GIS_SCRIPT_SRC}"]`)
      .forEach((script) => script.remove());
  });

  it("requests a popup authorization code without an hd limit", async () => {
    const pending = requestGoogleAuthorizationCode();
    await vi.waitFor(() => {
      expect(initCodeClient).toHaveBeenCalledTimes(1);
    });

    const config = initCodeClient.mock.calls[0][0];
    expect(config).toMatchObject({
      client_id: "client-id.apps.googleusercontent.com",
      scope: "openid email profile",
      ux_mode: "popup",
    });
    expect(config.hd).toBeUndefined();
    expect(requestCode).toHaveBeenCalledTimes(1);

    config.callback({ code: "auth-code" });
    await expect(pending).resolves.toBe("auth-code");
  });

  it("treats a closed popup as cancel", async () => {
    const pending = requestGoogleAuthorizationCode();
    await vi.waitFor(() => {
      expect(initCodeClient).toHaveBeenCalledTimes(1);
    });
    const config = initCodeClient.mock.calls[0][0];

    config.error_callback({ type: "popup_closed" });

    await expect(pending).resolves.toBeNull();
  });

  it("does not request a code when the client id is missing", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");

    await expect(requestGoogleAuthorizationCode()).rejects.toThrow(
      "Google sign-in failed."
    );
    expect(initCodeClient).not.toHaveBeenCalled();
    expect(requestCode).not.toHaveBeenCalled();
  });

  it("fails immediately when an existing GIS script already finished without the client", async () => {
    delete window.google;
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.dataset.gis = "loaded";
    document.head.appendChild(script);

    await expect(requestGoogleAuthorizationCode()).rejects.toThrow(
      "Google sign-in failed."
    );
    expect(initCodeClient).not.toHaveBeenCalled();
  });

  it("retries after a finished GIS script failed without the client", async () => {
    delete window.google;
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.dataset.gis = "loaded";
    document.head.appendChild(script);

    await expect(requestGoogleAuthorizationCode()).rejects.toThrow(
      "Google sign-in failed."
    );

    const retry = requestGoogleAuthorizationCode();
    const injected = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`
    );
    expect(injected).not.toBeNull();
    expect(injected).not.toBe(script);

    installGoogle();
    injected?.dispatchEvent(new Event("load"));

    await vi.waitFor(() => {
      expect(initCodeClient).toHaveBeenCalledTimes(1);
    });
    const config = initCodeClient.mock.calls[0][0];
    config.callback({ code: "auth-code" });
    await expect(retry).resolves.toBe("auth-code");
  });

  it("uses an existing GIS script that loads after the click", async () => {
    delete window.google;
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    document.head.appendChild(script);

    const pending = requestGoogleAuthorizationCode();
    installGoogle();
    script.dispatchEvent(new Event("load"));

    await vi.waitFor(() => {
      expect(initCodeClient).toHaveBeenCalledTimes(1);
    });
    const config = initCodeClient.mock.calls[0][0];
    config.callback({ code: "auth-code" });
    await expect(pending).resolves.toBe("auth-code");
  });

  it("does not hang when an existing GIS script never fires load", async () => {
    vi.useFakeTimers();
    delete window.google;
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    document.head.appendChild(script);

    const pending = requestGoogleAuthorizationCode();
    const assertion = expect(pending).rejects.toThrow("Google sign-in failed.");
    await vi.advanceTimersByTimeAsync(8_000);
    await assertion;
    expect(initCodeClient).not.toHaveBeenCalled();
  });
});

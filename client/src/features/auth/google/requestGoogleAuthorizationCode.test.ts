import { requestGoogleAuthorizationCode } from "./requestGoogleAuthorizationCode";

describe("requestGoogleAuthorizationCode", () => {
  const requestCode = vi.fn();
  const initCodeClient = vi.fn();

  beforeEach(() => {
    requestCode.mockReset();
    initCodeClient.mockReset();
    initCodeClient.mockImplementation(() => ({ requestCode }));
    window.google = {
      accounts: {
        oauth2: {
          initCodeClient,
        },
      },
    };
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "client-id.apps.googleusercontent.com");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.google;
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
});

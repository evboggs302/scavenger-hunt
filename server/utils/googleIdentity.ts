import { OAuth2Client } from "google-auth-library";

export type VerifiedGoogleProfile = {
  sub: string;
  email: string;
  givenName: string;
  familyName: string;
};

export class GoogleCredentialError extends Error {
  constructor() {
    super("Google sign-in failed.");
    this.name = "GoogleCredentialError";
  }
}

const present = (value: unknown) => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

/**
 * Exchanges a Google authorization code and returns the verified profile.
 * Provider errors are discarded so codes and tokens are neither logged nor returned.
 */
export const verifyGoogleAuthorizationCode = async (
  code: string
): Promise<VerifiedGoogleProfile> => {
  const clientId = present(process.env.GOOGLE_CLIENT_ID);
  const clientSecret = present(process.env.GOOGLE_CLIENT_SECRET);
  const authorizationCode = present(code);
  if (!clientId || !clientSecret || !authorizationCode) {
    throw new GoogleCredentialError();
  }

  try {
    const client = new OAuth2Client({
      clientId,
      clientSecret,
      redirectUri: "postmessage",
    });
    const { tokens } = await client.getToken({
      code: authorizationCode,
      redirect_uri: "postmessage",
    });
    const idToken = present(tokens.id_token);
    if (!idToken) {
      throw new GoogleCredentialError();
    }

    const ticket = await client.verifyIdToken({
      idToken,
      audience: clientId,
    });
    const payload = ticket.getPayload();
    const audiences = Array.isArray(payload?.aud)
      ? payload.aud
      : [payload?.aud];
    const sub = present(payload?.sub);
    const email = present(payload?.email);
    if (
      !payload ||
      !audiences.includes(clientId) ||
      payload.email_verified !== true ||
      !sub ||
      !email
    ) {
      throw new GoogleCredentialError();
    }

    return {
      sub,
      email,
      givenName: present(payload.given_name) ?? "",
      familyName: present(payload.family_name) ?? "",
    };
  } catch (err) {
    if (err instanceof GoogleCredentialError) {
      throw err;
    }
    throw new GoogleCredentialError();
  }
};

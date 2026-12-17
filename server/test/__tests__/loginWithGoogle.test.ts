import { createHash } from "crypto";
import { hashSync } from "bcryptjs";
import { Types } from "mongoose";
import { GraphQLError } from "graphql";
import { loginWithGoogle } from "@resolvers/auth/loginWithGoogle";
import { loginUser } from "@resolvers/auth/loginUser";
import { createCustomerVendorAccounts } from "@resolvers/auth/createCustomerVendorAccounts";
import { apolloServerMiddlewareOptions } from "@utils/serverSetup/apolloServerMiddlewareOptions";
import { createAndSaveToken, setSessionCookie } from "@utils/session";
import {
  clearLoginAttempts,
  isLoginBlocked,
  recordLoginFailure,
} from "@utils/loginRateLimit";

const googleMock = vi.hoisted(() => ({
  constructed: [] as Array<{
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
  }>,
  getToken: vi.fn(),
  verifyIdToken: vi.fn(),
}));

vi.mock("google-auth-library", () => ({
  OAuth2Client: class OAuth2Client {
    getToken: typeof googleMock.getToken;
    verifyIdToken: typeof googleMock.verifyIdToken;
    constructor(options?: {
      clientId?: string;
      clientSecret?: string;
      redirectUri?: string;
    }) {
      googleMock.constructed.push(options ?? {});
      this.getToken = googleMock.getToken;
      this.verifyIdToken = googleMock.verifyIdToken;
    }
  },
}));

const store = vi.hoisted(() => {
  type StoredUser = {
    _id: { toString(): string };
    email: string;
    user_name: string;
    first_name: string;
    last_name: string;
    hash: string;
    account?: unknown;
    google_sub?: string;
  };
  const users: StoredUser[] = [];
  const find = vi.fn(() => ({
    exec: async () => users.slice(),
  }));
  const create = vi.fn(async (doc: StoredUser) => {
    users.push(doc);
    return doc;
  });
  const updateOne = vi.fn(
    (
      filter: { _id: { toString(): string } },
      update: { $set?: Partial<StoredUser> }
    ) => ({
      exec: async () => {
        const user = users.find(
          (candidate) => candidate._id.toString() === filter._id.toString()
        );
        if (user && update.$set) {
          Object.assign(user, update.$set);
        }
        return { acknowledged: true };
      },
    })
  );
  return { users, find, create, updateOne };
});

vi.mock("@models/users", () => ({
  UserModel: {
    findOne: (query: { google_sub?: string; user_name?: string }) => ({
      exec: async () => {
        if (query.google_sub) {
          return (
            store.users.find((user) => user.google_sub === query.google_sub) ??
            null
          );
        }
        if (query.user_name) {
          return (
            store.users.find((user) => user.user_name === query.user_name) ??
            null
          );
        }
        return null;
      },
    }),
    find: store.find,
    exists: async (query: { user_name: string }) => {
      const match = store.users.find(
        (user) => user.user_name === query.user_name
      );
      return match ? { _id: match._id } : null;
    },
    create: store.create,
    updateOne: store.updateOne,
    getUserForLogin: async (user_name: string) =>
      store.users.find((user) => user.user_name === user_name) ?? null,
  },
}));

vi.mock("@models/accounts", () => ({
  AccountModel: {
    findById: () => ({
      exec: async () => ({ _id: "acct" }),
    }),
  },
}));

const logCreate = vi.hoisted(() => vi.fn(async () => ({})));

vi.mock("@models/event_logs", () => ({
  LogModel: {
    create: logCreate,
  },
}));

vi.mock("@resolvers/auth/createCustomerVendorAccounts", () => ({
  createCustomerVendorAccounts: vi.fn(async () => ({
    account_id: "acct",
    customerId: "cus",
  })),
}));

vi.mock("@utils/session", () => ({
  createAndSaveToken: vi.fn(async () => ({
    sessionId: "session-id",
    maxAgeMs: 86_400_000,
  })),
  setSessionCookie: vi.fn(),
  readSessionId: vi.fn(),
  loadSessionById: vi.fn(),
  SESSION_COOKIE_NAME: "session",
}));

vi.mock("@utils/loginRateLimit", () => ({
  isLoginBlocked: vi.fn(() => false),
  recordLoginFailure: vi.fn(),
  clearLoginAttempts: vi.fn(),
  resetLoginRateLimit: vi.fn(),
}));

const res = { cookie: vi.fn() };

const runGoogle = (code = "auth-code") => {
  if (typeof loginWithGoogle !== "function") {
    throw new Error("loginWithGoogle is not a function");
  }
  return loginWithGoogle(
    {},
    { input: { code } },
    { req: { ip: "127.0.0.1", headers: {} }, res } as never,
    { operation: { name: { value: "LoginWithGoogle" } } } as never
  );
};

const mockProfile = (
  overrides: Record<string, unknown> = {},
  idToken = "id-token"
) => {
  googleMock.getToken.mockResolvedValue({ tokens: { id_token: idToken } });
  googleMock.verifyIdToken.mockResolvedValue({
    getPayload: () => ({
      sub: "google-sub-1",
      email: "ada@gmail.com",
      email_verified: true,
      aud: "google-client-id",
      given_name: "Ada",
      family_name: "Lovelace",
      ...overrides,
    }),
  });
};

const userNameForSub = (sub: string) =>
  `g${createHash("sha256").update(sub).digest("hex").slice(0, 16)}`;

describe("loginWithGoogle", { timeout: 20_000 }, () => {
  beforeEach(() => {
    store.users.length = 0;
    googleMock.constructed.length = 0;
    vi.clearAllMocks();
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";
    mockProfile();
    vi.mocked(createCustomerVendorAccounts).mockResolvedValue({
      account_id: new Types.ObjectId(),
      customerId: "cus",
    });
    vi.mocked(createAndSaveToken).mockResolvedValue({
      sessionId: "session-id",
      maxAgeMs: 86_400_000,
    });
  });

  it("allows LoginWithGoogle without a session", async () => {
    const context = apolloServerMiddlewareOptions.context;
    expect(typeof context).toBe("function");
    if (typeof context !== "function") return;

    const result = await context({
      req: { body: { operationName: "LoginWithGoogle" }, headers: {} },
      res,
    } as never);

    expect(result).toMatchObject({ token: "" });
  });

  it.each(["ada@gmail.com", "Ada@Workspace.example"])(
    "accepts verified %s and stores the normalized email",
    async (email) => {
      mockProfile({ email, given_name: "Ada", family_name: "Lovelace" });

      const result = await runGoogle();

      expect(result.success).toBe(true);
      expect(store.users).toHaveLength(1);
      expect(store.users[0].email).toBe(email.trim().toLowerCase());
      expect(store.users[0].google_sub).toBe("google-sub-1");
      expect(store.users[0].user_name).toBe(userNameForSub("google-sub-1"));
      expect(store.users[0].user_name.length).toBeGreaterThanOrEqual(8);
      expect(store.users[0].hash).toMatch(/^\$2[aby]\$/);
      expect(store.users[0]).not.toHaveProperty("google_email");
      expect(result._id).toBe(store.users[0]._id.toString());
      expect(createCustomerVendorAccounts).toHaveBeenCalledWith({
        fullName: "Ada Lovelace",
        email: email.trim().toLowerCase(),
        userId: store.users[0]._id.toString(),
      });
      expect(setSessionCookie).toHaveBeenCalledWith(
        res,
        "session-id",
        86_400_000
      );
      expect(googleMock.getToken).toHaveBeenCalledWith({
        code: "auth-code",
        redirect_uri: "postmessage",
      });
      expect(googleMock.verifyIdToken).toHaveBeenCalledWith({
        idToken: "id-token",
        audience: "google-client-id",
      });
      expect(googleMock.constructed.at(-1)).toMatchObject({
        clientId: "google-client-id",
        redirectUri: "postmessage",
      });
      expect(isLoginBlocked).not.toHaveBeenCalled();
      expect(recordLoginFailure).not.toHaveBeenCalled();
      expect(clearLoginAttempts).not.toHaveBeenCalled();
    }
  );

  it("uses Google and User when the profile names are empty", async () => {
    mockProfile({ given_name: " ", family_name: "" });

    await runGoogle();

    expect(store.users[0].first_name).toBe("Google");
    expect(store.users[0].last_name).toBe("User");
    expect(createCustomerVendorAccounts).toHaveBeenCalledWith(
      expect.objectContaining({ fullName: "Google User" })
    );
  });

  it("escapes regex characters when looking up an email", async () => {
    mockProfile({ email: "ada+tag@gmail.com" });

    await runGoogle();

    expect(store.find).toHaveBeenCalledWith({
      email: { $regex: "^ada\\+tag@gmail\\.com$", $options: "i" },
    });
    expect(store.users[0].email).toBe("ada+tag@gmail.com");
  });

  it("signs into an existing email owner without a second user", async () => {
    const password = "validpassword1";
    const hash = hashSync(password, 4);
    const id = new Types.ObjectId();
    const account = new Types.ObjectId();
    store.users.push({
      _id: id,
      email: "Ada@Gmail.com",
      user_name: "existinguser",
      hash,
      first_name: "Ada",
      last_name: "Lovelace",
      account,
    });

    const result = await runGoogle();

    expect(result._id).toBe(id.toString());
    expect(store.users).toHaveLength(1);
    expect(store.users[0].google_sub).toBe("google-sub-1");
    expect(store.users[0].user_name).toBe("existinguser");
    expect(store.users[0].hash).toBe(hash);
    expect(store.users[0].email).toBe("Ada@Gmail.com");
    expect(store.users[0].account).toBe(account);
    expect(store.users[0].first_name).toBe("Ada");
    expect(store.users[0].last_name).toBe("Lovelace");
    expect(store.users[0]).not.toHaveProperty("google_email");
    expect(store.create).not.toHaveBeenCalled();
    expect(createCustomerVendorAccounts).not.toHaveBeenCalled();
    expect(store.updateOne).toHaveBeenCalledWith(
      { _id: id },
      { $set: { google_sub: "google-sub-1" } }
    );
    expect(isLoginBlocked).not.toHaveBeenCalled();
    expect(recordLoginFailure).not.toHaveBeenCalled();
    expect(clearLoginAttempts).not.toHaveBeenCalled();

    if (typeof loginUser !== "function") {
      throw new Error("loginUser is not a function");
    }
    const login = await loginUser(
      {},
      { input: { user_name: "existinguser", password } },
      { req: { ip: "127.0.0.1", headers: {} }, res } as never,
      { operation: { name: { value: "LoginUser" } } } as never
    );

    expect(login?._id).toBe(id.toString());
  });

  it("creates an account when the linked user does not have one", async () => {
    const id = new Types.ObjectId();
    store.users.push({
      _id: id,
      email: "ada@gmail.com",
      user_name: "existinguser",
      hash: "stored-hash",
      first_name: "Ada",
      last_name: "Lovelace",
    });

    const result = await runGoogle();

    expect(result._id).toBe(id.toString());
    expect(store.users).toHaveLength(1);
    expect(store.users[0].user_name).toBe("existinguser");
    expect(store.users[0].hash).toBe("stored-hash");
    expect(createCustomerVendorAccounts).toHaveBeenCalledWith({
      fullName: "Ada Lovelace",
      email: "ada@gmail.com",
      userId: id.toString(),
    });
    expect(setSessionCookie).toHaveBeenCalledTimes(1);
  });

  it("reuses the same sub and does not insert another user", async () => {
    const first = await runGoogle();
    const second = await runGoogle();

    expect(second._id).toBe(first._id);
    expect(store.users).toHaveLength(1);
    expect(store.create).toHaveBeenCalledTimes(1);
  });

  it("retries account creation for the same sub without a second user", async () => {
    vi.mocked(createCustomerVendorAccounts).mockRejectedValueOnce(
      new GraphQLError("Unable to create customer vendor accounts.")
    );

    await expect(runGoogle()).rejects.toThrow(
      "Unable to create customer vendor accounts."
    );
    expect(setSessionCookie).not.toHaveBeenCalled();
    expect(store.users).toHaveLength(1);
    const id = store.users[0]._id.toString();

    const second = await runGoogle();

    expect(second._id).toBe(id);
    expect(store.users).toHaveLength(1);
    expect(store.create).toHaveBeenCalledTimes(1);
    expect(setSessionCookie).toHaveBeenCalledTimes(1);
  });

  it("sessions an existing sub that still has no account", async () => {
    const id = new Types.ObjectId();
    store.users.push({
      _id: id,
      email: "ada@gmail.com",
      google_sub: "google-sub-1",
      user_name: "gexistingname",
      hash: "stored-hash",
      first_name: "Ada",
      last_name: "Lovelace",
    });

    const result = await runGoogle();

    expect(result._id).toBe(id.toString());
    expect(store.create).not.toHaveBeenCalled();
    expect(createCustomerVendorAccounts).toHaveBeenCalledTimes(1);
    expect(setSessionCookie).toHaveBeenCalledTimes(1);
  });

  it("does not overwrite a different google_sub or set a cookie", async () => {
    const id = new Types.ObjectId();
    store.users.push({
      _id: id,
      email: "ada@gmail.com",
      google_sub: "other-sub",
      user_name: "existinguser",
      hash: "stored-hash",
      first_name: "Ada",
      last_name: "Lovelace",
      account: new Types.ObjectId(),
    });

    await expect(runGoogle()).rejects.toThrow("Google sign-in failed.");

    expect(store.users).toHaveLength(1);
    expect(store.users[0].google_sub).toBe("other-sub");
    expect(store.create).not.toHaveBeenCalled();
    expect(store.updateOne).not.toHaveBeenCalled();
    expect(setSessionCookie).not.toHaveBeenCalled();
    expect(createCustomerVendorAccounts).not.toHaveBeenCalled();
  });

  it("uses the -5 suffix when earlier generated names are taken", async () => {
    const base = userNameForSub("google-sub-1");
    for (const user_name of [base, `${base}-2`, `${base}-3`, `${base}-4`]) {
      store.users.push({
        _id: new Types.ObjectId(),
        email: `${user_name}@example.com`,
        user_name,
        hash: "stored-hash",
        first_name: "Other",
        last_name: "User",
        account: new Types.ObjectId(),
        google_sub: `sub-${user_name}`,
      });
    }

    const result = await runGoogle();

    expect(store.users.at(-1)?.user_name).toBe(`${base}-5`);
    expect(result._id).toBe(store.users.at(-1)?._id.toString());
  });

  it("does not create a session when every generated username is taken", async () => {
    const base = userNameForSub("google-sub-1");
    for (const user_name of [
      base,
      `${base}-2`,
      `${base}-3`,
      `${base}-4`,
      `${base}-5`,
    ]) {
      store.users.push({
        _id: new Types.ObjectId(),
        email: `${user_name}@example.com`,
        user_name,
        hash: "stored-hash",
        first_name: "Other",
        last_name: "User",
        account: new Types.ObjectId(),
        google_sub: `sub-${user_name}`,
      });
    }

    await expect(runGoogle()).rejects.toThrow("Google sign-in failed.");

    expect(store.create).not.toHaveBeenCalled();
    expect(setSessionCookie).not.toHaveBeenCalled();
    expect(store.users).toHaveLength(5);
  });

  it.each([
    ["unverified email", { email_verified: false }],
    ["string email_verified", { email_verified: "true" }],
    ["wrong audience", { aud: "someone-else" }],
    ["missing sub", { sub: "  " }],
    ["missing email", { email: "" }],
  ])("creates no user and no session for %s", async (_label, overrides) => {
    mockProfile(overrides);

    await expect(runGoogle()).rejects.toThrow("Google sign-in failed.");

    expect(store.create).not.toHaveBeenCalled();
    expect(store.updateOne).not.toHaveBeenCalled();
    expect(setSessionCookie).not.toHaveBeenCalled();
  });

  it("does not set a cookie when the token exchange fails", async () => {
    googleMock.getToken.mockRejectedValue(
      new Error("invalid_grant raw-auth-code")
    );

    await expect(runGoogle("raw-auth-code")).rejects.toThrow(
      "Google sign-in failed."
    );

    expect(store.create).not.toHaveBeenCalled();
    expect(setSessionCookie).not.toHaveBeenCalled();
    expect(JSON.stringify(logCreate.mock.calls)).not.toContain("raw-auth-code");
    expect(JSON.stringify(logCreate.mock.calls)).not.toContain("id-token");
  });

  it("does not set a cookie when server Google config is missing", async () => {
    delete process.env.GOOGLE_CLIENT_ID;

    await expect(runGoogle()).rejects.toThrow("Google sign-in failed.");

    expect(googleMock.getToken).not.toHaveBeenCalled();
    expect(store.create).not.toHaveBeenCalled();
    expect(setSessionCookie).not.toHaveBeenCalled();
  });

  it("does not set a cookie when session creation fails", async () => {
    vi.mocked(createAndSaveToken).mockRejectedValueOnce(
      new GraphQLError("Unable to create session.")
    );

    await expect(runGoogle()).rejects.toThrow("Unable to create session.");

    expect(setSessionCookie).not.toHaveBeenCalled();
    expect(JSON.stringify(logCreate.mock.calls)).not.toContain(
      "google-client-secret"
    );
  });
});

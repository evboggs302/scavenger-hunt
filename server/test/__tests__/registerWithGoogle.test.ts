import { createHash } from "crypto";
import { hashSync } from "bcryptjs";
import { Types } from "mongoose";
import { GraphQLError } from "graphql";
import { loginUser } from "@resolvers/auth/loginUser";
import { registerWithGoogle } from "@resolvers/auth/registerWithGoogle";
import { createCustomerVendorAccounts } from "@resolvers/auth/createCustomerVendorAccounts";
import { apolloServerMiddlewareOptions } from "@utils/serverSetup/apolloServerMiddlewareOptions";
import { createAndSaveToken, setSessionCookie } from "@utils/session";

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

const res = { cookie: vi.fn() };

const runGoogle = (code = "auth-code") => {
  if (typeof registerWithGoogle !== "function") {
    throw new Error("registerWithGoogle is not a function");
  }
  return registerWithGoogle(
    {},
    { input: { code } },
    { req: { ip: "127.0.0.1", headers: {} }, res } as never,
    { operation: { name: { value: "RegisterWithGoogle" } } } as never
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

const expectNoSession = () => {
  expect(setSessionCookie).not.toHaveBeenCalled();
  expect(store.updateOne).not.toHaveBeenCalled();
};

describe("registerWithGoogle", { timeout: 60_000 }, () => {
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

  it("allows RegisterWithGoogle without a session", async () => {
    const context = apolloServerMiddlewareOptions.context;
    expect(typeof context).toBe("function");
    if (typeof context !== "function") return;

    const result = await context({
      req: { body: { operationName: "RegisterWithGoogle" }, headers: {} },
      res,
    } as never);

    expect(result).toMatchObject({ token: "" });
  });

  it.each(["ada@gmail.com", "  Ada@Workspace.example  "])(
    "accepts verified %s and stores the normalized email",
    async (email) => {
      mockProfile({ email, given_name: "Ada", family_name: "Lovelace" });

      const result = await runGoogle();

      expect(result.success).toBe(true);
      expect(store.users).toHaveLength(1);
      expect(store.users[0].email).toBe(email.trim().toLowerCase());
      expect(store.users[0].google_sub).toBe("google-sub-1");
      expect(store.users[0].user_name).toBe(userNameForSub("google-sub-1"));
      expect(store.users[0].hash).toMatch(/^\$2[aby]\$/);
      expect(store.users[0]).not.toHaveProperty("google_email");
      expect(result._id).toBe(store.users[0]._id.toString());
      expect(createCustomerVendorAccounts).toHaveBeenCalledTimes(1);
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

  it("does not duplicate or session a stored google_sub", async () => {
    const id = new Types.ObjectId();
    const account = new Types.ObjectId();
    store.users.push({
      _id: id,
      email: "ada@gmail.com",
      google_sub: "google-sub-1",
      user_name: "gexistingname",
      hash: "stored-hash",
      first_name: "Ada",
      last_name: "Lovelace",
      account,
    });

    await expect(runGoogle()).rejects.toMatchObject({
      message: "Google sign-up failed.",
      extensions: { code: "GOOGLE_ORGANIZER_EXISTS" },
    });

    expect(store.users).toHaveLength(1);
    expect(store.users[0].email).toBe("ada@gmail.com");
    expect(store.users[0].hash).toBe("stored-hash");
    expect(store.users[0].account).toBe(account);
    expect(store.create).not.toHaveBeenCalled();
    expect(createCustomerVendorAccounts).not.toHaveBeenCalled();
    expectNoSession();
  });

  it("does not create an account for a stored google_sub that has none", async () => {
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

    await expect(runGoogle()).rejects.toMatchObject({
      extensions: { code: "GOOGLE_ORGANIZER_EXISTS" },
    });

    expect(store.users).toHaveLength(1);
    expect(store.users[0].account).toBeUndefined();
    expect(store.create).not.toHaveBeenCalled();
    expect(createCustomerVendorAccounts).not.toHaveBeenCalled();
    expectNoSession();
  });

  it("does not link or session an existing email owner", async () => {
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

    await expect(runGoogle()).rejects.toThrow("Google sign-up failed.");

    expect(store.users).toHaveLength(1);
    expect(store.users[0].google_sub).toBeUndefined();
    expect(store.users[0].user_name).toBe("existinguser");
    expect(store.users[0].hash).toBe(hash);
    expect(store.users[0].email).toBe("Ada@Gmail.com");
    expect(store.create).not.toHaveBeenCalled();
    expect(createCustomerVendorAccounts).not.toHaveBeenCalled();
    expectNoSession();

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

    await expect(runGoogle()).rejects.toThrow("Google sign-up failed.");

    expect(store.users).toHaveLength(1);
    expect(store.users[0].google_sub).toBe("other-sub");
    expect(store.create).not.toHaveBeenCalled();
    expect(createCustomerVendorAccounts).not.toHaveBeenCalled();
    expectNoSession();
  });

  it("leaves the new user without a cookie when account creation fails", async () => {
    vi.mocked(createCustomerVendorAccounts).mockRejectedValueOnce(
      new GraphQLError("Unable to create customer vendor accounts.")
    );

    await expect(runGoogle()).rejects.toThrow("Google sign-up failed.");
    expect(setSessionCookie).not.toHaveBeenCalled();
    expect(store.users).toHaveLength(1);
    expect(store.create).toHaveBeenCalledTimes(1);

    await expect(runGoogle()).rejects.toMatchObject({
      extensions: { code: "GOOGLE_ORGANIZER_EXISTS" },
    });

    expect(store.users).toHaveLength(1);
    expect(store.create).toHaveBeenCalledTimes(1);
    expect(createCustomerVendorAccounts).toHaveBeenCalledTimes(1);
    expectNoSession();
  });

  it("leaves the new user without a cookie when session creation fails", async () => {
    vi.mocked(createAndSaveToken).mockRejectedValueOnce(
      new GraphQLError("Unable to create session.")
    );

    await expect(runGoogle()).rejects.toThrow("Google sign-up failed.");

    expect(store.users).toHaveLength(1);
    expect(setSessionCookie).not.toHaveBeenCalled();
    expect(JSON.stringify(logCreate.mock.calls)).not.toContain(
      "google-client-secret"
    );
  });

  it("creates no user and no session for an unverified email", async () => {
    mockProfile({ email_verified: false });

    await expect(runGoogle()).rejects.toThrow("Google sign-up failed.");

    expect(store.create).not.toHaveBeenCalled();
    expectNoSession();
    expect(JSON.stringify(logCreate.mock.calls)).not.toContain("id-token");
    expect(JSON.stringify(logCreate.mock.calls)).not.toContain(
      "google-client-secret"
    );
    expect(JSON.stringify(logCreate.mock.calls)).not.toContain("auth-code");
  });

  it("does not set a cookie when the token exchange fails", async () => {
    googleMock.getToken.mockRejectedValue(
      new Error("invalid_grant raw-auth-code")
    );

    await expect(runGoogle("raw-auth-code")).rejects.toThrow(
      "Google sign-up failed."
    );

    expect(store.create).not.toHaveBeenCalled();
    expectNoSession();
    const logged = JSON.stringify(logCreate.mock.calls);
    expect(logged).not.toContain("raw-auth-code");
    expect(logged).not.toContain("id-token");
    expect(logged).not.toContain("google-client-secret");
  });

  it("does not set a cookie when server Google config is missing", async () => {
    delete process.env.GOOGLE_CLIENT_ID;

    await expect(runGoogle()).rejects.toThrow("Google sign-up failed.");

    expect(googleMock.getToken).not.toHaveBeenCalled();
    expect(store.create).not.toHaveBeenCalled();
    expectNoSession();
    expect(JSON.stringify(logCreate.mock.calls)).not.toContain(
      "google-client-secret"
    );
  });
});

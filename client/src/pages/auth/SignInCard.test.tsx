import { HttpResponse, graphql } from "msw";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginUserDocument, LoginWithGoogleDocument } from "@generated/graphql";
import { requestGoogleAuthorizationCode } from "@features/auth/google/requestGoogleAuthorizationCode";
import { renderWrapper } from "@test/renderWrapper";
import { testServer } from "@test/testServer";
import { SignInCard } from "./SignInCard";

vi.mock("@features/auth/google/requestGoogleAuthorizationCode", () => ({
  requestGoogleAuthorizationCode: vi.fn(),
}));

vi.mock("@apolloClient/webSocketLink", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@apolloClient/webSocketLink")>();
  return {
    ...actual,
    restartWebSocket: vi.fn(),
  };
});

const fillValidLogin = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByTestId("login-username"), "validuser");
  await user.type(screen.getByTestId("login-password"), "validpassword1");
  await user.tab();
};

describe("SignInCard", () => {
  beforeEach(() => {
    vi.mocked(requestGoogleAuthorizationCode).mockReset();
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "client-id.apps.googleusercontent.com");
    vi.spyOn(window, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("shows a validation error and keeps submit disabled", async () => {
    const user = userEvent.setup();
    await renderWrapper(<SignInCard />);

    await user.type(screen.getByTestId("login-username"), "short");
    await user.tab();

    expect(
      await screen.findByText("A valid username is required.")
    ).toBeInTheDocument();
    expect(screen.getByTestId("login-submit")).toBeDisabled();
  });

  it("submits valid credentials", async () => {
    const user = userEvent.setup();
    let signedIn = false;
    testServer.use(
      graphql.mutation(LoginUserDocument, () => {
        signedIn = true;
        return HttpResponse.json({
          data: {
            login: {
              __typename: "AuthPayload" as const,
              _id: "abc123def456",
              success: true,
            },
          },
        });
      })
    );
    await renderWrapper(<SignInCard />);

    await fillValidLogin(user);

    const submit = screen.getByTestId("login-submit");
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    await waitFor(() => {
      expect(signedIn).toBe(true);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByTestId("login-title")).toBeInTheDocument();
  });

  it("shows an alert when sign in fails", async () => {
    testServer.use(
      graphql.mutation(LoginUserDocument, () => {
        return HttpResponse.json({
          errors: [{ message: "Invalid credentials" }],
        });
      })
    );

    const user = userEvent.setup();
    await renderWrapper(<SignInCard />);
    await fillValidLogin(user);

    const submit = screen.getByTestId("login-submit");
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    expect(await screen.findByText(/Invalid credentials/)).toBeInTheDocument();
    expect(screen.getByTestId("login-title")).toBeInTheDocument();
  });

  it("requests a Google authorization code without calling alert", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue(null);
    const user = userEvent.setup();
    await renderWrapper(<SignInCard />);

    await user.click(screen.getByTestId("login-google"));

    await waitFor(() => {
      expect(requestGoogleAuthorizationCode).toHaveBeenCalledTimes(1);
    });
    expect(window.alert).not.toHaveBeenCalled();
    expect(screen.getByTestId("login-title")).toBeInTheDocument();
  });

  it("navigates to /app after a successful Google sign-in", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue("auth-code");
    let seenCode = "";
    testServer.use(
      graphql.mutation(LoginWithGoogleDocument, ({ variables }) => {
        seenCode = variables.code;
        return HttpResponse.json({
          data: {
            loginWithGoogle: {
              __typename: "AuthPayload" as const,
              _id: "abc123def456",
              success: true,
            },
          },
        });
      })
    );
    const user = userEvent.setup();
    await renderWrapper(<SignInCard />, {
      extraRoutes: [{ path: "/app", element: <h1>App home</h1> }],
    });

    await user.click(screen.getByTestId("login-google"));

    expect(
      await screen.findByRole("heading", { name: "App home" })
    ).toBeInTheDocument();
    expect(seenCode).toBe("auth-code");
    expect(window.alert).not.toHaveBeenCalled();
  });

  it("shows a fixed alert when Google sign-in fails", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue("auth-code");
    testServer.use(
      graphql.mutation(LoginWithGoogleDocument, () => {
        return HttpResponse.json({
          errors: [{ message: "raw token ya29.secret" }],
        });
      })
    );
    const user = userEvent.setup();
    await renderWrapper(<SignInCard />);

    await user.click(screen.getByTestId("login-google"));

    expect(
      await screen.findByText("Google sign-in failed. Please try again later.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/ya29\.secret/)).not.toBeInTheDocument();
    expect(screen.getByTestId("login-title")).toBeInTheDocument();
    expect(screen.getByTestId("login-google")).toBeEnabled();
  });

  it("stays on the login page when the popup closes with no code", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue(null);
    let called = false;
    testServer.use(
      graphql.mutation(LoginWithGoogleDocument, () => {
        called = true;
        return HttpResponse.json({
          data: {
            loginWithGoogle: {
              __typename: "AuthPayload" as const,
              _id: "abc123def456",
              success: true,
            },
          },
        });
      })
    );
    const user = userEvent.setup();
    await renderWrapper(<SignInCard />);

    await user.click(screen.getByTestId("login-google"));

    await waitFor(() => {
      expect(requestGoogleAuthorizationCode).toHaveBeenCalled();
    });
    expect(called).toBe(false);
    expect(
      screen.queryByText("Google sign-in failed. Please try again later.")
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("login-title")).toBeInTheDocument();
  });

  it("shows the Google alert and does not request a code when the client id is missing", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    const user = userEvent.setup();
    await renderWrapper(<SignInCard />);

    await user.click(screen.getByTestId("login-google"));

    expect(
      await screen.findByText("Google sign-in failed. Please try again later.")
    ).toBeInTheDocument();
    expect(requestGoogleAuthorizationCode).not.toHaveBeenCalled();
    expect(screen.getByTestId("login-title")).toBeInTheDocument();
  });

  it("links to the register page", async () => {
    await renderWrapper(<SignInCard />);

    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute(
      "href",
      "/register"
    );
  });

  it("still alerts for Facebook sign-in", async () => {
    const user = userEvent.setup();
    await renderWrapper(<SignInCard />);

    await user.click(
      screen.getByRole("button", { name: "Sign in with Facebook" })
    );

    expect(window.alert).toHaveBeenCalledWith("Sign in with Facebook");
  });
});

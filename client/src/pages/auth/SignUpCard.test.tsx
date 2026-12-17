import { HttpResponse, graphql } from "msw";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  EmailExistsDocument,
  RegisterWithGoogleDocument,
} from "@generated/graphql";
import { requestGoogleAuthorizationCode } from "@features/auth/google/requestGoogleAuthorizationCode";
import { renderWrapper } from "@test/renderWrapper";
import { testServer } from "@test/testServer";
import { SignUpCard } from "./SignUpCard";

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

const appRoutes = [
  { path: "/app", element: <h1>App home</h1> },
  { path: "/app/account", element: <h1>Account</h1> },
];

const emailAvailable = graphql.query(EmailExistsDocument, () => {
  return HttpResponse.json({
    data: { emailExists: false },
  });
});

const fillValidRegistration = async (
  user: ReturnType<typeof userEvent.setup>
) => {
  await user.type(screen.getByTestId("register-firstname"), "Ada");
  await user.type(screen.getByTestId("register-lastname"), "Lovelace");
  await user.type(screen.getByTestId("register-email"), "ada@example.com");
  await user.type(screen.getByTestId("register-username"), "organizer");
  await user.type(screen.getByTestId("register-password"), "supersecret12");
  await user.tab();
};

describe("SignUpCard", () => {
  beforeEach(() => {
    testServer.use(emailAvailable);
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
    await renderWrapper(<SignUpCard />);

    await user.type(screen.getByTestId("register-firstname"), "Al");
    await user.tab();

    expect(
      await screen.findByText("This field requires at least 3 characters.")
    ).toBeInTheDocument();
    expect(screen.getByTestId("register-submit")).toBeDisabled();
  });

  it("submits a valid registration", async () => {
    const user = userEvent.setup();
    await renderWrapper(<SignUpCard />, { extraRoutes: appRoutes });

    await fillValidRegistration(user);

    const submit = screen.getByTestId("register-submit");
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    expect(
      await screen.findByRole("heading", { name: "Account" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "App home" })
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("register-title")).not.toBeInTheDocument();
  });

  it("requests a Google authorization code without calling alert", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue("auth-code");
    const user = userEvent.setup();
    await renderWrapper(<SignUpCard />);

    expect(screen.getByTestId("register-google")).toBeEnabled();
    await user.click(screen.getByTestId("register-google"));

    await waitFor(() => {
      expect(requestGoogleAuthorizationCode).toHaveBeenCalledTimes(1);
    });
    expect(window.alert).not.toHaveBeenCalled();
  });

  it("navigates to /app after a successful Google sign-up", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue("auth-code");
    let seenCode = "";
    testServer.use(
      graphql.mutation(RegisterWithGoogleDocument, ({ variables }) => {
        seenCode = variables.code;
        return HttpResponse.json({
          data: {
            registerWithGoogle: {
              __typename: "AuthPayload" as const,
              _id: "abc123def456",
              success: true,
            },
          },
        });
      })
    );
    const user = userEvent.setup();
    await renderWrapper(<SignUpCard />, { extraRoutes: appRoutes });

    await user.click(screen.getByTestId("register-google"));

    expect(
      await screen.findByRole("heading", { name: "App home" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Account" })
    ).not.toBeInTheDocument();
    expect(seenCode).toBe("auth-code");
    expect(screen.queryByTestId("register-title")).not.toBeInTheDocument();
  });

  it("tells an existing Google organizer to sign in", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue("auth-code");
    testServer.use(
      graphql.mutation(RegisterWithGoogleDocument, () => {
        return HttpResponse.json({
          errors: [
            {
              message: "raw token ya29.secret",
              extensions: { code: "GOOGLE_ORGANIZER_EXISTS" },
            },
          ],
        });
      })
    );
    const user = userEvent.setup();
    await renderWrapper(<SignUpCard />);

    await user.click(screen.getByTestId("register-google"));

    expect(
      await screen.findByText(
        "This Google account already has an organizer. Sign in. Please try again later."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/ya29\.secret/)).not.toBeInTheDocument();
    expect(screen.getByTestId("register-title")).toBeInTheDocument();
    expect(screen.getByTestId("register-google")).toBeEnabled();
  });

  it("shows a fixed alert when Google sign-up fails", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue("auth-code");
    testServer.use(
      graphql.mutation(RegisterWithGoogleDocument, () => {
        return HttpResponse.json({
          errors: [{ message: "raw token ya29.secret" }],
        });
      })
    );
    const user = userEvent.setup();
    await renderWrapper(<SignUpCard />);

    await user.click(screen.getByTestId("register-google"));

    expect(
      await screen.findByText("Google sign-up failed. Please try again later.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/ya29\.secret/)).not.toBeInTheDocument();
    expect(screen.getByTestId("register-title")).toBeInTheDocument();
    expect(screen.getByTestId("register-google")).toBeEnabled();
  });

  it("stays on the register page when the popup closes with no code", async () => {
    vi.mocked(requestGoogleAuthorizationCode).mockResolvedValue(null);
    let called = false;
    testServer.use(
      graphql.mutation(RegisterWithGoogleDocument, () => {
        called = true;
        return HttpResponse.json({
          data: {
            registerWithGoogle: {
              __typename: "AuthPayload" as const,
              _id: "abc123def456",
              success: true,
            },
          },
        });
      })
    );
    const user = userEvent.setup();
    await renderWrapper(<SignUpCard />);

    await user.click(screen.getByTestId("register-google"));

    await waitFor(() => {
      expect(requestGoogleAuthorizationCode).toHaveBeenCalled();
    });
    expect(called).toBe(false);
    expect(
      screen.queryByText("Google sign-up failed. Please try again later.")
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("register-title")).toBeInTheDocument();
  });

  it("shows the Google alert and does not request a code when the client id is missing", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    const user = userEvent.setup();
    await renderWrapper(<SignUpCard />);

    await user.click(screen.getByTestId("register-google"));

    expect(
      await screen.findByText("Google sign-up failed. Please try again later.")
    ).toBeInTheDocument();
    expect(requestGoogleAuthorizationCode).not.toHaveBeenCalled();
    expect(screen.getByTestId("register-title")).toBeInTheDocument();
  });

  it("still alerts for Facebook sign-up", async () => {
    const user = userEvent.setup();
    await renderWrapper(<SignUpCard />);

    await user.click(
      screen.getByRole("button", { name: "Sign up with Facebook" })
    );

    expect(window.alert).toHaveBeenCalledWith("Sign up with Facebook");
  });
});

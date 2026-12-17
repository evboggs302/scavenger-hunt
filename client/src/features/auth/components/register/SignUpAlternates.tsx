import { useState } from "react";
import { Link } from "react-router";
import { CombinedGraphQLErrors } from "@apollo/client/errors";
import { Anchor, Button, Stack, Text } from "@mantine/core";
import { FacebookIcon, GoogleIcon } from "@lib/components/Icons/CustomIcons";
import { TryAgainAlert } from "@lib/components/Alerts/TryAgainAlert";
import { requestGoogleAuthorizationCode } from "@features/auth/google/requestGoogleAuthorizationCode";
import { useRegisterWithGoogleMutation } from "@features/auth/hooks/useRegisterWithGoogleMutation";

const GOOGLE_SIGN_UP_FAILED = "Google sign-up failed.";
const GOOGLE_ORGANIZER_EXISTS =
  "This Google account already has an organizer. Sign in.";

const googleSignUpMessage = (error: unknown) => {
  if (
    CombinedGraphQLErrors.is(error) &&
    error.errors.some(
      (graphQLError) =>
        graphQLError.extensions?.code === "GOOGLE_ORGANIZER_EXISTS"
    )
  ) {
    return GOOGLE_ORGANIZER_EXISTS;
  }
  return GOOGLE_SIGN_UP_FAILED;
};

export const SignUpAlternates = () => {
  const [registerWithGoogle] = useRegisterWithGoogleMutation();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string>();

  const onGoogleSignUp = async () => {
    setGoogleError(undefined);
    if (!import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()) {
      setGoogleError(GOOGLE_SIGN_UP_FAILED);
      return;
    }

    setGoogleLoading(true);
    try {
      const code = await requestGoogleAuthorizationCode();
      if (!code) return;
      await registerWithGoogle(code);
    } catch (error) {
      setGoogleError(googleSignUpMessage(error));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <Stack gap="sm">
      {googleError && <TryAgainAlert message={googleError} />}
      <Button
        data-testid="register-google"
        fullWidth
        variant="outline"
        loading={googleLoading}
        onClick={() => {
          void onGoogleSignUp();
        }}
        leftSection={<GoogleIcon />}
      >
        Sign up with Google
      </Button>
      <Button
        fullWidth
        variant="outline"
        onClick={() => alert("Sign up with Facebook")}
        leftSection={<FacebookIcon />}
      >
        Sign up with Facebook
      </Button>
      <Text ta="center">
        Already have an account?{" "}
        <Anchor component={Link} to="/login">
          Sign in
        </Anchor>
      </Text>
    </Stack>
  );
};

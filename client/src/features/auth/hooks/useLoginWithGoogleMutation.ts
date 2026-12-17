import { useCallback, useMemo } from "react";
import { useMutation } from "@apollo/client/react";
import { LoginWithGoogleDocument } from "@generated/graphql";
import { useNavigate } from "react-router";
import { restartWebSocket } from "@apolloClient/webSocketLink";

export const useLoginWithGoogleMutation = () => {
  const navigate = useNavigate();
  const [loginWithGoogle, result] = useMutation(LoginWithGoogleDocument, {
    onCompleted: (data) => {
      if (!data.loginWithGoogle.success) return;
      restartWebSocket();
      navigate("/app");
    },
  });

  const handleLoginWithGoogle = useCallback(
    async (code: string) => {
      await loginWithGoogle({
        variables: { code },
      });
    },
    [loginWithGoogle]
  );

  return useMemo(
    (): [typeof handleLoginWithGoogle, typeof result] => [
      handleLoginWithGoogle,
      result,
    ],
    [handleLoginWithGoogle, result]
  );
};

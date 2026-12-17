import { useCallback, useMemo } from "react";
import { useMutation } from "@apollo/client/react";
import { RegisterWithGoogleDocument } from "@generated/graphql";
import { useNavigate } from "react-router";
import { restartWebSocket } from "@apolloClient/webSocketLink";

export const useRegisterWithGoogleMutation = () => {
  const navigate = useNavigate();
  const [registerWithGoogle, result] = useMutation(RegisterWithGoogleDocument, {
    onCompleted: (data) => {
      if (!data.registerWithGoogle.success) return;
      restartWebSocket();
      navigate("/app");
    },
  });

  const handleRegisterWithGoogle = useCallback(
    async (code: string) => {
      await registerWithGoogle({
        variables: { code },
      });
    },
    [registerWithGoogle]
  );

  return useMemo(
    (): [typeof handleRegisterWithGoogle, typeof result] => [
      handleRegisterWithGoogle,
      result,
    ],
    [handleRegisterWithGoogle, result]
  );
};

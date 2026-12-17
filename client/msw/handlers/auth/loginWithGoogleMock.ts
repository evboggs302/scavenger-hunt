import { HttpResponse, graphql } from "msw";
import { LoginWithGoogleDocument } from "@generated/graphql";
import { hexadecimalStr } from "@msw/utils/createHexadecimal";

export const loginWithGoogleMock = graphql.mutation(
  LoginWithGoogleDocument,
  () => {
    const _id = hexadecimalStr();

    return HttpResponse.json({
      data: {
        loginWithGoogle: {
          __typename: "AuthPayload" as const,
          _id,
          success: true,
        },
      },
    });
  }
);

import { HttpResponse, graphql } from "msw";
import { RegisterWithGoogleDocument } from "@generated/graphql";
import { hexadecimalStr } from "@msw/utils/createHexadecimal";

export const registerWithGoogleMock = graphql.mutation(
  RegisterWithGoogleDocument,
  () => {
    const _id = hexadecimalStr();

    return HttpResponse.json({
      data: {
        registerWithGoogle: {
          __typename: "AuthPayload" as const,
          _id,
          success: true,
        },
      },
    });
  }
);

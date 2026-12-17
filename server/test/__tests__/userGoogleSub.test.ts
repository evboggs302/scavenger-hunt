import type { UserPayload } from "@generated/graphql";
import { userSchema } from "@models/users";

type PayloadKeepsStoredEmail = "google_sub" extends keyof UserPayload
  ? never
  : "google_email" extends keyof UserPayload
    ? never
    : "email" extends keyof UserPayload
      ? true
      : never;

const payloadKeepsStoredEmail: PayloadKeepsStoredEmail = true;

describe("user google_sub", () => {
  it("keeps a sparse unique google_sub off UserPayload and email", () => {
    expect(payloadKeepsStoredEmail).toBe(true);
    const googleSub = userSchema.path("google_sub");
    expect(googleSub).toBeDefined();
    expect(googleSub.options.unique).toBe(true);
    expect(googleSub.options.sparse).toBe(true);
    expect(googleSub.options.required).toBeUndefined();
    expect(userSchema.path("google_email")).toBeUndefined();

    const indexes = userSchema
      .indexes()
      .filter(([fields]) => "google_sub" in fields);
    expect(indexes).toEqual([
      [
        { google_sub: 1 },
        expect.objectContaining({ unique: true, sparse: true }),
      ],
    ]);
  });
});

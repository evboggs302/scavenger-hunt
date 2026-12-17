import { createHash, randomBytes } from "crypto";
import { hashSync } from "bcryptjs";
import { GraphQLError } from "graphql";
import { MutationResolvers } from "@generated/graphql";
import { UserModel } from "@models/users";
import { AuthenticationError } from "@utils/apolloErrorHandlers";
import { createErrLog } from "@utils/eventLogHelpers";
import { verifyGoogleAuthorizationCode } from "@utils/googleIdentity";
import { createAndSaveToken, setSessionCookie } from "@utils/session";
import { createBsonObjectId } from "@utils/transforms/createBsonObjectId";
import { createCustomerVendorAccounts } from "./createCustomerVendorAccounts";

const GOOGLE_SIGN_UP_FAILED = "Google sign-up failed.";
const GOOGLE_ORGANIZER_EXISTS = "GOOGLE_ORGANIZER_EXISTS";

const normalizeEmail = (email: string) => email.trim().toLowerCase();

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const googleUserNameBase = (sub: string) =>
  `g${createHash("sha256").update(sub).digest("hex").slice(0, 16)}`;

const chooseUserName = async (sub: string) => {
  const base = googleUserNameBase(sub);
  const candidates = [base, `${base}-2`, `${base}-3`, `${base}-4`, `${base}-5`];
  for (const candidate of candidates) {
    const taken = await UserModel.exists({ user_name: candidate });
    if (!taken) return candidate;
  }
  return null;
};

const failSignUp = (location?: string) =>
  AuthenticationError({
    message: GOOGLE_SIGN_UP_FAILED,
    location,
  });

const organizerAlreadyExists = async (location?: string) => {
  await createErrLog({
    err: null,
    location: location ?? "registerWithGoogle",
    message: GOOGLE_SIGN_UP_FAILED,
  });
  throw new GraphQLError(GOOGLE_SIGN_UP_FAILED, {
    extensions: {
      code: GOOGLE_ORGANIZER_EXISTS,
      location,
    },
  });
};

export const registerWithGoogle: MutationResolvers["registerWithGoogle"] =
  async (_parent, { input: { code } }, { res }, { operation: { name } }) => {
    const location = name?.value;

    let profile;
    try {
      profile = await verifyGoogleAuthorizationCode(code);
    } catch {
      return failSignUp(location);
    }

    const normalizedEmail = normalizeEmail(profile.email);

    const bySub = await UserModel.findOne({ google_sub: profile.sub }).exec();
    if (bySub) {
      return organizerAlreadyExists(location);
    }

    const emailCandidates = await UserModel.find({
      email: {
        $regex: `^${escapeRegex(normalizedEmail)}$`,
        $options: "i",
      },
    }).exec();
    const emailOwner = emailCandidates.find(
      (user) => normalizeEmail(user.email) === normalizedEmail
    );

    if (emailOwner) {
      return failSignUp(location);
    }

    const user_name = await chooseUserName(profile.sub);
    if (!user_name) {
      return failSignUp(location);
    }

    const first_name = profile.givenName.trim() || "Google";
    const last_name = profile.familyName.trim() || "User";

    let created;
    try {
      created = await UserModel.create({
        _id: createBsonObjectId(),
        email: normalizedEmail,
        google_sub: profile.sub,
        user_name,
        first_name,
        last_name,
        hash: hashSync(randomBytes(32).toString("hex"), 15),
      });
    } catch {
      return failSignUp(location);
    }

    if (!created) {
      return failSignUp(location);
    }

    try {
      await createCustomerVendorAccounts({
        fullName: `${first_name} ${last_name}`.trim(),
        email: normalizedEmail,
        userId: created._id.toString(),
      });
      const session = await createAndSaveToken(created._id);
      if (!session) {
        return failSignUp(location);
      }
      setSessionCookie(res, session.sessionId, session.maxAgeMs);
    } catch {
      return failSignUp(location);
    }

    return {
      __typename: "AuthPayload" as const,
      _id: created._id.toString(),
      success: true,
    };
  };

import { createHash, randomBytes } from "crypto";
import { hashSync } from "bcryptjs";
import { MutationResolvers } from "@generated/graphql";
import { UserModel } from "@models/users";
import {
  AuthenticationError,
  throwResolutionError,
} from "@utils/apolloErrorHandlers";
import { verifyGoogleAuthorizationCode } from "@utils/googleIdentity";
import { createAndSaveToken, setSessionCookie } from "@utils/session";
import { createBsonObjectId } from "@utils/transforms/createBsonObjectId";
import type { Types } from "mongoose";
import { createCustomerVendorAccounts } from "./createCustomerVendorAccounts";

const GOOGLE_SIGN_IN_FAILED = "Google sign-in failed.";

const normalizeEmail = (email: string) => email.trim().toLowerCase();

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const googleUserNameBase = (sub: string) =>
  `g${createHash("sha256").update(sub).digest("hex").slice(0, 16)}`;

type SessionUser = {
  _id: Types.ObjectId;
  account?: Types.ObjectId | null;
  first_name: string;
  last_name: string;
};

const chooseUserName = async (sub: string) => {
  const base = googleUserNameBase(sub);
  const candidates = [base, `${base}-2`, `${base}-3`, `${base}-4`, `${base}-5`];
  for (const candidate of candidates) {
    const taken = await UserModel.exists({ user_name: candidate });
    if (!taken) return candidate;
  }
  return null;
};

export const loginWithGoogle: MutationResolvers["loginWithGoogle"] = async (
  _parent,
  { input: { code } },
  { res },
  { operation: { name } }
) => {
  let profile;
  try {
    profile = await verifyGoogleAuthorizationCode(code);
  } catch {
    return AuthenticationError({
      message: GOOGLE_SIGN_IN_FAILED,
      location: name?.value,
    });
  }

  const normalizedEmail = normalizeEmail(profile.email);
  const location = name?.value;

  const openSession = async (user: SessionUser) => {
    if (!user.account) {
      await createCustomerVendorAccounts({
        fullName: `${user.first_name} ${user.last_name}`.trim(),
        email: normalizedEmail,
        userId: user._id.toString(),
      });
    }

    const session = await createAndSaveToken(user._id);
    if (!session) {
      return throwResolutionError({
        message: "Unable to create session.",
        location,
      });
    }

    setSessionCookie(res, session.sessionId, session.maxAgeMs);
    return {
      __typename: "AuthPayload" as const,
      _id: user._id.toString(),
      success: true,
    };
  };

  const bySub = await UserModel.findOne({ google_sub: profile.sub }).exec();
  if (bySub) {
    return openSession(bySub);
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
    if (emailOwner.google_sub && emailOwner.google_sub !== profile.sub) {
      return AuthenticationError({
        message: GOOGLE_SIGN_IN_FAILED,
        location,
      });
    }

    if (!emailOwner.google_sub) {
      await UserModel.updateOne(
        { _id: emailOwner._id },
        { $set: { google_sub: profile.sub } }
      ).exec();
    }

    return openSession(emailOwner);
  }

  const user_name = await chooseUserName(profile.sub);
  if (!user_name) {
    return AuthenticationError({
      message: GOOGLE_SIGN_IN_FAILED,
      location,
    });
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
    return throwResolutionError({
      message: "Unable to create organizer.",
      location,
    });
  }

  if (!created) {
    return throwResolutionError({
      message: "Unable to create organizer.",
      location,
    });
  }

  return openSession(created);
};

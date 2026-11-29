import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { User } from "../models/school.js";
import { AuthSession, PasswordReset } from "../models/security.js";
import {
  accountById,
  activeUser,
  credentialsByEmail,
  currentFamily,
  publicUser,
  sessionActive,
} from "../repositories/accounts.js";
import { digest, familySeconds, issuePair, verifyToken } from "./tokens.js";
import { HttpError, unauthorized } from "../utils/http.js";

export function accountService(config, sendReset) {
  const dummyHash = bcrypt.hash(
    randomBytes(32).toString("hex"),
    config.BCRYPT_COST,
  );
  async function login({ email, password }) {
    const user = await credentialsByEmail(email);
    const valid = await bcrypt.compare(
      password,
      user?.passwordHash ?? (await dummyHash),
    );
    if (!user || !valid) throw unauthorized();
    const family = new AuthSession({
      userId: user._id,
      expiresAt: new Date(Date.now() + familySeconds * 1000),
    });
    const pair = issuePair(config, family, family.expiresAt);
    family.refreshHash = digest(pair.refresh);
    await mongoose.connection.transaction(async (session) => {
      // Serialize session creation with password changes on this account.
      const checked = await User.updateOne(
        { _id: user._id, passwordHash: user.passwordHash, ...activeUser },
        { $set: { lastLoginAt: new Date() } },
        { session },
      );
      if (!checked.matchedCount) throw unauthorized();
      await family.save({ session });
    });
    return { pair, user: publicUser(user) };
  }
  async function identity(raw) {
    const claims = verifyToken(config, "access", raw);
    const [user, active] = await Promise.all([
      accountById(claims.sub),
      sessionActive(claims),
    ]);
    if (!user || !active) throw unauthorized();
    return user;
  }
  async function refresh(raw) {
    const claims = verifyToken(config, "refresh", raw);
    const filter = currentFamily(claims.sid, claims.sub);
    const [family, user] = await Promise.all([
      AuthSession.findOne(filter),
      accountById(claims.sub),
    ]);
    if (!family || !user) throw unauthorized();
    const pair = issuePair(config, family, family.expiresAt);
    const result = await AuthSession.updateOne(
      { ...filter, refreshHash: digest(raw) },
      { $set: { refreshHash: digest(pair.refresh) } },
    );
    if (!result.modifiedCount) {
      await AuthSession.updateOne(filter, { $set: { revokedAt: new Date() } });
      throw unauthorized();
    }
    return { pair, user: publicUser(user) };
  }
  async function logout(cookies) {
    for (const [kind, raw] of [
      ["refresh", cookies.osa_refresh],
      ["access", cookies.osa_access],
    ]) {
      if (!raw) continue;
      let claims;
      try {
        claims = verifyToken(config, kind, raw);
      } catch {
        continue;
      }
      await AuthSession.updateOne(currentFamily(claims.sid, claims.sub), {
        $set: { revokedAt: new Date() },
      });
    }
  }
  async function requestReset(email) {
    if (!sendReset) throw new HttpError(503, "reset_delivery_unavailable");
    const user = await User.findOne({ email, ...activeUser }).select(
      "_id email",
    );
    if (!user) return;
    const token = randomBytes(32).toString("base64url");
    await PasswordReset.findOneAndUpdate(
      { userId: user._id },
      {
        $set: {
          tokenHash: digest(token),
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      },
      { upsert: true },
    );
    // The HTTP acknowledgement is independent of mail transport latency.
    Promise.resolve()
      .then(() =>
        sendReset({
          to: user.email,
          userId: user._id,
          link: config.APP_BASE_URL + "/reset-password#" + token,
        }),
      )
      .catch(() => console.error("Password reset delivery failed."));
  }
  async function resetPassword({ token, password }) {
    const filter = { tokenHash: digest(token), expiresAt: { $gt: new Date() } };
    const invalid = () => new HttpError(400, "invalid_reset_link");
    if (!(await PasswordReset.exists(filter))) throw invalid();
    const passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);
    await mongoose.connection.transaction(async (session) => {
      const reset = await PasswordReset.findOneAndDelete(
        { ...filter, expiresAt: { $gt: new Date() } },
        { session },
      );
      if (!reset) throw invalid();
      const result = await User.updateOne(
        { _id: reset.userId, ...activeUser },
        { $set: { passwordHash } },
        { session },
      );
      if (!result.matchedCount) throw invalid();
      await AuthSession.updateMany(
        { userId: reset.userId, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { session },
      );
    });
  }
  return { login, identity, refresh, logout, requestReset, resetPassword };
}

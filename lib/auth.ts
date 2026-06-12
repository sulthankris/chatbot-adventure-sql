import { cookies } from "next/headers";
import crypto from "node:crypto";
import {
  createSessionRecord,
  createUserRecord,
  deleteSessionRecord,
  getUserBySessionTokenHash,
  getUserByUsername,
  UserRow,
} from "@/lib/db";

export interface PublicUser {
  id: number;
  username: string;
}

const SESSION_COOKIE = "chatbot_adventure_session";
const SESSION_DAYS = 30;
const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;
const PASSWORD_ITERATIONS = 210_000;
const PASSWORD_KEY_LENGTH = 32;
const PASSWORD_DIGEST = "sha256";

export function normalizeUsername(username: string) {
  return username.trim().toLowerCase();
}

export function validateUsername(username: string) {
  if (!/^[a-z0-9_]{3,32}$/.test(username)) {
    return "Username must be 3-32 characters using letters, numbers, or underscores.";
  }

  return null;
}

export function validatePassword(password: string) {
  if (password.length < 6) return "Password must be at least 6 characters.";
  if (password.length > 256) return "Password is too long.";
  return null;
}

function hashPassword(password: string, salt: string) {
  return crypto
    .pbkdf2Sync(password, salt, PASSWORD_ITERATIONS, PASSWORD_KEY_LENGTH, PASSWORD_DIGEST)
    .toString("base64");
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("base64url");
}

function safeCompare(a: string, b: string) {
  const aBuffer = Buffer.from(a);
  const bBuffer = Buffer.from(b);

  if (aBuffer.length !== bBuffer.length) return false;
  return crypto.timingSafeEqual(aBuffer, bBuffer);
}

export function toPublicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    username: user.username,
  };
}

export function createLocalUser(usernameInput: string, password: string) {
  const username = normalizeUsername(usernameInput);
  const usernameError = validateUsername(username);
  if (usernameError) throw new Error(usernameError);

  const passwordError = validatePassword(password);
  if (passwordError) throw new Error(passwordError);

  const salt = crypto.randomBytes(16).toString("base64");
  const passwordHash = hashPassword(password, salt);

  try {
    const user = createUserRecord(username, passwordHash, salt);
    if (!user) throw new Error("Failed to create user.");
    return user;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("unique")) {
      throw new Error("That username is already taken.");
    }

    throw error;
  }
}

export function verifyLocalUser(usernameInput: string, password: string) {
  const username = normalizeUsername(usernameInput);
  const user = getUserByUsername(username);
  if (!user) return null;

  const attemptedHash = hashPassword(password, user.password_salt);
  if (!safeCompare(attemptedHash, user.password_hash)) return null;

  return user;
}

export async function setSessionCookie(userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;

  createSessionRecord(tokenHash, userId, expiresAt);

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (token) {
    deleteSessionRecord(hashToken(token));
  }

  cookieStore.delete(SESSION_COOKIE);
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const user = getUserBySessionTokenHash(hashToken(token));
  return user ? toPublicUser(user) : null;
}

export async function requireCurrentUser() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Unauthorized");
  return user;
}

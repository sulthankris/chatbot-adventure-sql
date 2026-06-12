import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

type DbGlobal = typeof globalThis & {
  adventureDb?: DatabaseSync;
};

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  password_salt: string;
  created_at: string;
}

export interface UserSettingsRow {
  user_id: number;
  openrouter_api_key: string | null;
  text_model_slug: string;
  image_model_slug: string | null;
  updated_at: string;
}

export interface ChatRow {
  id: string;
  user_id: number;
  title: string;
  character_name: string;
  scenario: string;
  language: "ID" | "EN";
  pending_generation: number;
  scene_image_url: string | null;
  scene_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  user_id: number;
  chat_id: string;
  text: string;
  sender: "user" | "bot";
  created_at: string;
  updated_at: string;
}

const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "chatbot-adventure.sqlite");

function nowIso() {
  return new Date().toISOString();
}

function initialize(db: DatabaseSync) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      openrouter_api_key TEXT,
      text_model_slug TEXT NOT NULL DEFAULT '',
      image_model_slug TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      character_name TEXT NOT NULL,
      scenario TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'ID',
      pending_generation INTEGER NOT NULL DEFAULT 0,
      scene_image_url TEXT,
      scene_updated_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      sender TEXT NOT NULL CHECK (sender IN ('user', 'bot')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_chats_user_created
      ON chats(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_messages_chat_created
      ON messages(chat_id, created_at ASC);

    CREATE INDEX IF NOT EXISTS idx_sessions_expires
      ON sessions(expires_at);
  `);
}

export function getDb() {
  const globalForDb = globalThis as DbGlobal;

  if (!globalForDb.adventureDb) {
    const dbPath = process.env.SQLITE_DB_PATH || DEFAULT_DB_PATH;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    initialize(db);
    globalForDb.adventureDb = db;
  }

  return globalForDb.adventureDb;
}

export function createUserRecord(username: string, passwordHash: string, passwordSalt: string) {
  const db = getDb();
  const createdAt = nowIso();
  const result = db
    .prepare("INSERT INTO users (username, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?)")
    .run(username, passwordHash, passwordSalt, createdAt);

  const userId = Number(result.lastInsertRowid);
  db.prepare("INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)").run(userId, createdAt);

  return getUserById(userId);
}

export function getUserByUsername(username: string) {
  return getDb()
    .prepare("SELECT * FROM users WHERE username = ?")
    .get(username) as UserRow | undefined;
}

export function getUserById(id: number) {
  return getDb()
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(id) as UserRow | undefined;
}

export function createSessionRecord(tokenHash: string, userId: number, expiresAt: number) {
  getDb()
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(tokenHash, userId, expiresAt, Date.now());
}

export function deleteSessionRecord(tokenHash: string) {
  getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
}

export function deleteExpiredSessions() {
  getDb().prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
}

export function getUserBySessionTokenHash(tokenHash: string) {
  deleteExpiredSessions();

  return getDb()
    .prepare(`
      SELECT users.*
      FROM sessions
      INNER JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `)
    .get(tokenHash, Date.now()) as UserRow | undefined;
}

export function getUserSettings(userId: number) {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM user_settings WHERE user_id = ?")
    .get(userId) as UserSettingsRow | undefined;

  if (existing) return existing;

  db.prepare("INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)").run(userId, nowIso());
  return db
    .prepare("SELECT * FROM user_settings WHERE user_id = ?")
    .get(userId) as UserSettingsRow;
}

export function updateUserSettings(
  userId: number,
  values: {
    openrouterApiKey?: string | null;
    textModelSlug?: string;
    imageModelSlug?: string | null;
  },
) {
  getUserSettings(userId);

  const current = getUserSettings(userId);
  const apiKey =
    values.openrouterApiKey === undefined ? current.openrouter_api_key : values.openrouterApiKey;
  const textModelSlug =
    values.textModelSlug === undefined ? current.text_model_slug : values.textModelSlug;
  const imageModelSlug =
    values.imageModelSlug === undefined ? current.image_model_slug : values.imageModelSlug;

  getDb()
    .prepare(`
      UPDATE user_settings
      SET openrouter_api_key = ?, text_model_slug = ?, image_model_slug = ?, updated_at = ?
      WHERE user_id = ?
    `)
    .run(apiKey, textModelSlug, imageModelSlug, nowIso(), userId);

  return getUserSettings(userId);
}

export function listChats(userId: number) {
  return getDb()
    .prepare("SELECT * FROM chats WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as ChatRow[];
}

export function createChat(
  userId: number,
  input: {
    characterName: string;
    scenario: string;
    language: "ID" | "EN";
  },
) {
  const id = randomUUID();
  const createdAt = nowIso();
  const title = input.characterName || "New Adventure";

  getDb()
    .prepare(`
      INSERT INTO chats (
        id, user_id, title, character_name, scenario, language,
        pending_generation, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `)
    .run(id, userId, title, input.characterName, input.scenario, input.language, createdAt, createdAt);

  return getChat(userId, id);
}

export function getChat(userId: number, chatId: string) {
  return getDb()
    .prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?")
    .get(chatId, userId) as ChatRow | undefined;
}

export function updateChat(
  userId: number,
  chatId: string,
  values: {
    pendingGeneration?: boolean;
    sceneImageUrl?: string | null;
  },
) {
  const current = getChat(userId, chatId);
  if (!current) return undefined;

  const pendingGeneration =
    values.pendingGeneration === undefined
      ? current.pending_generation
      : values.pendingGeneration
        ? 1
        : 0;
  const sceneImageUrl =
    values.sceneImageUrl === undefined ? current.scene_image_url : values.sceneImageUrl;
  const sceneUpdatedAt =
    values.sceneImageUrl === undefined ? current.scene_updated_at : nowIso();

  getDb()
    .prepare(`
      UPDATE chats
      SET pending_generation = ?, scene_image_url = ?, scene_updated_at = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `)
    .run(pendingGeneration, sceneImageUrl, sceneUpdatedAt, nowIso(), chatId, userId);

  return getChat(userId, chatId);
}

export function deleteChat(userId: number, chatId: string) {
  return getDb()
    .prepare("DELETE FROM chats WHERE id = ? AND user_id = ?")
    .run(chatId, userId).changes;
}

export function listMessages(userId: number, chatId: string) {
  return getDb()
    .prepare("SELECT * FROM messages WHERE user_id = ? AND chat_id = ? ORDER BY created_at ASC")
    .all(userId, chatId) as MessageRow[];
}

export function createMessage(
  userId: number,
  chatId: string,
  input: {
    text: string;
    sender: "user" | "bot";
  },
) {
  const id = randomUUID();
  const createdAt = nowIso();

  getDb()
    .prepare(`
      INSERT INTO messages (id, user_id, chat_id, text, sender, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(id, userId, chatId, input.text, input.sender, createdAt, createdAt);

  return getMessage(userId, chatId, id);
}

export function getMessage(userId: number, chatId: string, messageId: string) {
  return getDb()
    .prepare("SELECT * FROM messages WHERE user_id = ? AND chat_id = ? AND id = ?")
    .get(userId, chatId, messageId) as MessageRow | undefined;
}

export function updateMessage(userId: number, chatId: string, messageId: string, text: string) {
  const updatedAt = nowIso();
  const result = getDb()
    .prepare(`
      UPDATE messages
      SET text = ?, updated_at = ?
      WHERE user_id = ? AND chat_id = ? AND id = ?
    `)
    .run(text, updatedAt, userId, chatId, messageId);

  if (!result.changes) return undefined;
  return getMessage(userId, chatId, messageId);
}

export function deleteMessage(userId: number, chatId: string, messageId: string) {
  return getDb()
    .prepare("DELETE FROM messages WHERE user_id = ? AND chat_id = ? AND id = ?")
    .run(userId, chatId, messageId).changes;
}

export function toPublicChat(row: ChatRow) {
  return {
    id: row.id,
    title: row.title,
    characterName: row.character_name,
    scenario: row.scenario,
    language: row.language,
    pendingGeneration: Boolean(row.pending_generation),
    sceneImageUrl: row.scene_image_url,
    sceneUpdatedAt: row.scene_updated_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toPublicMessage(row: MessageRow) {
  return {
    id: row.id,
    text: row.text,
    sender: row.sender,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

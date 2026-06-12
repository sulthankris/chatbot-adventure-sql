# Chatbot Adventure SQL

A local-first interactive fiction chat app built with Next.js and SQLite. It is based on the Firebase version of the app (not public), but replaces online Firebase auth/storage with simple local usernames, password-based sessions, and a SQLite database on your machine.

## What Changed

- Local accounts use a unique username and password.
- Chat saves, messages, model settings, and sessions are stored in SQLite.
- No Firebase, hosted auth, model wake-up, or keepalive system.
- Each local user stores their own OpenRouter API key and model slugs in Settings.
- Text generation uses OpenRouter's OpenAI-compatible chat completions API.
- Scene images are optional. Add an image-capable OpenRouter model slug to enable generated backgrounds.

## Requirements

- Node.js 22.14 or newer
- npm
- An OpenRouter API key

This project uses Node's built-in SQLite module, so it expects a recent Node 22 runtime.

## Run Locally

### Easy Windows Run

Double-click `run-app.bat`, then open [http://localhost:3000](http://localhost:3000).

To stop the app, close the `Chatbot Adventure SQL` window. If you started it in the background or the window is gone, double-click `stop-app.bat`.

The first run installs dependencies if `node_modules` does not exist. The SQLite database is also created automatically on first use.

### Terminal Run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## First Use

1. Create a local account with a username and password.
2. Open Settings.
3. Paste your OpenRouter API key.
4. Paste a text model slug, for example `google/gemini-3.5-flash`.
5. Optionally paste an image model slug to enable scene backgrounds.
6. Start a new adventure.

## Local Data

The SQLite database is created at:

```text
data/chatbot-adventure.sqlite
```

You can override the path with:

```bash
SQLITE_DB_PATH=C:\path\to\chatbot-adventure.sqlite npm run dev
```

The `data/` folder and SQLite files are ignored by Git so local accounts, chat history, and API keys do not get committed.

## Scripts

```bash
npm run dev
npm run build
npm run start
npm run lint
```

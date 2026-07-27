# Seep Online

A real-time multiplayer implementation of Seep (the Indian fishing/capture
card game), played with friends via invite-only room codes. No accounts, no
login, no persistent stats — just guest play in 2-player or 4-player
(partnership) mode.

## Architecture

This is an npm-workspaces monorepo with three packages:

- **`/client`** — Next.js (React + TypeScript + Tailwind CSS). Renders the UI
  and reflects server state; it never computes game logic itself.
- **`/server`** — Node.js + TypeScript, using Socket.io for real-time
  communication. This is the single source of truth: it owns all room and
  game state in memory (no database) and is authoritative over every game
  action. The client sends intents (e.g. "play this card"); the server
  validates and applies them, then broadcasts the resulting state back out.
- **`/shared`** — a TypeScript package (`@seep/shared`) with types and
  constants used by both `/client` and `/server`, so the two never drift out
  of sync: card ranks/suits, game state shapes, and typed Socket.io event
  payloads.

Because state lives only in server memory, restarting the server clears all
active rooms and games — there is no persistence layer by design.

## Requirements

- Node.js 20+
- npm 10+ (this repo uses npm workspaces, not pnpm/yarn)

## Getting started

Install dependencies once from the repo root — npm will link the three
workspaces together automatically:

```bash
npm install
```

Build `@seep/shared` at least once before running the server or client
individually (the root `dev`/`build` scripts already do this for you where
needed):

```bash
npm run build -w shared
```

### Run everything together

```bash
npm run dev
```

This runs the server (`http://localhost:4000`) and the client
(`http://localhost:3000`) concurrently in one terminal, with prefixed,
color-coded log output.

### Run them separately

Two terminals:

```bash
# Terminal 1
npm run dev -w server

# Terminal 2
npm run dev -w client
```

Open `http://localhost:3000` — the page opens a Socket.io connection to the
server and shows a live "Connected to game server" indicator once it
succeeds.

## Environment variables

Copy the example env files if you need to override defaults:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

- `server/.env` — `PORT` (default `4000`), `CLIENT_ORIGIN` (CORS origin,
  default `http://localhost:3000`)
- `client/.env` — `NEXT_PUBLIC_SERVER_URL` (default `http://localhost:4000`)

## Other scripts

Run from the repo root, across all workspaces:

```bash
npm run build   # builds shared, then server, then client
npm run lint     # lints shared, server, and client
npm run format   # formats the whole repo with Prettier
npm test         # runs the server test suite (Vitest)
```

## Project status

This scaffold covers project setup only. The game engine, room manager,
Socket.io event wiring, and UI are built out in subsequent steps.

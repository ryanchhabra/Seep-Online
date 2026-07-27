# Seep Online — Build Plan for Claude Code

This is a set of sequential prompts to hand to a Claude Code agent, one at a time, in order. Each prompt assumes the previous one is done and committed. Review and test after each phase before moving to the next.

**Project scope (confirmed):**
- Card game: Seep (Indian fishing/capture card game), 2-player and 4-player (partnership) modes
- Multiplayer via friend-invite room codes/links — no public matchmaking
- Guest play only — no accounts, no login, no persistent stats
- Stack: React + Next.js frontend, Node.js + Socket.io backend, in-memory room state (no database)

---

## Prompt 1 — Project scaffold

```
Scaffold a monorepo for a real-time multiplayer card game website called "Seep Online".

Structure:
- /client — Next.js app (React, TypeScript, Tailwind CSS) for the UI
- /server — Node.js + TypeScript backend using Socket.io for real-time communication
- /shared — a TypeScript package with types and constants shared between client and server
  (card ranks/suits, game state shapes, socket event names/payloads)

Requirements:
- Use a workspace tool (npm workspaces or pnpm workspaces) so /shared can be imported by
  both /client and /server without publishing to a registry.
- Set up ESLint + Prettier with a shared config.
- /server should run with `npm run dev` using ts-node-dev or tsx for hot reload.
- /client should run with `npm run dev` as a standard Next.js dev server.
- Add a root README explaining how to run both together (e.g. concurrently, or two terminal
  commands) and the overall architecture (client renders state, server is authoritative).
- Do not add any database, ORM, or auth library — this app has no accounts and no
  persistence beyond an in-memory room state on the server.

Deliverable: a working scaffold where `npm run dev` (or documented equivalent) starts both
apps and the client can open a socket connection to the server and log a "connected" message.
```

---

## Prompt 2 — Game engine core (no networking, no UI)

```
In /shared and a new /server/src/engine directory, implement the core Seep game engine as a
pure, framework-free TypeScript module. No Socket.io, no Express, no React — just functions
and data structures that can be unit tested in isolation.

Rules to implement (4-player partnership Seep, 100-point game, as the default ruleset —
structure the code so a 2-player variant and alternate scoring can be added later without a
rewrite):

- Standard 52-card deck, no jokers.
- 4 players in 2 fixed partnerships (seats 0+2 vs 1+3). Deal 4 cards to each player's hand
  and 4 cards face-up to a shared "floor". Continue dealing in rounds of 4 per player as
  hands are exhausted, until the 52-card deck is used up.
- On a turn, a player plays exactly one card from their hand and must do exactly one of:
    - CAPTURE: take one or more floor cards (single cards, or a previously-built "house")
      whose value matches the played card's capture value.
    - BUILD: combine the played card with one or more floor cards into a "house" of a
      declared value, left on the floor for a later capture (by anyone holding the matching
      card — track ownership/eligibility rules explicitly in code comments).
    - DROP: place the card face-up on the floor with no capture or build.
- Capturing every card currently on the floor in one move is a "sweep" — track and reward it.
- Scoring: spades score their face value (A=1 ... K=13), non-spade aces score 1 point each,
  and sweeps award a bonus (make the bonus amount a named constant so it's easy to tune).
  Total non-sweep points in the deck should sum to 100.
- A partnership's cumulative score across redeals is compared once the deck is exhausted;
  track running totals across multiple deals within a single "game" (first partnership to
  a 100+ point lead wins, called a "baazi").

Design as a state machine:
- `createGame(playerCount: 2 | 4): GameState`
- `dealNewRound(state: GameState): GameState`
- `applyAction(state: GameState, playerId: string, action: PlayAction): GameState | { error: string }`
  where PlayAction is a discriminated union of PlayCapture / PlayBuild / PlayDrop
- Pure functions only — no mutation of the input state, no I/O, no randomness without an
  injectable seed (so tests are deterministic).

Write a thorough unit test suite (Jest or Vitest) covering: legal and illegal captures,
build creation and capture of builds, sweep detection and scoring, turn order enforcement,
redeal when a hand can't open with a 9+ card (if you implement that rule, note it clearly
in a comment — otherwise state explicitly in the code comments which rule variant was
chosen and why), and full-game scoring across multiple deals.

Do not build any UI or networking in this step. The deliverable is a tested, framework-free
engine module plus its test suite, runnable via `npm test` in /server.
```

---

## Prompt 3 — Room manager and Socket.io wiring

```
Building on the engine from Prompt 2, implement the real-time server layer in /server.

Room manager (in-memory, keyed by room code):
- `createRoom(hostSocketId, mode: 2 | 4): { roomCode, room }` — generates a short
  human-typeable room code (e.g. 4 uppercase letters/digits, excluding ambiguous
  characters like 0/O/1/I).
- `joinRoom(roomCode, socketId, displayName): { seat, room } | { error }`
- Track per-room: seat assignments, display names, connection status per seat, and the
  GameState once the host starts the game.
- Rooms with no connected players for more than a configurable timeout (default 10 minutes)
  should be garbage collected from memory.
- Support reconnection: when a client provides a previously-issued reconnect token (a random
  ID generated client-side and stored in localStorage, sent on connect), rebind them to their
  existing seat instead of treating them as a new player.

Socket.io events (define these precisely in /shared as typed event payloads, used by both
client and server for type safety):
- Client to server: `room:create`, `room:join`, `room:start`, `game:action` (wraps a
  PlayAction from the engine), `room:leave`
- Server to client: `room:state` (lobby state — seats, names, host), `game:state` (current
  GameState, but see privacy note below), `game:error`, `player:disconnected`,
  `player:reconnected`

Privacy requirement: never broadcast a player's hand to other players. When emitting
`game:state`, send each socket a version of the state where every hand except their own is
replaced with just a card count. The floor, builds, scores, and turn order are shared with
everyone.

Validate every incoming `game:action` against the engine's `applyAction` before mutating
room state. Reject and emit `game:error` on illegal moves — never trust the client.

Write integration tests that simulate two Socket.io clients playing a short game against
each other through the server, asserting that illegal moves are rejected and that hands stay
private.
```

---

## Prompt 4 — Client: lobby and room flow

```
In /client, build the pre-game flow using Next.js and the Socket.io client, wired to the
events defined in /shared from Prompt 3.

Pages/flows:
- Home page: choose 2-player or 4-player, click "Create room" → calls `room:create`,
  navigates to /room/[code].
- /room/[code]: if not yet joined, prompt for a display name, then call `room:join`.
  Store a generated reconnect token in localStorage per room code so a page refresh
  rejoins the same seat automatically via the reconnection flow from Prompt 3.
- Lobby view: show all seats (filled with display names, empty seats waiting), clearly
  mark the host, and give the host a "Start game" button that's disabled until all seats
  are filled. Non-host players see a waiting state.
- Shareable link/code: prominently display the room code and a copyable invite link
  (e.g. `/room/[code]`) so the host can send it to friends.
- Handle and display `game:error` events as unobtrusive toast/banner messages.
- Basic responsive layout with Tailwind — doesn't need to be polished yet, just usable end
  to end for two people to reach a live game screen together.

Deliverable: two browser windows/tabs pointed at the same room code can both reach a
"waiting for host to start" or "game started" state that reflects real server state.
```

---

## Prompt 5 — Client: game table UI

```
Build the live game screen in /client, consuming `game:state` from the server.

Layout:
- Current player's hand at the bottom of the screen as a row of card components.
- The shared floor (loose cards and any builds, clearly labeled with their value) in the
  center.
- Other seats arranged around the table showing their name, remaining card count
  (face-down backs, not actual cards), and running score. In 4-player mode, visually group
  partnerships (e.g. matching accent color or side-by-side placement for partners).
- A scoreboard showing each partnership/player's cumulative points.
- Turn indicator: clearly highlight whose turn it is.

Interaction (tap-to-select, not drag-and-drop):
1. Player taps a card in their hand to select it.
2. Available legal actions light up: matching floor cards/builds become tappable for
   capture, and a "build" mode lets the player tap floor cards to combine into a declared
   value.
3. Player confirms the action, which sends a `game:action` event; disable input until the
   server confirms via `game:state` or rejects via `game:error`.
4. If the player has no legal capture/build with the selected card, offer a "drop" option.

Add lightweight animations for cards moving between hand, floor, and captured piles (a
simple CSS transition or Framer Motion is fine — don't over-invest in animation polish yet).

Show a clear end-of-round summary (scores from that deal) and end-of-game screen when a
partnership/player reaches the winning point threshold, with an option to start a rematch
in the same room.
```

---

## Prompt 6 — Polish pass

```
Polish pass across the whole app:

- Reconnection UX: if a player's socket drops mid-game, show other players a
  "reconnecting..." indicator on that seat instead of silently freezing the game; resume
  cleanly when they return within the timeout window.
- Add a simple in-room text chat (or emoji-reaction bar) alongside the game table, sent via
  a `chat:message` socket event, scoped to the room.
- Mobile layout pass: verify the table and hand are usable on a phone-width viewport, since
  friends will likely join from their phones.
- Add sound toggle for card-play/capture sound effects (optional, off by default or
  respecting a mute preference stored in localStorage).
- Write a short in-app "How to play" panel summarizing the rules implemented (capture,
  build, sweep, scoring) so new friends joining a room don't need outside instructions.
- Basic error/edge-case hardening: joining a full room, joining a nonexistent room code,
  host leaving mid-game (promote another seat to host), and rapid double-submission of the
  same action.

Deliverable: a friend-invite-only, guest-play Seep website playable end to end on desktop
and mobile from room creation through a full scored game.
```

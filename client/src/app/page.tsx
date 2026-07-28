"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useSocket } from "@/hooks/useSocket";

export default function Home() {
  const { socket, connected } = useSocket();
  const router = useRouter();

  const [mode, setMode] = useState<2 | 4>(4);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");

  function handleCreate() {
    setCreating(true);
    setCreateError(null);
    socket.emit("room:create", { mode }, (response) => {
      setCreating(false);
      if ("error" in response) {
        setCreateError(response.error);
        return;
      }
      router.push(`/room/${response.roomCode}`);
    });
  }

  function handleJoinSubmit(e: FormEvent) {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code) router.push(`/room/${code}`);
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-10 bg-oxblood px-6 py-12 font-sans">
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="font-display text-4xl font-bold tracking-tight text-cream">
          Seep Online
        </h1>
        <p className="max-w-md text-lg text-cream-dim">
          Real-time multiplayer Seep. Invite friends with a room code — no
          accounts required.
        </p>
      </div>

      <div className="flex w-full max-w-sm flex-col gap-6 rounded-2xl border-2 border-gold/50 bg-felt p-6">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-cream-dim">Table size</p>
          <div className="flex gap-2">
            {([2, 4] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMode(option)}
                className={`flex-1 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                  mode === option
                    ? "border-marigold bg-marigold text-card-ink"
                    : "border-gold/40 text-cream hover:bg-felt-2"
                }`}
              >
                {option} Players
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleCreate}
            disabled={!connected || creating}
            className="rounded-lg bg-marigold px-4 py-2.5 font-medium text-card-ink transition-opacity disabled:opacity-40"
          >
            {!connected
              ? "Connecting…"
              : creating
                ? "Creating…"
                : "Create room"}
          </button>
          {createError && <p className="text-sm text-red-400">{createError}</p>}
        </div>

        <div className="flex items-center gap-3 text-xs text-cream-dim/70">
          <span className="h-px flex-1 bg-gold/20" />
          or join with a code
          <span className="h-px flex-1 bg-gold/20" />
        </div>

        <form onSubmit={handleJoinSubmit} className="flex gap-2">
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="ROOM CODE"
            maxLength={4}
            className="flex-1 rounded-lg border border-gold/40 bg-felt-2 px-4 py-2 uppercase tracking-widest text-cream placeholder:normal-case placeholder:tracking-normal placeholder:text-cream-dim/60"
          />
          <button
            type="submit"
            disabled={joinCode.trim().length === 0}
            className="rounded-lg border border-gold/40 px-4 py-2 text-sm font-medium text-cream disabled:opacity-40"
          >
            Join
          </button>
        </form>
      </div>
    </div>
  );
}

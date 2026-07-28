"use client";

import { useState, type FormEvent } from "react";

interface JoinGateProps {
  roomCode: string;
  defaultName: string;
  joining: boolean;
  error: string | null;
  onJoin: (displayName: string) => void;
}

export default function JoinGate({
  roomCode,
  defaultName,
  joining,
  error,
  onJoin,
}: JoinGateProps) {
  const [name, setName] = useState(defaultName);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed) onJoin(trimmed);
  }

  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-6 rounded-2xl border-2 border-gold/50 bg-felt p-6 shadow-lg shadow-black/40">
      <div className="text-center">
        <p className="text-sm text-cream-dim">Joining room</p>
        <p className="font-display text-3xl font-bold tracking-[0.3em] text-marigold">
          {roomCode}
        </p>
      </div>
      <form onSubmit={handleSubmit} className="flex w-full flex-col gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={30}
          autoFocus
          className="rounded-lg border border-gold/45 bg-felt-2 px-4 py-2 text-cream placeholder:text-cream-dim/60"
        />
        <button
          type="submit"
          disabled={joining || name.trim().length === 0}
          className="rounded-lg bg-marigold px-4 py-2 font-medium text-card-ink transition-opacity disabled:opacity-40"
        >
          {joining ? "Joining…" : "Join room"}
        </button>
        {error && <p className="text-center text-sm text-red-400">{error}</p>}
      </form>
    </div>
  );
}

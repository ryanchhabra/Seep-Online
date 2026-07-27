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
    <div className="flex flex-1 flex-col items-center justify-center gap-10 bg-zinc-50 px-6 py-12 font-sans dark:bg-black">
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-black dark:text-zinc-50">
          Seep Online
        </h1>
        <p className="max-w-md text-lg text-zinc-600 dark:text-zinc-400">
          Real-time multiplayer Seep. Invite friends with a room code — no
          accounts required.
        </p>
      </div>

      <div className="flex w-full max-w-sm flex-col gap-6 rounded-2xl border border-black/10 p-6 dark:border-white/15">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
            Table size
          </p>
          <div className="flex gap-2">
            {([2, 4] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMode(option)}
                className={`flex-1 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                  mode === option
                    ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                    : "border-black/10 text-black hover:bg-black/5 dark:border-white/15 dark:text-white dark:hover:bg-white/10"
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
            className="rounded-lg bg-black px-4 py-2.5 font-medium text-white transition-opacity disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {!connected
              ? "Connecting…"
              : creating
                ? "Creating…"
                : "Create room"}
          </button>
          {createError && <p className="text-sm text-red-500">{createError}</p>}
        </div>

        <div className="flex items-center gap-3 text-xs text-zinc-400">
          <span className="h-px flex-1 bg-black/10 dark:bg-white/15" />
          or join with a code
          <span className="h-px flex-1 bg-black/10 dark:bg-white/15" />
        </div>

        <form onSubmit={handleJoinSubmit} className="flex gap-2">
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="ROOM CODE"
            maxLength={4}
            className="flex-1 rounded-lg border border-black/10 bg-white px-4 py-2 uppercase tracking-widest text-black placeholder:normal-case placeholder:tracking-normal placeholder:text-zinc-400 dark:border-white/15 dark:bg-zinc-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={joinCode.trim().length === 0}
            className="rounded-lg border border-black/10 px-4 py-2 text-sm font-medium disabled:opacity-40 dark:border-white/15"
          >
            Join
          </button>
        </form>
      </div>
    </div>
  );
}

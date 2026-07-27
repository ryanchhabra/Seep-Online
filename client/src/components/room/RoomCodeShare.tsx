"use client";

import { useState } from "react";

export default function RoomCodeShare({ roomCode }: { roomCode: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const url = `${window.location.origin}/room/${roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API can fail (permissions, insecure context) — the code
      // is still shown on screen, so this isn't fatal to sharing the room.
    }
  }

  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-black/10 p-4 dark:border-white/15">
      <p className="text-xs uppercase tracking-wide text-zinc-500">Room code</p>
      <p className="text-4xl font-bold tracking-[0.3em]">{roomCode}</p>
      <button
        type="button"
        onClick={handleCopy}
        className="rounded-full border border-black/10 px-4 py-1.5 text-sm hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
      >
        {copied ? "Link copied!" : "Copy invite link"}
      </button>
    </div>
  );
}

"use client";

import { useState } from "react";

export default function HowToPlay() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full border border-black/10 px-3 py-1.5 text-sm hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
      >
        How to play
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border border-black/10 bg-white p-6 text-black dark:border-white/15 dark:bg-zinc-900 dark:text-white"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">How to play Seep</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
              >
                ✕
              </button>
            </div>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium">Your turn</h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                Play one card from your hand, then do exactly one of: Capture,
                Build, or Drop.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium">Capture</h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                Take one or more loose floor cards, or a build, whose value
                matches your played card (A=1, 2–10 face value, J=11, Q=12,
                K=13). Capturing everything on the floor in one move is a{" "}
                <strong>sweep</strong>, worth a 25-point bonus.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium">Build</h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                Combine your played card with loose floor cards into a pile
                worth a declared total (13 or less). You need another card in
                hand that can capture that value later. Once built,{" "}
                <strong>anyone</strong> — not just you — can capture it with a
                matching card.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium">Drop</h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                No capture or build available (or you just choose not to)? Place
                the card face-up on the floor for a future turn.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium">Scoring</h3>
              <ul className="list-disc space-y-0.5 pl-5 text-zinc-600 dark:text-zinc-400">
                <li>Spades score their face value (A=1 … K=13)</li>
                <li>Aces of every other suit are worth 1 point</li>
                <li>
                  The 10 of diamonds (&quot;Dahla&quot;) is worth 6 points
                </li>
                <li>Sweeps add a 25-point bonus</li>
              </ul>
              <p className="text-zinc-600 dark:text-zinc-400">
                Any cards left on the floor when the deck runs out go to whoever
                captured last.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium">Winning</h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                Scores carry over across deals. The first side to lead by 100+
                cumulative points wins the &quot;baazi&quot;. In 4-player mode,
                seats 1 &amp; 3 are partners against seats 2 &amp; 4.
              </p>
            </section>
          </div>
        </div>
      )}
    </>
  );
}

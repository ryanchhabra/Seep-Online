"use client";

import { useState } from "react";

export default function HowToPlay() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full border border-gold/25 px-3 py-1.5 text-sm text-cream hover:bg-felt-2"
      >
        How to play
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-oxblood/80 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border-2 border-gold/50 bg-felt p-6 text-cream shadow-lg shadow-black/40"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">
                How to play Seep
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-cream-dim hover:text-cream"
              >
                ✕
              </button>
            </div>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-marigold">
                The deal and the bid
              </h3>
              <p className="text-cream-dim">
                The floor gets 4 cards face-down, and the seat after the dealer
                gets 4 cards and must bid a house value from 9 to 13 backed by a
                card in that hand — if nothing qualifies, the hand is reshuffled
                and redealt. The floor is then revealed and the bidder must play
                a card of the bid value, capturing with it if at all possible.
                Everyone else is then dealt up to a full 12-card hand.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-marigold">Your turn</h3>
              <p className="text-cream-dim">
                Play one card from your hand, then do one of: Capture, Build, or
                Drop. If a capture is available for your card, you{" "}
                <strong>must</strong> take it — Drop is only allowed when
                nothing can be captured.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-marigold">Capture</h3>
              <p className="text-cream-dim">
                Take any house whose value matches your played card exactly,
                and/or loose floor cards that add up to it (A=1, 2–10 face
                value, J=11, Q=12, K=13) — a played 7 can pick up a loose 3 and
                4 together, or several separate matching groups at once.
                Clearing the whole floor in one move is a <strong>sweep</strong>
                : normally worth 50 bonus points, only 25 if it&apos;s the
                bidder&apos;s forced opening move, and 0 if it&apos;s the very
                last card played in the round.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-marigold">Houses</h3>
              <p className="text-cream-dim">
                Combine your played card with loose floor cards to establish a
                house worth 9–13. You need another card of that value in hand to
                eventually capture it — and until then, <strong>anyone</strong>{" "}
                can capture it with a matching card, not just you.
              </p>
              <p className="text-cream-dim">
                An ordinary house can be <strong>broken</strong>: add a card
                from hand to raise its value, seizing sole ownership — never
                legal on your own house. It can also be{" "}
                <strong>cemented</strong>: add matching value without changing
                it, which can make you a second owner. A cemented house can only
                be added to, never broken. Two houses of the same value, or a
                house and a loose card of the same value, always merge into one
                cemented house automatically.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-marigold">Drop</h3>
              <p className="text-cream-dim">
                Only available when no capture is possible: place the card
                face-up on the floor for a future turn.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-marigold">Scoring</h3>
              <ul className="list-disc space-y-0.5 pl-5 text-cream-dim">
                <li>Spades score their face value (A=1 … K=13)</li>
                <li>Aces of every other suit are worth 1 point</li>
                <li>
                  The 10 of diamonds (&quot;Dahla&quot;) is worth 6 points
                </li>
                <li>Sweep bonuses are tiered — see Capture above</li>
              </ul>
              <p className="text-cream-dim">
                Any cards left on the floor when the deck runs out go to whoever
                captured last. If a side scores fewer than 9 points in a single
                deal, they instantly lose the baazi regardless of the running
                score.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-marigold">Winning</h3>
              <p className="text-cream-dim">
                Scores carry over across deals. The first side to lead by 100+
                cumulative points wins the &quot;baazi&quot;. In 4-player mode,
                seats 1 &amp; 3 are partners against seats 2 &amp; 4. The next
                deal stays with the same dealer while their side is behind or
                tied, otherwise passes right — and after a baazi is won, it
                passes one step further, to the partner of whoever would have
                dealt next.
              </p>
            </section>

            <section className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-marigold">2-player mode</h3>
              <p className="text-cream-dim">
                Each player is dealt two 12-card hands: one active, one held
                face-down. Play continues with the first hands until both are
                empty, then both players pick up their hidden second hand and
                play continues.
              </p>
            </section>
          </div>
        </div>
      )}
    </>
  );
}

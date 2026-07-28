"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { Card } from "@seep/shared";
import PlayingCard from "./PlayingCard";

export interface MoveHistoryEntry {
  /** Unique per event (not per card) — the same card can legitimately be played more than once across a round. */
  id: number;
  playerName: string;
  card: Card;
  type: "capture" | "build" | "drop";
}

const ACTION_LABEL: Record<MoveHistoryEntry["type"], string> = {
  capture: "captured with",
  build: "built with",
  drop: "dropped",
};

interface MoveHistoryPanelProps {
  moves: MoveHistoryEntry[];
}

export default function MoveHistoryPanel({ moves }: MoveHistoryPanelProps) {
  return (
    <div className="table-frame flex w-full flex-col gap-3 rounded-xl p-1.5 shadow-lg shadow-black/40 sm:rounded-2xl sm:p-2 lg:w-72 lg:shrink-0">
      <div className="flex flex-col gap-3 rounded-lg border-2 border-gold/50 bg-felt p-3 sm:rounded-xl sm:p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-cream-dim">
          Move history
        </p>
        <div className="flex max-h-[32rem] flex-col gap-2 overflow-y-auto lg:max-h-[36rem]">
          <AnimatePresence initial={false}>
            {moves.map((move) => (
              <motion.div
                key={move.id}
                layout
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="flex items-center gap-3 rounded-lg border border-gold/35 bg-felt-2/50 p-2"
              >
                <PlayingCard card={move.card} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-cream">
                    {move.playerName}
                  </p>
                  <p className="text-xs text-cream-dim">
                    {ACTION_LABEL[move.type]}
                  </p>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          {moves.length === 0 && (
            <p className="text-sm text-cream-dim">No moves yet</p>
          )}
        </div>
      </div>
    </div>
  );
}

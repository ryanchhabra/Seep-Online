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
    <div className="flex w-full flex-col gap-3 rounded-2xl border border-black/10 p-4 lg:w-72 lg:shrink-0 dark:border-white/15">
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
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
              className="flex items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/10"
            >
              <PlayingCard card={move.card} size="md" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {move.playerName}
                </p>
                <p className="text-xs text-zinc-500">
                  {ACTION_LABEL[move.type]}
                </p>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {moves.length === 0 && (
          <p className="text-sm text-zinc-500">No moves yet</p>
        )}
      </div>
    </div>
  );
}

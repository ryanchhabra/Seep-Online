"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { Card } from "@seep/shared";
import PlayingCard from "./PlayingCard";

export interface LastMove {
  /** Unique per event (not per card) so replaying the same card still retriggers the animation. */
  id: number;
  playerName: string;
  card: Card;
  type: "capture" | "build" | "drop";
}

const ACTION_LABEL: Record<LastMove["type"], string> = {
  capture: "captured with",
  build: "built with",
  drop: "dropped",
};

interface LastMoveBannerProps {
  move: LastMove | null;
}

export default function LastMoveBanner({ move }: LastMoveBannerProps) {
  return (
    <div className="pointer-events-none absolute left-1/2 top-2 z-20 -translate-x-1/2">
      <AnimatePresence>
        {move && (
          <motion.div
            key={move.id}
            initial={{ opacity: 0, y: -12, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="flex items-center gap-2 rounded-full border border-black/10 bg-white/95 px-3 py-1.5 shadow-md dark:border-white/15 dark:bg-zinc-900/95"
          >
            <PlayingCard card={move.card} size="sm" />
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {move.playerName} {ACTION_LABEL[move.type]}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { Card } from "@seep/shared";
import PlayingCard from "./PlayingCard";

interface HandAreaProps {
  hand: Card[];
  selectedCard: Card | null;
  interactive: boolean;
  onSelect: (card: Card) => void;
  /** Per-card override, e.g. constraining a forced opening move to one value. Defaults to all cards selectable. */
  isCardSelectable?: (card: Card) => boolean;
}

function cardKey(card: Card): string {
  return `${card.rank}-${card.suit}`;
}

export default function HandArea({
  hand,
  selectedCard,
  interactive,
  onSelect,
  isCardSelectable,
}: HandAreaProps) {
  return (
    <div className="flex min-h-[7.5rem] flex-wrap items-end justify-center gap-2 px-4 py-4">
      <AnimatePresence>
        {hand.map((card) => {
          const isSelected =
            selectedCard?.rank === card.rank &&
            selectedCard?.suit === card.suit;
          const selectable = isCardSelectable ? isCardSelectable(card) : true;
          const cardInteractive = interactive && selectable;
          return (
            <motion.div
              key={cardKey(card)}
              data-hand-card={cardKey(card)}
              layout
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -24, scale: 0.8 }}
              transition={{ duration: 0.2 }}
            >
              <PlayingCard
                card={card}
                size="lg"
                selected={isSelected}
                dimmed={!cardInteractive}
                interactive={cardInteractive}
                onClick={() => onSelect(card)}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
      {hand.length === 0 && (
        <p className="text-sm text-cream-dim">No cards left in hand</p>
      )}
    </div>
  );
}

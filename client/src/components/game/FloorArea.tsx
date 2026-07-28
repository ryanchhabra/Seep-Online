"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { FloorItem } from "@seep/shared";
import PlayingCard from "./PlayingCard";

interface FloorAreaProps {
  floor: FloorItem[];
  deckCount: number;
  isEligible: (item: FloorItem) => boolean;
  isSelected: (item: FloorItem) => boolean;
  onToggle: (item: FloorItem) => void;
  selectionActive: boolean;
  /** Maps a house owner's playerId to a display name. */
  ownerName: (playerId: string) => string;
  /** Floor item keys to render invisible-but-present — used by the move
   * animation to hide a captured item at the instant its ghost "merges"
   * with it, without unmounting it (which would break the fly-to-pile
   * continuation and layout of neighboring items). */
  hiddenKeys?: Set<string>;
}

export function floorItemKey(item: FloorItem): string {
  return item.type === "card"
    ? `card-${item.card.rank}-${item.card.suit}`
    : `house-${item.house.id}`;
}

export default function FloorArea({
  floor,
  deckCount,
  isEligible,
  isSelected,
  onToggle,
  selectionActive,
  ownerName,
  hiddenKeys,
}: FloorAreaProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-2">
      <p className="text-xs uppercase tracking-wide text-cream-dim">
        Floor · Deck: {deckCount} left
      </p>
      <div className="flex min-h-[9rem] w-full flex-wrap items-center justify-center gap-3">
        <AnimatePresence>
          {floor.map((item) => {
            const key = floorItemKey(item);
            const eligible = isEligible(item);
            const selected = isSelected(item);
            const dimmed = selectionActive && !eligible;
            const interactive = selectionActive && eligible;
            const hidden = hiddenKeys?.has(key) ?? false;

            return (
              <motion.div
                key={key}
                data-floor-key={key}
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: hidden ? 0 : 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.2 }}
                className={hidden ? "pointer-events-none" : undefined}
                onClick={() => interactive && !hidden && onToggle(item)}
              >
                {item.type === "card" ? (
                  <PlayingCard
                    card={item.card}
                    size="lg"
                    dimmed={dimmed}
                    selected={selected}
                    interactive={interactive}
                  />
                ) : (
                  <div
                    className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 bg-felt-2/60 p-2 transition-opacity ${item.house.cemented ? "border-solid" : "border-dashed"} ${selected ? "border-marigold" : "border-gold/50"} ${dimmed ? "opacity-30" : "opacity-100"} ${!interactive ? "cursor-default" : ""} `}
                  >
                    <span className="text-xs font-bold text-marigold">
                      {item.house.cemented ? "Cemented" : "House"} ·{" "}
                      {item.house.value}
                    </span>
                    <span className="text-[0.65rem] text-cream-dim">
                      {item.house.owners.map(ownerName).join(" & ")}
                    </span>
                    {/* pointer-events-none: these are decorative (rendered
                    via disabled buttons), so clicks pass through to the
                    house's own onClick above instead of being swallowed. */}
                    <div className="flex -space-x-8 pointer-events-none">
                      {item.house.cards.map((c) => (
                        <PlayingCard
                          key={`${c.rank}-${c.suit}`}
                          card={c}
                          size="md"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
        {floor.length === 0 && (
          <p className="text-sm text-cream-dim">Floor is empty</p>
        )}
      </div>
    </div>
  );
}

"use client";

import type { Card } from "@seep/shared";
import { cardImageSrc } from "@/lib/game-rules";

type CardSize = "sm" | "md" | "lg";

const HEIGHT_CLASSES: Record<CardSize, string> = {
  sm: "h-12",
  md: "h-20",
  lg: "h-28",
};

// Matches the source SVGs' own viewBox ratio (167.0869141 x 242.6669922) so
// the image fills its box with zero letterboxing — any mismatch there was
// what exposed a sliver of the wrapper's background outside the card's own
// rounded outline.
const CARD_ASPECT = "aspect-[167.0869141/242.6669922]";

interface PlayingCardProps {
  /** Omit to render a face-down back (used for opponents' hands). */
  card?: Card;
  size?: CardSize;
  selected?: boolean;
  /** De-emphasized — e.g. not a legal target for the current selection. */
  dimmed?: boolean;
  interactive?: boolean;
  onClick?: () => void;
}

export default function PlayingCard({
  card,
  size = "md",
  selected = false,
  dimmed = false,
  interactive = false,
  onClick,
}: PlayingCardProps) {
  const sizeClass = `${HEIGHT_CLASSES[size]} ${CARD_ASPECT}`;

  if (!card) {
    return (
      <div
        className={`${sizeClass} rounded-md border border-white/20 bg-gradient-to-br from-zinc-600 to-zinc-800 shadow-sm`}
      />
    );
  }

  return (
    <button
      type="button"
      disabled={!interactive}
      onClick={onClick}
      className={`${sizeClass} rounded-md shadow-sm transition-all duration-150 ${selected ? "-translate-y-2 ring-2 ring-emerald-400" : ""} ${dimmed ? "opacity-30" : "opacity-100"} ${interactive ? "cursor-pointer hover:-translate-y-1" : "cursor-default"} `}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed local SVG set, no need for next/image's remote optimization pipeline */}
      <img
        src={cardImageSrc(card)}
        alt={`${card.rank} of ${card.suit}`}
        className="h-full w-full object-contain"
        draggable={false}
      />
    </button>
  );
}

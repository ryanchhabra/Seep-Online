"use client";

import type { Card } from "@seep/shared";

const SUIT_SYMBOL: Record<Card["suit"], string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

function isRedSuit(suit: Card["suit"]): boolean {
  return suit === "hearts" || suit === "diamonds";
}

type CardSize = "sm" | "md" | "lg";

const SIZE_CLASSES: Record<CardSize, string> = {
  sm: "h-12 w-9 text-[10px]",
  md: "h-20 w-14 text-sm",
  lg: "h-28 w-20 text-lg",
};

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
  const sizeClass = SIZE_CLASSES[size];

  if (!card) {
    return (
      <div
        className={`${sizeClass} rounded-md border border-white/20 bg-gradient-to-br from-zinc-600 to-zinc-800 shadow-sm`}
      />
    );
  }

  const red = isRedSuit(card.suit);

  return (
    <button
      type="button"
      disabled={!interactive}
      onClick={onClick}
      className={`flex ${sizeClass} flex-col items-center justify-between rounded-md border bg-white px-1 py-1 font-semibold shadow-sm transition-all duration-150 ${red ? "text-red-600" : "text-zinc-900"} ${selected ? "-translate-y-2 border-emerald-500 ring-2 ring-emerald-400" : "border-black/10"} ${dimmed ? "opacity-30" : "opacity-100"} ${interactive ? "cursor-pointer hover:-translate-y-1" : "cursor-default"} `}
    >
      <span className="self-start leading-none">{card.rank}</span>
      <span className="leading-none">{SUIT_SYMBOL[card.suit]}</span>
      <span className="w-full rotate-180 self-end text-right leading-none">
        {card.rank}
      </span>
    </button>
  );
}

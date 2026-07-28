"use client";

interface CapturePileProps {
  /** Exposed as a data attribute so the move-choreography animation can
   * find this element as a fly-to target without prop-drilling a ref. */
  seat: number;
  count: number;
  size?: "sm" | "md";
}

export default function CapturePile({
  seat,
  count,
  size = "sm",
}: CapturePileProps) {
  const cardClass = size === "sm" ? "h-6 w-[1.1rem]" : "h-8 w-6";
  const stackHeight = size === "sm" ? "h-6" : "h-8";
  const stacked = Math.min(count, 3);

  return (
    <div
      data-capture-pile-seat={seat}
      className="flex items-center gap-1.5"
      title={`${count} card${count === 1 ? "" : "s"} captured`}
    >
      <div className={`relative w-6 ${stackHeight}`}>
        {stacked === 0 ? (
          <div
            className={`${cardClass} rounded-[3px] border border-dashed border-gold/40`}
          />
        ) : (
          Array.from({ length: stacked }).map((_, i) => (
            <div
              key={i}
              className={`${cardClass} absolute rounded-[3px] border-2 border-gold/60 bg-gradient-to-br from-felt-2 to-oxblood shadow-sm`}
              style={{ left: i * 2, top: -i * 1.5 }}
            />
          ))
        )}
      </div>
      <span className="text-xs font-medium text-cream-dim">{count}</span>
    </div>
  );
}

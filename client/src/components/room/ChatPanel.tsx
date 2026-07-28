"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@seep/shared";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface ChatMessage {
  id: number;
  seat: number;
  displayName: string;
  text: string;
  sentAt: number;
}

interface ChatPanelProps {
  socket: AppSocket;
  roomCode: string;
  mySeat: number;
}

export default function ChatPanel({
  socket,
  roomCode,
  mySeat,
}: ChatPanelProps) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const messageId = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Read via a ref inside the socket callback below so it always sees the
  // latest open state without needing to resubscribe on every toggle.
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    function onMessage(payload: {
      seat: number;
      displayName: string;
      text: string;
      sentAt: number;
    }) {
      setMessages((current) => [
        ...current,
        { id: ++messageId.current, ...payload },
      ]);
      if (!openRef.current) {
        setUnread((n) => n + 1);
      }
    }
    socket.on("chat:message", onMessage);
    return () => {
      socket.off("chat:message", onMessage);
    };
  }, [socket]);

  useEffect(() => {
    if (open) {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    }
  }, [messages, open]);

  function handleToggle() {
    setOpen((v) => !v);
    setUnread(0);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    socket.emit("chat:message", { roomCode, text });
    setDraft("");
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="flex h-80 w-72 flex-col overflow-hidden rounded-xl border-2 border-gold/50 bg-felt shadow-lg shadow-black/40">
          <div className="border-b border-gold/20 px-3 py-2 text-sm font-medium text-cream">
            Room chat
          </div>
          <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3">
            {messages.length === 0 && (
              <p className="text-sm text-cream-dim">
                No messages yet — say hello!
              </p>
            )}
            {messages.map((m) => (
              <div key={m.id} className="text-sm text-cream">
                <span
                  className={`font-medium ${m.seat === mySeat ? "text-marigold" : "text-cream"}`}
                >
                  {m.displayName}:
                </span>{" "}
                <span className="break-words">{m.text}</span>
              </div>
            ))}
          </div>
          <form
            onSubmit={handleSubmit}
            className="flex gap-2 border-t border-gold/20 p-2"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Message…"
              maxLength={500}
              className="min-w-0 flex-1 rounded-lg border border-gold/25 bg-felt-2 px-3 py-1.5 text-sm text-cream placeholder:text-cream-dim/60"
            />
            <button
              type="submit"
              disabled={draft.trim().length === 0}
              className="rounded-lg bg-marigold px-3 py-1.5 text-sm font-medium text-card-ink disabled:opacity-40"
            >
              Send
            </button>
          </form>
        </div>
      )}
      <button
        type="button"
        onClick={handleToggle}
        className="relative flex h-12 w-12 items-center justify-center rounded-full border border-gold/40 bg-marigold text-xl text-card-ink shadow-lg shadow-black/40"
      >
        💬
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-gold/40 bg-oxblood text-xs font-medium text-cream">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
    </div>
  );
}

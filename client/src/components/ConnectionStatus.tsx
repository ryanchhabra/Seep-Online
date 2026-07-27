"use client";

import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";

type Status = "connecting" | "connected" | "disconnected";

export default function ConnectionStatus() {
  const [status, setStatus] = useState<Status>("connecting");

  useEffect(() => {
    const socket = getSocket();

    function handleConnect() {
      setStatus("connected");
      console.log("connected");
    }

    function handleDisconnect() {
      setStatus("disconnected");
    }

    function handleHello(payload: { message: string }) {
      console.log("[server:hello]", payload.message);
    }

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("server:hello", handleHello);

    socket.connect();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("server:hello", handleHello);
      socket.disconnect();
    };
  }, []);

  const color =
    status === "connected"
      ? "bg-emerald-500"
      : status === "connecting"
        ? "bg-amber-500"
        : "bg-red-500";

  return (
    <div className="flex items-center gap-2 rounded-full border border-black/10 px-4 py-2 text-sm dark:border-white/15">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      <span className="capitalize">{status}</span>
      <span className="text-zinc-500">to game server</span>
    </div>
  );
}

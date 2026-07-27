"use client";

import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";

/**
 * Ensures the shared socket singleton is connected and tracks its live
 * connected state. Deliberately never calls socket.disconnect() on
 * unmount — the socket is shared across every page via getSocket(), and
 * tearing it down whenever one consumer unmounts would drop the
 * connection on ordinary route navigation.
 */
export function useSocket() {
  const socket = getSocket();
  const [connected, setConnected] = useState(socket.connected);

  useEffect(() => {
    function handleConnect() {
      setConnected(true);
    }
    function handleDisconnect() {
      setConnected(false);
    }

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    if (!socket.connected) {
      socket.connect();
    }

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
    };
  }, [socket]);

  return { socket, connected };
}

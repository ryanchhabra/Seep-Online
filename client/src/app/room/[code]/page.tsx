"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import type { ClientGameState, LobbyState } from "@seep/shared";
import { useSocket } from "@/hooks/useSocket";
import {
  clearIdentity,
  getStoredIdentity,
  storeIdentity,
} from "@/lib/reconnect-storage";
import JoinGate from "@/components/room/JoinGate";
import HowToPlay from "@/components/room/HowToPlay";
import RoomCodeShare from "@/components/room/RoomCodeShare";
import LobbyView from "@/components/room/LobbyView";
import ChatPanel from "@/components/room/ChatPanel";
import GameTable from "@/components/game/GameTable";
import ToastStack, { type Toast } from "@/components/Toasts";

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const roomCode = (params.code ?? "").toUpperCase();
  const router = useRouter();
  const { socket, connected } = useSocket();

  const [mySeat, setMySeat] = useState<number | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [game, setGame] = useState<ClientGameState | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const lobbyRef = useRef<LobbyState | null>(null);
  useEffect(() => {
    lobbyRef.current = lobby;
  }, [lobby]);

  const toastId = useRef(0);
  const pushToast = useCallback((message: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, message }]);
    setTimeout(() => {
      setToasts((t) => t.filter((toast) => toast.id !== id));
    }, 4000);
  }, []);

  const joinRoom = useCallback(
    (displayName: string, reconnectToken?: string) => {
      setJoining(true);
      setJoinError(null);
      socket.emit(
        "room:join",
        { roomCode, displayName, reconnectToken },
        (response) => {
          setJoining(false);
          if ("error" in response) {
            setJoinError(response.error);
            return;
          }
          setMySeat(response.seat);
          storeIdentity(roomCode, {
            displayName,
            reconnectToken: response.reconnectToken,
          });
        },
      );
    },
    [socket, roomCode],
  );

  // Auto-rejoin once connected, if a previous visit to this room left a
  // saved identity — this is what makes a page refresh rebind the same
  // seat instead of prompting for a name again. State updates happen only
  // inside the ack callback (not synchronously in the effect body) so this
  // is a subscription-style effect, not a "derive state" one.
  useEffect(() => {
    if (!connected || mySeat !== null) return;
    const stored = getStoredIdentity(roomCode);
    if (!stored) return;

    socket.emit(
      "room:join",
      {
        roomCode,
        displayName: stored.displayName,
        reconnectToken: stored.reconnectToken,
      },
      (response) => {
        if ("error" in response) {
          setJoinError(response.error);
          return;
        }
        setMySeat(response.seat);
        storeIdentity(roomCode, {
          displayName: stored.displayName,
          reconnectToken: response.reconnectToken,
        });
      },
    );
    // mySeat is intentionally excluded: it's only read as a guard here, and
    // including it would re-run this effect (attempting another join) every
    // time the seat changes instead of just once per new connection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, roomCode, socket]);

  useEffect(() => {
    function onRoomState(payload: LobbyState) {
      setLobby(payload);
    }
    function onGameState(payload: ClientGameState) {
      setGame(payload);
    }
    function onGameError(payload: { message: string }) {
      pushToast(payload.message);
    }
    function seatLabel(seat: number): string {
      return (
        lobbyRef.current?.seats.find((s) => s.seat === seat)?.displayName ??
        `Seat ${seat + 1}`
      );
    }
    function onPlayerDisconnected(payload: { seat: number }) {
      pushToast(`${seatLabel(payload.seat)} disconnected`);
    }
    function onPlayerReconnected(payload: { seat: number }) {
      pushToast(`${seatLabel(payload.seat)} reconnected`);
    }

    socket.on("room:state", onRoomState);
    socket.on("game:state", onGameState);
    socket.on("game:error", onGameError);
    socket.on("player:disconnected", onPlayerDisconnected);
    socket.on("player:reconnected", onPlayerReconnected);

    return () => {
      socket.off("room:state", onRoomState);
      socket.off("game:state", onGameState);
      socket.off("game:error", onGameError);
      socket.off("player:disconnected", onPlayerDisconnected);
      socket.off("player:reconnected", onPlayerReconnected);
    };
  }, [socket, pushToast]);

  function handleStart() {
    setStarting(true);
    setStartError(null);
    socket.emit("room:start", { roomCode }, (response) => {
      setStarting(false);
      if ("error" in response) {
        setStartError(response.error);
      }
    });
  }

  function handleLeave() {
    socket.emit("room:leave", { roomCode }, () => {
      // Navigate regardless of the ack outcome — even if the server call
      // fails (e.g. we were already disconnected), there's nothing useful
      // left to do in this room from the client's perspective.
      clearIdentity(roomCode);
      router.push("/");
    });
  }

  return (
    <div className="flex flex-1 flex-col items-center gap-8 bg-oxblood px-3 py-8 sm:px-6 sm:py-12">
      {!connected ? (
        <p className="text-cream-dim">Connecting to game server…</p>
      ) : mySeat === null ? (
        <JoinGate
          roomCode={roomCode}
          defaultName={getStoredIdentity(roomCode)?.displayName ?? ""}
          joining={joining}
          error={joinError}
          onJoin={(name) => joinRoom(name)}
        />
      ) : !lobby ? (
        <p className="text-cream-dim">Loading room…</p>
      ) : (
        <>
          <div className="flex w-full max-w-4xl items-center justify-between">
            <button
              type="button"
              onClick={handleLeave}
              className="text-sm text-cream-dim hover:text-cream"
            >
              ← Leave room
            </button>
            <HowToPlay />
          </div>
          {lobby.phase === "lobby" ? (
            <>
              <RoomCodeShare roomCode={roomCode} />
              <LobbyView
                socket={socket}
                roomCode={roomCode}
                lobby={lobby}
                mySeat={mySeat}
                onStart={handleStart}
                starting={starting}
                startError={startError}
              />
            </>
          ) : game ? (
            <GameTable
              socket={socket}
              roomCode={roomCode}
              lobby={lobby}
              game={game}
              mySeat={mySeat}
            />
          ) : (
            <p className="text-cream-dim">Loading game…</p>
          )}
          <ChatPanel socket={socket} roomCode={roomCode} mySeat={mySeat} />
        </>
      )}
      <ToastStack toasts={toasts} />
    </div>
  );
}

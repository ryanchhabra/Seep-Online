const STORAGE_PREFIX = "seep:room:";

export interface StoredRoomIdentity {
  displayName: string;
  reconnectToken: string;
}

export function getStoredIdentity(roomCode: string): StoredRoomIdentity | null {
  if (typeof window === "undefined") return null;

  const raw = window.localStorage.getItem(STORAGE_PREFIX + roomCode);
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      "displayName" in parsed &&
      "reconnectToken" in parsed &&
      typeof parsed.displayName === "string" &&
      typeof parsed.reconnectToken === "string"
    ) {
      return {
        displayName: parsed.displayName,
        reconnectToken: parsed.reconnectToken,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function storeIdentity(
  roomCode: string,
  identity: StoredRoomIdentity,
): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    STORAGE_PREFIX + roomCode,
    JSON.stringify(identity),
  );
}

export function clearIdentity(roomCode: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_PREFIX + roomCode);
}

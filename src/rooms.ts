import type { ArcadeRoom } from './types';

const CLIENT_ID_SESSION_KEY = 'snk-arcade-web:client-id:v1';

export function getSessionClientId(): string {
  try {
    const existing = sessionStorage.getItem(CLIENT_ID_SESSION_KEY);
    if (existing) return existing;
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const created = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(CLIENT_ID_SESSION_KEY, created);
    return created;
  } catch {
    return `c_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export interface RoomActionResult {
  ok: boolean;
  status: number;
  room?: ArcadeRoom;
  hostToken?: string;
  mySeat?: number;
  isHost?: boolean;
  dissolved?: boolean;
  error?: string;
  code?: string;
}

export async function listRooms(gameSlug: string): Promise<ArcadeRoom[]> {
  try {
    const url = `/api/rooms?game=${encodeURIComponent(gameSlug)}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms?: ArcadeRoom[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch {
    return [];
  }
}

export async function createRoom(params: {
  gameSlug: string;
  gameTitle: string;
  maxPlayers: number;
  clientId: string;
  password?: string;
}): Promise<RoomActionResult> {
  try {
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as RoomActionResult;
    return { ...data, ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0, error: '网络连接异常，请稍后再试' };
  }
}

export async function fetchRoomState(
  roomId: string,
  clientId: string,
  hostToken?: string
): Promise<RoomActionResult> {
  try {
    const url = new URL(`/api/rooms/${encodeURIComponent(roomId)}`, window.location.origin);
    url.searchParams.set('clientId', clientId);
    if (hostToken) {
      url.searchParams.set('hostToken', hostToken);
    }
    const res = await fetch(url.toString(), { cache: 'no-store' });
    const data = (await res.json()) as RoomActionResult;
    return { ...data, ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0, error: '网络连接异常' };
  }
}

export async function joinRoom(
  roomId: string,
  clientId: string,
  password = ''
): Promise<RoomActionResult> {
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'join', clientId, password }),
    });
    const data = (await res.json()) as RoomActionResult;
    return { ...data, ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0, error: '网络连接异常，请稍后再试' };
  }
}

export async function updateRoom(
  roomId: string,
  hostToken: string,
  patch: {
    password?: string;
    status?: 'waiting' | 'playing';
    cloudRoomId?: string;
    nodeId?: string;
  }
): Promise<RoomActionResult> {
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', hostToken, ...patch }),
    });
    const data = (await res.json()) as RoomActionResult;
    return { ...data, ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0, error: '网络连接异常，请稍后再试' };
  }
}

export async function leaveRoom(
  roomId: string,
  clientId: string,
  hostToken?: string
): Promise<RoomActionResult> {
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'leave', clientId, hostToken }),
      keepalive: true,
    });
    const data = (await res.json()) as RoomActionResult;
    return { ...data, ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export function leaveRoomBeacon(roomId: string, clientId: string, hostToken?: string): void {
  const payload = JSON.stringify({ action: 'leave', clientId, hostToken });
  const url = `/api/rooms/${encodeURIComponent(roomId)}`;
  if (typeof navigator.sendBeacon === 'function') {
    const blob = new Blob([payload], { type: 'application/json' });
    navigator.sendBeacon(url, blob);
  } else {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }
}

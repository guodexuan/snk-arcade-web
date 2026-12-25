import type { AcceleratorNode, ArcadeRoom } from './types';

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

export async function fetchOnlineNodes(): Promise<AcceleratorNode[]> {
  try {
    const res = await fetch('/api/nodes', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = (await res.json()) as { nodes?: AcceleratorNode[] };
    return Array.isArray(data.nodes) ? data.nodes : [];
  } catch {
    return [];
  }
}

async function probeNodeRttMs(probeUrl: string): Promise<number> {
  if (!probeUrl) return 9999;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1400);
  const start = performance.now();
  try {
    await fetch(probeUrl, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    return Math.round(performance.now() - start);
  } catch {
    return 9999;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function pickFastestNode(
  gameId: string,
  preferredNodeId = ''
): Promise<AcceleratorNode | null> {
  const nodes = await fetchOnlineNodes();
  if (nodes.length === 0) return null;

  if (preferredNodeId) {
    const pinned = nodes.find((n) => n.id === preferredNodeId);
    if (pinned) return pinned;
  }

  const normGame = gameId.trim().toLowerCase().replace(/\.zip$/i, '');
  const matching = nodes.filter((n) => {
    if (n.activeRooms >= n.capacity) return false;
    if (!Array.isArray(n.games) || n.games.length === 0) return true;
    return n.games.some((g) => g.toLowerCase().replace(/\.zip$/i, '') === normGame);
  });

  const pool = matching.length > 0 ? matching : nodes;
  if (pool.length === 1) return pool[0];

  const scored = await Promise.all(
    pool.map(async (node) => ({
      node,
      rtt: await probeNodeRttMs(node.probeUrl),
    }))
  );
  scored.sort((a, b) => a.rtt - b.rtt);
  return scored[0]?.node || pool[0];
}

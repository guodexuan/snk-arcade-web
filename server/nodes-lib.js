export const NODE_ONLINE_TTL_MS = 75_000;

export const DEFAULT_NODE_WS_URL = 'https://snk-live.ryin.vip/ws';
export const DEFAULT_NODE_PROBE_URL = 'https://snk-live.ryin.vip/';

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function verifyBearerToken(request, expectedToken) {
  if (!expectedToken) return false;
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const provided = auth.slice(7).trim();
  return constantTimeEqual(provided, expectedToken);
}

export function sanitizeNodeId(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return clean.slice(0, 40);
}

export function normalizeHttpsUrl(raw, fallbackPath = '') {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:') return '';
    if (fallbackPath && (!u.pathname || u.pathname === '/')) {
      u.pathname = fallbackPath;
    }
    return u.toString();
  } catch {
    return '';
  }
}

export function safeJsonParse(raw, fallback) {
  try {
    const parsed = JSON.parse(raw || '');
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function serializePublicNode(row) {
  return {
    id: row.id,
    name: row.name,
    region: row.region || '',
    probeUrl: row.probe_url || '',
    iceServers: safeJsonParse(row.ice_json, []),
    games: safeJsonParse(row.games_json, []),
    capacity: Number(row.capacity) || 8,
    activeRooms: Number(row.active_rooms) || 0,
    lastSeen: Number(row.last_seen) || 0,
  };
}

export function getDefaultPublicNode() {
  return {
    id: 'default',
    name: '大阪主节点',
    region: 'JP-OSA',
    probeUrl: DEFAULT_NODE_PROBE_URL,
    iceServers: [],
    games: [],
    capacity: 12,
    activeRooms: 0,
    lastSeen: Date.now(),
  };
}

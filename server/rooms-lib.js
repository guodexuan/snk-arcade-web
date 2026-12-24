export const WAITING_TTL_MS = 45_000;
export const PLAYING_TTL_MS = 180_000;
export const MEMBER_TTL_MS = 22_000;

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function randomId(len = 8) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function randomRoomCode() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(1000 + (buf[0] % 9000));
}

export function randomHexToken(byteLen = 16) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function parseMembers(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (m) => m && typeof m.clientId === 'string' && typeof m.seat === 'number'
      );
    }
  } catch {
    // Ignore invalid JSON
  }
  return [];
}

export function pruneMembers(members, hostId, now) {
  return members.filter(
    (m) => m.clientId === hostId || now - (Number(m.lastSeen) || 0) <= MEMBER_TTL_MS
  );
}

export async function pruneExpiredRooms(db, now) {
  await db
    .prepare(
      `DELETE FROM rooms
       WHERE (status = 'waiting' AND updated_at < ?)
          OR (status != 'waiting' AND updated_at < ?)`
    )
    .bind(now - WAITING_TTL_MS, now - PLAYING_TTL_MS)
    .run();
}

export function serializeRoom(row, members, includeSecret = false) {
  const sorted = [...members].sort((a, b) => a.seat - b.seat);
  const payload = {
    id: row.id,
    code: row.code,
    gameSlug: row.game_slug,
    gameTitle: row.game_title,
    maxPlayers: Number(row.max_players) || 2,
    playerCount: sorted.length,
    hasPassword: Boolean(row.password),
    status: row.status === 'playing' ? 'playing' : 'waiting',
    cloudRoomId: row.cloud_room_id || '',
    nodeId: row.node_id || '',
    members: sorted.map((m) => ({
      seat: m.seat,
      label: m.label || `${m.seat + 1}P 玩家`,
      isHost: m.clientId === row.host_id,
    })),
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0,
  };
  if (includeSecret) {
    payload.password = row.password || '';
  }
  return payload;
}

export function validatePin(input) {
  if (input === '' || input === null || input === undefined) {
    return { ok: true, value: '' };
  }
  const str = String(input).trim();
  if (str === '') {
    return { ok: true, value: '' };
  }
  if (!/^\d{4}$/.test(str)) {
    return { ok: false, error: '密码必须是 4 位数字（0000-9999）' };
  }
  return { ok: true, value: str };
}

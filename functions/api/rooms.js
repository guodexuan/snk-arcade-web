import {
  jsonResponse,
  parseMembers,
  pruneExpiredRooms,
  pruneMembers,
  randomHexToken,
  randomId,
  randomRoomCode,
  serializeRoom,
  validatePin,
} from '../../server/rooms-lib.js';

export async function onRequestGet(context) {
  const db = context.env.ROOMS_DB;
  if (!db) {
    return jsonResponse({ rooms: [] }, 200);
  }

  const now = Date.now();
  await pruneExpiredRooms(db, now);

  const url = new URL(context.request.url);
  const gameSlug = (url.searchParams.get('game') || '').trim();

  const stmt = gameSlug
    ? db
        .prepare(
          `SELECT * FROM rooms
           WHERE game_slug = ?
           ORDER BY created_at DESC
           LIMIT 40`
        )
        .bind(gameSlug)
    : db
        .prepare(
          `SELECT * FROM rooms
           ORDER BY created_at DESC
           LIMIT 60`
        );

  const { results } = await stmt.all();
  const rooms = (results || []).map((row) => {
    const members = pruneMembers(parseMembers(row.members_json), row.host_id, now);
    return serializeRoom(row, members, false);
  });

  return jsonResponse({ rooms });
}

export async function onRequestPost(context) {
  const db = context.env.ROOMS_DB;
  if (!db) {
    return jsonResponse({ error: '房间服务未初始化' }, 503);
  }

  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: '请求格式错误' }, 400);
  }

  const gameSlug = String(body?.gameSlug || '').trim();
  const gameTitle = String(body?.gameTitle || '').trim() || gameSlug;
  const clientId = String(body?.clientId || '').trim();
  const maxPlayers = Math.max(2, Math.min(4, Number(body?.maxPlayers) || 2));
  const pinCheck = validatePin(body?.password ?? '');

  if (!gameSlug || !clientId) {
    return jsonResponse({ error: '缺少必要参数' }, 400);
  }
  if (!pinCheck.ok) {
    return jsonResponse({ error: pinCheck.error }, 400);
  }

  const now = Date.now();
  await pruneExpiredRooms(db, now);

  // Close any stale waiting room previously hosted by this same client
  await db
    .prepare(`DELETE FROM rooms WHERE host_id = ? AND status = 'waiting'`)
    .bind(clientId)
    .run();

  const id = randomId(8);
  const code = randomRoomCode();
  const hostToken = randomHexToken(16);
  const members = [
    {
      clientId,
      seat: 0,
      label: '房主',
      joinedAt: now,
      lastSeen: now,
    },
  ];

  await db
    .prepare(
      `INSERT INTO rooms
        (id, code, game_slug, game_title, host_id, host_token, password, max_players, status, cloud_room_id, node_id, members_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'waiting', '', '', ?, ?, ?)`
    )
    .bind(
      id,
      code,
      gameSlug,
      gameTitle,
      clientId,
      hostToken,
      pinCheck.value,
      maxPlayers,
      JSON.stringify(members),
      now,
      now
    )
    .run();

  const row = {
    id,
    code,
    game_slug: gameSlug,
    game_title: gameTitle,
    host_id: clientId,
    host_token: hostToken,
    password: pinCheck.value,
    max_players: maxPlayers,
    status: 'waiting',
    cloud_room_id: '',
    node_id: '',
    created_at: now,
    updated_at: now,
  };

  return jsonResponse(
    {
      room: serializeRoom(row, members, true),
      hostToken,
      mySeat: 0,
      isHost: true,
    },
    201
  );
}

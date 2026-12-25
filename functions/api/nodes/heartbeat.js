import {
  jsonResponse,
  normalizeHttpsUrl,
  sanitizeNodeId,
  serializePublicNode,
  verifyBearerToken,
} from '../../../server/nodes-lib.js';

export async function onRequestPost(context) {
  const expectedToken = context.env.NODE_TOKEN || '';
  if (!verifyBearerToken(context.request, expectedToken)) {
    return jsonResponse({ error: 'Unauthorized node token' }, 401);
  }

  const db = context.env.ROOMS_DB;
  if (!db) {
    return jsonResponse({ error: 'Database binding missing' }, 503);
  }

  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }

  const id = sanitizeNodeId(body?.id);
  const name = String(body?.name || id).trim().slice(0, 48);
  const region = String(body?.region || '').trim().slice(0, 24);
  const wsUrl = normalizeHttpsUrl(body?.wsUrl, '/ws');
  const probeUrl = normalizeHttpsUrl(body?.probeUrl || (wsUrl ? new URL(wsUrl).origin + '/' : ''));

  if (!id || !wsUrl) {
    return jsonResponse({ error: 'Missing valid id or https wsUrl' }, 400);
  }

  const capacity = Math.max(1, Math.min(64, Number(body?.capacity) || 8));
  const activeRooms = Math.max(0, Math.min(64, Number(body?.activeRooms) || 0));
  const games = Array.isArray(body?.games)
    ? body.games
        .map((g) => String(g || '').trim().replace(/\.zip$/i, ''))
        .filter(Boolean)
        .slice(0, 200)
    : [];
  const iceServers = Array.isArray(body?.iceServers) ? body.iceServers.slice(0, 8) : [];

  const now = Date.now();

  await db
    .prepare(
      `INSERT INTO nodes
        (id, name, region, ws_url, probe_url, ice_json, games_json, capacity, active_rooms, last_seen, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        region = excluded.region,
        ws_url = excluded.ws_url,
        probe_url = excluded.probe_url,
        ice_json = excluded.ice_json,
        games_json = excluded.games_json,
        capacity = excluded.capacity,
        active_rooms = excluded.active_rooms,
        last_seen = excluded.last_seen`
    )
    .bind(
      id,
      name,
      region,
      wsUrl,
      probeUrl,
      JSON.stringify(iceServers),
      JSON.stringify(games),
      capacity,
      activeRooms,
      now,
      now
    )
    .run();

  return jsonResponse({
    ok: true,
    node: serializePublicNode({
      id,
      name,
      region,
      probe_url: probeUrl,
      ice_json: JSON.stringify(iceServers),
      games_json: JSON.stringify(games),
      capacity,
      active_rooms: activeRooms,
      last_seen: now,
    }),
  });
}

export async function onRequestDelete(context) {
  const expectedToken = context.env.NODE_TOKEN || '';
  if (!verifyBearerToken(context.request, expectedToken)) {
    return jsonResponse({ error: 'Unauthorized node token' }, 401);
  }

  const db = context.env.ROOMS_DB;
  if (!db) {
    return jsonResponse({ error: 'Database binding missing' }, 503);
  }

  const url = new URL(context.request.url);
  const id = sanitizeNodeId(url.searchParams.get('id'));
  if (!id) {
    return jsonResponse({ error: 'Missing node id' }, 400);
  }

  await db.prepare('DELETE FROM nodes WHERE id = ?').bind(id).run();
  return jsonResponse({ ok: true, removed: id });
}

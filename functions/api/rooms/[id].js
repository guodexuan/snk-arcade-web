import {
  jsonResponse,
  parseMembers,
  pruneExpiredRooms,
  pruneMembers,
  serializeRoom,
  validatePin,
} from '../../../server/rooms-lib.js';

export async function onRequestGet(context) {
  const db = context.env.ROOMS_DB;
  if (!db) {
    return jsonResponse({ error: '房间服务未初始化' }, 503);
  }

  const roomId = String(context.params.id || '').trim();
  if (!roomId) {
    return jsonResponse({ error: '房间不存在' }, 404);
  }

  const now = Date.now();
  await pruneExpiredRooms(db, now);

  const row = await db.prepare('SELECT * FROM rooms WHERE id = ?').bind(roomId).first();
  if (!row) {
    return jsonResponse({ error: '房间已解散或已过期', code: 'ROOM_NOT_FOUND' }, 404);
  }

  const url = new URL(context.request.url);
  const clientId = (url.searchParams.get('clientId') || '').trim();
  const hostToken = (url.searchParams.get('hostToken') || '').trim();
  const isHost = Boolean(hostToken && hostToken === row.host_token);

  let members = pruneMembers(parseMembers(row.members_json), row.host_id, now);
  let dirty = members.length !== parseMembers(row.members_json).length;
  let mySeat = -1;

  if (clientId) {
    const existing = members.find((m) => m.clientId === clientId);
    if (existing) {
      existing.lastSeen = now;
      mySeat = existing.seat;
      dirty = true;
    }
  }

  if (dirty || isHost) {
    const nextUpdated = isHost || mySeat >= 0 ? now : Number(row.updated_at) || now;
    await db
      .prepare('UPDATE rooms SET members_json = ?, updated_at = ? WHERE id = ?')
      .bind(JSON.stringify(members), nextUpdated, roomId)
      .run();
    row.updated_at = nextUpdated;
  }

  return jsonResponse({
    room: serializeRoom(row, members, isHost),
    mySeat,
    isHost,
  });
}

export async function onRequestPost(context) {
  const db = context.env.ROOMS_DB;
  if (!db) {
    return jsonResponse({ error: '房间服务未初始化' }, 503);
  }

  const roomId = String(context.params.id || '').trim();
  if (!roomId) {
    return jsonResponse({ error: '房间不存在' }, 404);
  }

  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: '请求格式错误' }, 400);
  }

  const action = String(body?.action || '').trim();
  const clientId = String(body?.clientId || '').trim();
  const hostToken = String(body?.hostToken || '').trim();

  const now = Date.now();
  await pruneExpiredRooms(db, now);

  const row = await db.prepare('SELECT * FROM rooms WHERE id = ?').bind(roomId).first();
  if (!row) {
    return jsonResponse({ error: '房间已解散或已过期', code: 'ROOM_NOT_FOUND' }, 404);
  }

  const isHost = Boolean(hostToken && hostToken === row.host_token);
  let members = pruneMembers(parseMembers(row.members_json), row.host_id, now);

  if (action === 'join') {
    if (!clientId) {
      return jsonResponse({ error: '缺少玩家标识' }, 400);
    }

    const existing = members.find((m) => m.clientId === clientId);
    if (existing) {
      existing.lastSeen = now;
      await db
        .prepare('UPDATE rooms SET members_json = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(members), now, roomId)
        .run();
      return jsonResponse({
        room: serializeRoom(row, members, isHost),
        mySeat: existing.seat,
        isHost,
      });
    }

    if (row.password && String(body?.password || '').trim() !== row.password) {
      return jsonResponse(
        { error: '密码错误，请输入正确的 4 位数字密码', code: 'WRONG_PASSWORD' },
        403
      );
    }

    const maxPlayers = Number(row.max_players) || 2;
    const usedSeats = new Set(members.map((m) => m.seat));
    let freeSeat = -1;
    for (let s = 0; s < maxPlayers; s += 1) {
      if (!usedSeats.has(s)) {
        freeSeat = s;
        break;
      }
    }

    if (freeSeat < 0) {
      return jsonResponse({ error: '房间人数已满', code: 'ROOM_FULL' }, 409);
    }

    members.push({
      clientId,
      seat: freeSeat,
      label: `玩家 ${freeSeat + 1}P`,
      joinedAt: now,
      lastSeen: now,
    });

    await db
      .prepare('UPDATE rooms SET members_json = ?, updated_at = ? WHERE id = ?')
      .bind(JSON.stringify(members), now, roomId)
      .run();

    return jsonResponse({
      room: serializeRoom(row, members, isHost),
      mySeat: freeSeat,
      isHost,
    });
  }

  if (action === 'update') {
    if (!isHost) {
      return jsonResponse({ error: '仅房主可修改房间设置' }, 403);
    }

    let nextPassword = row.password || '';
    if (Object.prototype.hasOwnProperty.call(body, 'password')) {
      const pinCheck = validatePin(body.password);
      if (!pinCheck.ok) {
        return jsonResponse({ error: pinCheck.error }, 400);
      }
      nextPassword = pinCheck.value;
    }

    const nextStatus =
      body.status === 'playing' || body.status === 'waiting' ? body.status : row.status;
    const nextCloudRoomId =
      typeof body.cloudRoomId === 'string' ? body.cloudRoomId.trim() : row.cloud_room_id || '';
    const nextNodeId =
      typeof body.nodeId === 'string' ? body.nodeId.trim() : row.node_id || '';

    const hostMember = members.find((m) => m.clientId === row.host_id);
    if (hostMember) {
      hostMember.lastSeen = now;
    }

    await db
      .prepare(
        `UPDATE rooms
         SET password = ?, status = ?, cloud_room_id = ?, node_id = ?, members_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(
        nextPassword,
        nextStatus,
        nextCloudRoomId,
        nextNodeId,
        JSON.stringify(members),
        now,
        roomId
      )
      .run();

    row.password = nextPassword;
    row.status = nextStatus;
    row.cloud_room_id = nextCloudRoomId;
    row.node_id = nextNodeId;
    row.updated_at = now;

    return jsonResponse({
      room: serializeRoom(row, members, true),
      mySeat: 0,
      isHost: true,
    });
  }

  if (action === 'leave') {
    if (isHost || (clientId && clientId === row.host_id)) {
      await db.prepare('DELETE FROM rooms WHERE id = ?').bind(roomId).run();
      return jsonResponse({ ok: true, dissolved: true });
    }

    members = members.filter((m) => m.clientId !== clientId);
    await db
      .prepare('UPDATE rooms SET members_json = ?, updated_at = ? WHERE id = ?')
      .bind(JSON.stringify(members), now, roomId)
      .run();

    return jsonResponse({
      ok: true,
      dissolved: false,
      room: serializeRoom(row, members, false),
    });
  }

  if (action === 'heartbeat') {
    const member = members.find((m) => m.clientId === clientId);
    if (member) {
      member.lastSeen = now;
      await db
        .prepare('UPDATE rooms SET members_json = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(members), now, roomId)
        .run();
    }
    return jsonResponse({
      room: serializeRoom(row, members, isHost),
      mySeat: member ? member.seat : -1,
      isHost,
    });
  }

  return jsonResponse({ error: '不支持的操作' }, 400);
}

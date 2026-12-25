import {
  DEFAULT_NODE_WS_URL,
  NODE_ONLINE_TTL_MS,
  normalizeHttpsUrl,
  sanitizeNodeId,
} from '../server/nodes-lib.js';

/**
 * Cloudflare Pages Function: Same-origin WebSocket signaling bridge for CloudRetro.
 *
 * Supports automatic routing to registered accelerator nodes via ?node=<nodeId>
 * (verified against D1 `nodes` table so arbitrary SSRF URLs are never accepted).
 * Only tiny JSON signaling packets traverse this function; all 60fps WebRTC media
 * flows directly between players and the selected node.
 */
export async function onRequest(context) {
  const { request, env } = context;
  const upgradeHeader = request.headers.get('Upgrade');
  if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  const incomingUrl = new URL(request.url);
  const requestedNodeId = sanitizeNodeId(incomingUrl.searchParams.get('node'));

  let targetWsBase = DEFAULT_NODE_WS_URL;
  if (requestedNodeId && requestedNodeId !== 'default' && env.ROOMS_DB) {
    try {
      const row = await env.ROOMS_DB.prepare(
        'SELECT ws_url FROM nodes WHERE id = ? AND last_seen >= ?'
      )
        .bind(requestedNodeId, Date.now() - NODE_ONLINE_TTL_MS)
        .first();
      const safeUrl = normalizeHttpsUrl(row?.ws_url, '/ws');
      if (safeUrl) {
        targetWsBase = safeUrl;
      }
    } catch {
      // Fall back cleanly to default node on DB error
    }
  }

  const upstreamUrl = new URL(targetWsBase);
  for (const [key, value] of incomingUrl.searchParams.entries()) {
    if (key === 'node') continue;
    upstreamUrl.searchParams.set(key, value);
  }

  const headers = new Headers();
  headers.set('Upgrade', 'websocket');
  headers.set('Origin', upstreamUrl.origin);
  const proto = request.headers.get('Sec-WebSocket-Protocol');
  if (proto) {
    headers.set('Sec-WebSocket-Protocol', proto);
  }

  const upstreamResp = await fetch(upstreamUrl.toString(), {
    method: 'GET',
    headers,
  });

  if (upstreamResp.status !== 101 || !upstreamResp.webSocket) {
    return new Response(`Upstream WebSocket failed (${upstreamResp.status})`, {
      status: 502,
    });
  }

  const serverSocket = upstreamResp.webSocket;
  const pair = new WebSocketPair();
  const [clientSocket, workerSocket] = Object.values(pair);

  serverSocket.accept();
  workerSocket.accept();

  workerSocket.addEventListener('message', (event) => {
    try {
      serverSocket.send(event.data);
    } catch {
      // Ignore closed upstream socket.
    }
  });

  serverSocket.addEventListener('message', (event) => {
    try {
      workerSocket.send(event.data);
    } catch {
      // Ignore closed client socket.
    }
  });

  workerSocket.addEventListener('close', (event) => {
    try {
      serverSocket.close(event.code || 1000, event.reason || '');
    } catch {
      // Ignore close errors.
    }
  });

  serverSocket.addEventListener('close', (event) => {
    try {
      workerSocket.close(event.code || 1000, event.reason || '');
    } catch {
      // Ignore close errors.
    }
  });

  workerSocket.addEventListener('error', () => {
    try {
      serverSocket.close(1011, 'client error');
    } catch {
      // Ignore.
    }
  });

  serverSocket.addEventListener('error', () => {
    try {
      workerSocket.close(1011, 'upstream error');
    } catch {
      // Ignore.
    }
  });

  return new Response(null, {
    status: 101,
    webSocket: clientSocket,
  });
}

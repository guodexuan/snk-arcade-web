/**
 * Cloudflare Pages Function: Same-origin WebSocket signaling bridge for CloudRetro.
 *
 * Only tiny JSON signaling packets (SDP/ICE/room creation) traverse this function;
 * all 60fps WebRTC video/audio and RetroPad inputs travel directly between the
 * players' browsers and the CloudRetro VPS / TURN server.
 */
export async function onRequest(context) {
  const { request } = context;
  const upgradeHeader = request.headers.get('Upgrade');
  if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  const incomingUrl = new URL(request.url);
  const upstreamUrl = new URL('https://snk-live.ryin.vip/ws');
  for (const [key, value] of incomingUrl.searchParams.entries()) {
    upstreamUrl.searchParams.set(key, value);
  }

  const headers = new Headers();
  headers.set('Upgrade', 'websocket');
  headers.set('Origin', 'https://snk-live.ryin.vip');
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

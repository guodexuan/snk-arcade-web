import {
  NODE_ONLINE_TTL_MS,
  getDefaultPublicNode,
  jsonResponse,
  serializePublicNode,
} from '../../server/nodes-lib.js';

export async function onRequestGet(context) {
  const db = context.env.ROOMS_DB;
  const now = Date.now();
  const nodes = [];

  if (db) {
    try {
      const { results } = await db
        .prepare(
          `SELECT * FROM nodes
           WHERE last_seen >= ?
           ORDER BY active_rooms ASC, last_seen DESC
           LIMIT 32`
        )
        .bind(now - NODE_ONLINE_TTL_MS)
        .all();

      for (const row of results || []) {
        nodes.push(serializePublicNode(row));
      }
    } catch {
      // Fall back gracefully to primary default node if table isn't ready
    }
  }

  if (!nodes.some((n) => n.id === 'default')) {
    nodes.push(getDefaultPublicNode());
  }

  return jsonResponse({ nodes });
}

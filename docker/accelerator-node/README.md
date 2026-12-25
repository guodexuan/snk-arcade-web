# NEO·HALL 加速节点一键部署指南（Docker Compose + NODE_TOKEN）

在任意一台新 VPS（如香港 CN2 / 国内 BGP / 新加坡 / 东京）上部署后，节点会自动携带 `NODE_TOKEN` 向 `https://snk.ryin.vip/api/nodes/heartbeat` 上报在线状态与本地游戏清单；玩家建房开打时会自动测速挑选延迟最低的在线节点，无需任何手动切换。

## 部署步骤（3 分钟完成）

1. **准备目录与环境变量**
   ```bash
   cp .env.example .env
   mkdir -p roms/mame cores saves
   ```
   编辑 `.env`：填入 `NODE_TOKEN`、`NODE_ID`（每台节点唯一）、`NODE_NAME`、`NODE_PUBLIC_IP`、`NODE_WS_URL`。

2. **放入自备的 FBNeo ROM 与 BIOS**
   将游戏 `.zip` 以及 `neogeo.zip`、`pgm.zip` 放入 `./roms/mame/`。`node-agent` 会自动扫描并上报该节点支持的游戏。

3. **配置 Nginx / Caddy 反代并放行防火墙**
   - 防火墙放行 `TCP 443`（HTTPS WebSocket 反代到 `127.0.0.1:18920`）和 **`UDP 8443`**（WebRTC 画面与按键直连）。
   - 如果同时启动本地 TURN（`--profile turn`），额外放行 `TCP/UDP 3478` 与 `UDP 49152-49300`。

4. **一键启动**
   ```bash
   chmod +x node-agent.sh
   docker compose up -d --build
   docker compose logs -f node-agent
   ```
   看到 `[node-agent] OK` 即表示已上线；此时访问 `https://snk.ryin.vip/api/nodes` 就能看到该加速节点。停机时执行 `docker compose down` 会自动注销节点。

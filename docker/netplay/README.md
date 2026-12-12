# EmulatorJS WebRTC Netplay + Coturn 轻量联机后端

本套服务仅负责房间信令与 WebRTC NAT 穿透中继，游戏画面仍在玩家浏览器本地以 WebAssembly 60 帧运行，占用极低（约 100MB 内存即可稳定运行）。

## 1. 准备 TURN 配置

```bash
cp turnserver.conf.example turnserver.conf
# 修改 external-ip、realm 与 user=账号:密码
```

防火墙放行：
- `TCP 443`（Nginx 反代到 `127.0.0.1:3000`）
- `TCP/UDP 3478`（STUN / TURN）
- `UDP 49152-49300`（TURN 媒体中继端口段）

## 2. 启动容器

```bash
docker compose up -d --build
```

## 3. 配置到前端 `public/config.json`

```json
{
  "netplayServerUrl": "https://netplay.your-domain.com",
  "iceServers": [
    { "urls": "stun:stun.cloudflare.com:3478" },
    {
      "urls": "turn:turn.your-domain.com:3478",
      "username": "arcade",
      "credential": "你的密码"
    }
  ]
}
```

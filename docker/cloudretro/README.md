# CloudRetro 零不同步联机服务端（VPS Docker 部署）

CloudRetro 在 VPS 上直接运行原生 C++ `fbneo_libretro` 核心，通过 WebRTC 将 60 帧画面低延迟推送给房间内的 1P 至 4P，并实时接收所有玩家的键盘或手柄输入。

- 绝对零不同步（所有玩家看到的是同一帧画面）
- 朋友点击分享链接即可秒进 2P / 3P / 4P，无需下载 ROM
- 手机（含 iOS Safari）与电脑浏览器均可流畅运行

## 1. 准备 ROM 与 BIOS

在本目录下创建 `roms/mame/`，放入你自己的 FBNeo ROM 压缩包和 BIOS：

```bash
mkdir -p roms/mame cores saves
# 示例：
# roms/mame/neogeo.zip
# roms/mame/pgm.zip
# roms/mame/kof97.zip
# roms/mame/kof98.zip
# roms/mame/mslugx.zip
# roms/mame/dino.zip
# roms/mame/kov.zip
```

## 2. 配置公网 IP 与防火墙

```bash
cp .env.example .env
# 编辑 .env，将 VPS_PUBLIC_IP 改为你的服务器公网 IP
```

在云服务商安全组 / 服务器防火墙放行：
- `TCP 443`（HTTPS 与 WebSocket 信令，经由 Nginx 转发到 `127.0.0.1:8000`）
- `UDP 8443`（WebRTC 媒体与按键低延迟通道）

## 3. 启动服务

```bash
docker compose up -d --build
docker compose logs -f cloudretro
```

## 4. 接入街机厅前端

将 Nginx 配好 HTTPS（参考同目录 `nginx.conf`）后，在仓库根目录的 `public/config.json` 中填入：

```json
{
  "cloudRetroUrl": "https://arcade-live.your-domain.com"
}
```

在街机厅首页将启动模式切到 **CloudRetro 零不同步**，点击任意游戏即可开房；房主复制房间链接发给朋友即可直接 2P/4P 联机。

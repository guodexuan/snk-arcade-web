# NEO·HALL 街机厅 (`snk-arcade-web`)

面向 **SNK Neo Geo**、**Capcom CPS** 与 **IGS PGM** 经典街机的网页街机厅项目，同时支持：

1. **Cloudflare Pages + R2 纯静态 60 帧运行**（基于 EmulatorJS `FBNeo` WebAssembly 核心，零服务器 CPU/带宽成本）
2. **CloudRetro 零不同步服务端联机**（`docker/cloudretro/`，VPS 原生运行 `fbneo_libretro` 并通过 WebRTC 推流给 1P–4P，分享链接即进房、手机电脑全兼容、绝不不同步）
3. **EmulatorJS WebRTC 轻量联机**（`docker/netplay/`，VPS 仅跑 Rust 信令与 `coturn` NAT 穿透）
4. **零配置本地 ROM 试玩**：无需搭 R2，直接拖拽本地 `.zip` 与 `neogeo.zip` / `pgm.zip` 进浏览器即可开打

> 版权说明：本仓库仅包含网页前端代码、预设清单与 Docker 编排配置，**不包含任何受版权保护的游戏 ROM 或 BIOS 文件**。

---

## 预设机台清单（18 款）

- **SNK Neo Geo MVS**（需 `neogeo.zip`）：拳皇 '97、拳皇 '98、拳皇 2002、合金弹头、合金弹头 X、合金弹头 3、真侍魂 2、侍魂 天草降临、月华剑士 2、饿狼 狼之印记、战国传承 3
- **Capcom CPS-1**（无需额外 BIOS）：恐龙快打、三国志 2 赤壁之战、圆桌骑士、名将、街头霸王 2 四大天王
- **IGS PGM**（需 `pgm.zip`）：三国战纪、西游释厄传

---

## 快速上手

### 1. 本地开发与试玩

```bash
npm install
npm run dev
```

浏览器打开 `http://localhost:5173`，把你的游戏 ROM（如 `kof97.zip` + `neogeo.zip`）拖入页面中的“本地 ROM 试玩”区域即可立刻以 60 帧试玩。

### 2. 校验并上传 ROM 到 Cloudflare R2

把你准备好的 FBNeo 版 ROM 和 BIOS 放进本地 `./roms` 目录后执行检查：

```bash
npm run check:roms -- ./roms
```

然后上传到你的 Cloudflare R2 存储桶：

1. 在 Cloudflare R2 创建一个存储桶（例如 `snk-arcade-roms`），绑定公开自定义域名（如 `https://roms.your-domain.com`）。
2. 在 R2 存储桶 Settings → CORS Policy 中填入 `scripts/r2-cors.json` 的规则（把域名替换成你的 Pages 域名）。
3. 使用 `rclone` 同步 ROM：
   ```bash
   chmod +x scripts/upload-r2.sh
   ./scripts/upload-r2.sh ./roms r2:snk-arcade-roms/roms
   ```

### 3. 一键部署前端到 Cloudflare Pages

1. 进入 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
2. 选择本仓库 `guodexuan/snk-arcade-web`：
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
3. 编辑 `public/config.json`（可参考 `public/config.example.json`），填入你的 `romBaseUrl`、`biosBaseUrl` 以及可选的联机服地址，推送到 `main` 后 CF Pages 自动重新构建上线。

> `public/_headers` 已内置 `Cross-Origin-Opener-Policy: same-origin` 与 `Cross-Origin-Embedder-Policy: credentialless`，自动开启 WebAssembly 多线程支持且不阻断跨域 R2/CDN 资源。

---

## 两种 VPS 联机后端（二选一或共存）

| 方案 | 目录 | 特点 |
| :--- | :--- | :--- |
| **CloudRetro 零不同步联机**（推荐格斗/双打） | [`docker/cloudretro/`](./docker/cloudretro/README.md) | VPS 原生运行 FBNeo + WebRTC 推流；分享房间链接朋友秒进 2P–4P，免下 ROM、绝对零不同步 |
| **EmulatorJS WebRTC 轻量联机** | [`docker/netplay/`](./docker/netplay/README.md) | 仅跑 Rust 信令 + Coturn 中继，几乎不占 VPS 内存与带宽，适合清版闯关合作 |

---

## 默认键位说明

- **方向键**：摇杆上下左右
- **Z / X / A / S**：街机 A / B / C / D 键（可在播放器底部齿轮菜单自由改键）
- **Shift**：投币（Coin）
- **Enter**：开始（Start）
- **手柄**：插入 Xbox / PlayStation / 街机摇杆后浏览器自动识别

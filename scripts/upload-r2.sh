#!/usr/bin/env bash
set -euo pipefail

# 使用 rclone 将本地 ROM / BIOS 批量同步到 Cloudflare R2
# 用法:
#   ./scripts/upload-r2.sh ./roms r2:snk-arcade-roms

SRC_DIR="${1:-./roms}"
R2_DEST="${2:-}"

if [[ -z "$R2_DEST" ]]; then
  echo "用法: $0 <本地ROM目录> <rclone远端路径，例如 r2:snk-arcade-roms/roms>"
  exit 1
fi

if ! command -v rclone >/dev/null 2>&1; then
  echo "未检测到 rclone，请先安装: https://rclone.org/install/"
  exit 1
fi

echo "正在同步 ${SRC_DIR} -> ${R2_DEST} ..."
rclone sync "${SRC_DIR}" "${R2_DEST}" \
  --include "*.zip" \
  --include "*.png" \
  --include "*.jpg" \
  --include "*.webp" \
  --transfers 8 \
  --progress

echo "同步完成。请确认 R2 存储桶已配置自定义域名并开启 scripts/r2-cors.json 中的 CORS 规则。"

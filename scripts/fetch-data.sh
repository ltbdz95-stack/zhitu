#!/usr/bin/env bash
# 从 cn-math-taxonomy 数据集仓库下载运行所需的 4 个 JSON 到 ./data/
# 数据不随本仓库提交；本地构建镜像、直接运行、CI 构建前都先执行本脚本。
# 可用 ZHITU_DATA_BASE 覆盖数据源地址（默认取 ltbdz95-stack/cn-math-taxonomy 的 main 分支）。
set -euo pipefail

cd "$(dirname "$0")/.."
BASE_URL="${ZHITU_DATA_BASE:-https://raw.githubusercontent.com/ltbdz95-stack/cn-math-taxonomy/main/data}"

mkdir -p data
for f in topics dependencies questions cn-curriculum-standards; do
  echo "下载 data/$f.json"
  curl -fsSL --retry 3 --retry-delay 2 -o "data/$f.json" "$BASE_URL/$f.json"
done

echo "数据就绪：$(du -sh data | cut -f1)"

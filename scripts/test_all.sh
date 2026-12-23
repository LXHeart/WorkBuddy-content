#!/usr/bin/env bash
# 一键运行仓库核心检查（不写宿主目录、不联网、不调用模型）。
#
# 用法:
#   bash scripts/test_all.sh            # 4 个 Python 套件 + 可移植性检查
#   bash scripts/test_all.sh --with-dsh # 额外运行 fused-android-team-dsh 的 Node 测试
#
# 说明: dsh 测试当前在干净副本上为 417 个用例（368 通过 / 22 失败 / 27 跳过），
# 失败集中在进程沙箱约束、验证-发布链路与配额/模型配置，尚未全部转绿；
# 详见 README 的“真实测试数据”与“完成度边界”。
set -u
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1
fail=0
run() {
  echo
  echo "==> $*"
  "$@" || { echo "[FAILED] $*"; fail=1; }
}

run python3 -B -m unittest discover -s 融合/fused-mp-tooling -p 'test_*.py'
run python3 -B -m unittest discover -s 融合/fused-team-console/tests -p 'test_*.py'
run python3 -B -m unittest discover -s 融合/fused-android-team/tooling -p 'test_*.py'
run python3 -B -m unittest discover -s 融合/fused-wx-miniprogram-team/tooling -p 'test_*.py'
run python3 -B scripts/check_portability.py

if [ "${1:-}" = "--with-dsh" ]; then
  if ! command -v node >/dev/null 2>&1; then
    echo "[SKIP] 未找到 node，跳过 dsh 测试"
  else
    echo
    echo "==> (cd 融合/fused-android-team-dsh/bundle && node --test test/*.test.mjs)"
    (cd 融合/fused-android-team-dsh/bundle && node --test test/*.test.mjs) || {
      echo "[FAILED] dsh node --test（当前存在已知失败项，见 README）"
      fail=1
    }
  fi
fi

echo
if [ "$fail" -eq 0 ]; then
  echo "ALL CHECKS PASSED"
else
  echo "SOME CHECKS FAILED"
fi
exit "$fail"

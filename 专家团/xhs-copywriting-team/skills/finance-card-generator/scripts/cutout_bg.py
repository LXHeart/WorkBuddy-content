#!/usr/bin/env python3
"""AI 插画背景抠除（透明化）工具

为什么需要：
  AI 生图即使指定 background=transparent，很多模型实际输出的是 **RGB 图 + 画上去的
  棋盘格图案**（而不是真正的 alpha 通道）。直接嵌入卡片会把棋盘格显示出来。

做法：
  从图像四边做 BFS 连通扩散，只清除「与边缘连通 且 低饱和高亮度（灰白）」的像素。
  用「边缘连通」而非全局色键，是为了保护主体内部的白色区域
  （如透镜高光、白色瓶身）——它们被粗描边包裹，BFS 进不去。

用法：
  python3 cutout_bg.py --dir <插画目录> [--raw-sub raw] [--lum-min 170] [--tol 18]

约定：
  原图备份到 <dir>/raw/（AI 原始输出，保留可追溯），
  透明版原地覆盖 <dir>/*.png，供渲染器 load_illust_ai() 使用。
"""
from __future__ import annotations

import argparse
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image


def trim_alpha(src: Path, dst: Path, pad_ratio: float = 0.03) -> tuple[int, int, int, int]:
    """裁掉全透明边缘，返回 (原宽, 原高, 新宽, 新高)。

    为什么需要：AI 生图的主体通常只占画面 55–60%，四周留大片空白。去背景后这些空白
    变成透明，但**尺寸仍在**——插画 contain 进卡片容器时会连同空白一起缩放，
    导致主题在卡片里显得很小。裁掉透明边后，主体在容器里能真正占满。

    pad_ratio：保留的内边距比例（相对主体长边），避免描边贴着画布边缘被裁到。
    """
    im = Image.open(src).convert("RGBA")
    w0, h0 = im.size
    bbox = im.getchannel("A").getbbox()
    if not bbox:
        return w0, h0, w0, h0
    pad = int(max(bbox[2] - bbox[0], bbox[3] - bbox[1]) * pad_ratio)
    left = max(0, bbox[0] - pad)
    top = max(0, bbox[1] - pad)
    right = min(w0, bbox[2] + pad)
    bottom = min(h0, bbox[3] + pad)
    im.crop((left, top, right, bottom)).save(dst)
    return w0, h0, right - left, bottom - top


def cutout(src: Path, dst: Path, tol: int, lum_min: int, global_keys: bool) -> tuple[int, float]:
    """返回 (被清掉的像素数, 占比)

    global_keys=False（默认）：只清除「与图像边缘连通」的灰白像素。
        安全，但清不掉被主体描边包围的封闭背景区（如瓶身内部、玻璃板内部）。
    global_keys=True：清除**所有**低饱和高亮像素，不论连通性。
        适用场景：插画将叠在**白色**卡片上——被清掉的主体内部白色会露出白卡的白，
        视觉上与原本一致，因此不会破坏画面；代价是失去「真透明」的通用性。
    """
    im = Image.open(src).convert("RGB")
    a = np.asarray(im).astype(np.int16)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    lum = (r + g + b) / 3.0
    # 灰白且低饱和 → 候选背景像素（棋盘格的亮格 #FFFFFF 与暗格 #E3E3E3/#CCCCCC 都覆盖）
    candidate = (sat <= tol) & (lum >= lum_min)

    if global_keys:
        bg = candidate
    else:
        h, w = candidate.shape
        visited = np.zeros((h, w), dtype=bool)
        dq: deque[tuple[int, int]] = deque()

        # 种子：四条边上的候选像素
        for x in range(w):
            for y in (0, h - 1):
                if candidate[y, x] and not visited[y, x]:
                    visited[y, x] = True
                    dq.append((y, x))
        for y in range(h):
            for x in (0, w - 1):
                if candidate[y, x] and not visited[y, x]:
                    visited[y, x] = True
                    dq.append((y, x))

        # BFS 扩散（4 邻域，被主体描边阻断）
        while dq:
            y, x = dq.popleft()
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and candidate[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    dq.append((ny, nx))
        bg = visited

    alpha = np.where(bg, 0, 255).astype(np.uint8)
    out = np.dstack([a.astype(np.uint8), alpha])
    Image.fromarray(out, "RGBA").save(dst)
    cleared = int(bg.sum())
    return cleared, cleared / (a.shape[0] * a.shape[1])


def main() -> int:
    ap = argparse.ArgumentParser(description="AI 插画背景抠除（棋盘格/纯色底 → 透明）")
    ap.add_argument("--dir", required=True, help="插画目录（含 AI 原始 PNG）")
    ap.add_argument("--raw-sub", default="raw", help="原图备份子目录名（默认 raw）")
    ap.add_argument("--tol", type=int, default=18, help="低饱和判定阈值（默认 18）")
    ap.add_argument("--lum-min", type=int, default=170, help="高亮度判定下限（默认 170）")
    ap.add_argument("--only", default="", help="只处理指定文件（不含扩展名），逗号分隔")
    ap.add_argument(
        "--trim", action="store_true",
        help="裁掉全透明边缘。AI 图主体常只占画面 55–60%%，四周留白会让卡片里的插画显小；"
             "裁剪后主体才能真正占满容器。建议与 --global-keys 同用。",
    )
    ap.add_argument(
        "--global-keys", action="store_true",
        help="清除所有灰白像素（不要求与边缘连通）。插画将叠在白色卡片上时使用——"
             "主体内部的白色会露出白卡的白，视觉一致；可清掉被描边包围的封闭背景区。",
    )
    args = ap.parse_args()

    d = Path(args.dir).expanduser().resolve()
    if not d.is_dir():
        sys.exit(f"[ERR] 目录不存在：{d}")
    raw = d / args.raw_sub
    if not raw.exists():
        raw.mkdir()

    only = {x.strip() for x in args.only.split(",") if x.strip()}
    files = sorted(p for p in d.glob("*.png") if p.is_file())
    if only:
        files = [p for p in files if p.stem in only]
    if not files:
        sys.exit(f"[ERR] 未找到待处理 PNG：{d}")

    for p in files:
        # 原图备份（已备份过则不覆盖，保证 raw 里恒为 AI 原始输出）
        backup = raw / p.name
        if not backup.exists():
            backup.write_bytes(p.read_bytes())
        cleared, ratio = cutout(backup, p, args.tol, args.lum_min, args.global_keys)
        mode = "全局色键" if args.global_keys else "边缘连通"
        print(f"  ✓ {p.name}  [{mode}] 清除 {cleared} px（{ratio:.1%}）")
        if args.trim:
            w0, h0, w1, h1 = trim_alpha(p, p)
            print(f"    ↳ 裁边 {w0}x{h0} → {w1}x{h1}")
    print(f"\n[DONE] 共处理 {len(files)} 张；原图已备份至 {raw}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

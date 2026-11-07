#!/usr/bin/env python3
"""开发自测 harness:用真实 visualize.css + 运行时包一层 fragment,浏览器点检用。

仅用于本地开发验证,不属于技能运行件。用法:
  python3 make_harness.py --fragment <fragment.html> --out <harness.html>
"""

import argparse
import os

VIZ_BASE = os.path.expanduser(
    "~/.zcode/cli/plugins/cache/zcode-plugins-official/visualize"
)


def find_viz_assets():
    if not os.path.isdir(VIZ_BASE):
        raise SystemExit("错误:找不到 visualize 插件缓存目录:%s" % VIZ_BASE)
    def ver_key(d):
        try:
            return tuple(int(p) for p in d.split("."))
        except ValueError:
            return ()
    versions = sorted(
        (d for d in os.listdir(VIZ_BASE)
         if os.path.isdir(os.path.join(VIZ_BASE, d)) and ver_key(d)),
        key=ver_key,
    )
    if not versions:
        raise SystemExit("错误:%s 下没有版本目录" % VIZ_BASE)
    return os.path.join(VIZ_BASE, versions[-1], "skills", "visualize", "assets")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fragment", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    viz = find_viz_assets()

    with open(os.path.join(viz, "visualize.css"), encoding="utf-8") as f:
        css = f.read()
    with open(os.path.join(viz, "visualize.html"), encoding="utf-8") as f:
        kit = f.read()  # 本身是 HTML 运行时片段,含 <script src> 标签,直接内联
    with open(args.fragment, encoding="utf-8") as f:
        frag = f.read()

    html = (
        "<!doctype html><html><head><meta charset=\"utf-8\">"
        "<style>" + css + "</style></head>"
        "<body style=\"padding:16px\">"
        "<script>window.__errs=[];window.onerror=function(m,s,l,c){"
        "window.__errs.push(String(m)+' @'+l+':'+c);return false};</script>"
        + frag + kit + "</body></html>"
    )
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(html)
    print("harness: %s (%d bytes)" % (args.out, len(html)))


if __name__ == "__main__":
    main()

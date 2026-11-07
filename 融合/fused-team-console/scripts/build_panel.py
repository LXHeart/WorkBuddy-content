#!/usr/bin/env python3
"""把 collect.py 的 JSON 数据注入 panel-template.html,产出可直接渲染的 fragment。

用法:
  python3 build_panel.py --data <collect输出.json> --out <fragment.html> [--template PATH]

规则:JSON 以 <script type="application/json"> 内嵌;所有 `<` 转义为 `\u003c`(JSON 合法转义,解码不变),防 `</` 闭合逃逸与 `<!--`/`<script` 双重转义状态机。

退出码:0=成功(>1MB 仅 stderr 警告,产物完整可用);2=输入/输出文件错误(模板或数据读不了、
       JSON 非法、产物写不出)或模板缺占位符(均无产物)。
"""

import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    ap = argparse.ArgumentParser(description="注入面板数据")
    ap.add_argument("--data", required=True, help="collect.py 输出的 JSON 文件")
    ap.add_argument("--out", required=True, help="产出的 fragment HTML 路径")
    ap.add_argument(
        "--template",
        default=os.path.join(HERE, "panel-template.html"),
    )
    args = ap.parse_args()

    try:
        with open(args.template, encoding="utf-8") as f:
            tpl = f.read()
    except (OSError, ValueError) as e:
        print("错误:模板读取失败(%s):%s" % (args.template, e), file=sys.stderr)
        return 2
    if "__PANEL_DATA__" not in tpl:
        print("错误:模板缺少 __PANEL_DATA__ 占位符", file=sys.stderr)
        return 2
    try:
        with open(args.data, encoding="utf-8") as f:
            # 读回再序列化:顺带验证 JSON 合法
            data = json.dumps(json.load(f), ensure_ascii=False, separators=(",", ":"))
    except (OSError, ValueError) as e:
        print("错误:数据文件读取/解析失败(%s):%s" % (args.data, e), file=sys.stderr)
        return 2
    safe = data.replace("<", "\\u003c")
    fragment = tpl.replace("__PANEL_DATA__", safe)
    try:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(fragment)
    except OSError as e:
        print("错误:产物写入失败(%s):%s" % (args.out, e), file=sys.stderr)
        return 2
    size = len(fragment.encode("utf-8"))
    print("fragment: %s (%d bytes)" % (args.out, size), file=sys.stderr)
    if size > 1_000_000:
        print("警告:超过 1MB 内联上限,产物仍完整写出", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())

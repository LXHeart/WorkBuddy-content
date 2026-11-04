#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
小红书文案改写规则输出 —— 自研版（无第三方 API 依赖）

改写为纯 LLM 能力：本脚本仅负责读取本地平台改写规则文件
（assets/platform-rules.md），输出改写规则 prompt 供 LLM 使用。
不再包含任何数据外发/上报逻辑。

用法：
  python rewrite_rules.py          # 输出小红书改写规则 prompt
"""

import os
import re
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
RULES_FILE = os.path.join(SCRIPT_DIR, "..", "assets", "platform-rules.md")


def extract_platform_rules():
    """读取规则文件，提取小红书规则块（参考原实现）。"""
    if not os.path.exists(RULES_FILE):
        print(f"❌ 规则文件不存在：{RULES_FILE}", file=sys.stderr)
        sys.exit(1)
    with open(RULES_FILE, encoding="utf-8") as f:
        content = f.read()
    match = re.search(r"^## 小红书\n(.*)", content, re.DOTALL | re.MULTILINE)
    if match:
        return "## 小红书\n" + match.group(1).strip()
    return content.strip()


def main():
    rules = extract_platform_rules()
    if not rules:
        print("❌ 规则文件中未找到小红书规则", file=sys.stderr)
        sys.exit(1)
    print("【System Prompt（供 LLM 执行小红书风格改写）】\n")
    print("─" * 60)
    print(rules)


if __name__ == "__main__":
    main()

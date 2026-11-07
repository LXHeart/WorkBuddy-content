主会话原样保存 `/root/codex_regression` 最终回传，角色 `fused-mp-dev-qa`。此前 67/69 项结果是中间基线，以下 70 项结果用于当前修复。

TC-CODEX-021 已补齐，**全量 70 项 PASS，0 FAIL**。

新用例确认：旧快照存在、安装根全空时可首次安装；旧快照逐文件备份；schema 2 清单记录新安装根。TC-CODEX-005 同时复跑通过，已有安装文件但双方 manifest 缺失仍拒绝覆盖。

执行：2026-11-04 23:58:58–23:59:05 +08:00；Python 3.14.7；70 tests / 7.521s / exit 0。输入基线稳定，`git diff --check` 通过。

当前基线：

- `team_package.py`：`a666eca305b8214f1559d22f7c15325642f0bbad28b6d077b2c479c591b39122`
- `test_codex_package.py`：`eb003fd0d82953d3ee8f09f51d3ed16e4725caa1fecc33afba5be054dc234ee5`
- 聚合输入：`8beddfbd5f6dbbc1bf191e292294fcd0917d705fd0c3a856c2fc8e7f5d6100ea`

仅修改测试文件；安装根清理及同步均发生在临时 fixture。

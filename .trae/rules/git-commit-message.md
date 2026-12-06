---
alwaysApply: true
scene: git_message
---

# Git 提交信息规矩（chatgpt2api-app fork）

> 本仓是 VisualLex/chatgpt2api-app 的 fork。上游既有提交一律保持原样，不因本文回溯改写。

## 一 六条（原口径，一字未改）

1. 使用 Conventional Commits 规范
2. 提交信息用中文
3. 每个 commit 都要给标题和正文
4. 正文用短 bullet points，总结这一批改动
5. 提交时，请勿使用 emoji 表情
6. 提交信息的文案口吻不要太过于ai化

## 二 本仓落地

- 标题＝`type(scope): 中文短句`。type 只准 `feat fix docs chore refactor perf build ci test revert`；`scope` 用本仓现有目录或模块名（`client`、`admin`、`guest`、`deploy`、`image`），别自造。
- 标题削掉 `type(scope): ` 前缀后 ≤40 字；轮号、批号、票号、镜像标签一律不进标题。
- 正文 3—8 条 `- ` bullet，每条一行、只讲一个事实、≤120 字。
- 标题与正文都不得出现 emoji 或装饰符号；不用「本次我们一起／旨在／确保了／值得注意」这类腔调。
- 涉及验证的提交，正文末尾用一行 `Validation:` 写清跑了什么、多少通过、哪些例外；没有验证就写没有，别编。
- 上游 2026-12 之前的英文提交（`feat: retain accounts and ...`）属于原作者口径，保持不动；本 fork 新增提交按本节执行。
- 公开仓的标题、正文、文件内容都不许带内网地址、MAC、凭据形状的值、真实口令或用户 Key。

## 三 动作规矩

- `git add <显式路径>` ＋ `git commit -F <消息文件>`。禁止 `git add -A`、`git commit -a`、裸 `git commit`。
- 只提交有历史价值的件：源码、测试、随源码维护的构建产物、部署配方与留痕文档。`node_modules/`、`data/`、日志、临时件不入仓。
- `.trae/` 整体在 `.gitignore` 里；本文件与后续规则更新需要入库时，逐路径 `git add -f .trae/rules/<文件>`，并在正文说明是被哪条忽略规则挡下的。
- 生成物（`lib/client.js`、`web/dashboard.js`、`web/dashboard.css`）随源码一起提交，保持镜像可复现；不要只改产物不改源码。
- 已经推送的提交默认不改写历史；写错了下一笔更正并说明，唯一例外是本笔未推送且只补自身的漏 add 或错别字。
- 该仓有 remote，提交后按需 `git push origin main`；推送前先跑 `npm test`，Python 入口改动另外跑 `python3 -m unittest discover -s tests -p 'test_dsh_backend_entry.py'`。

## 四 与部署的关系

- 部署只认 GHCR 镜像标签（`ghcr.io/adsryen/chatgpt2api-app:sha-<短哈希>`），标签由 CI 按提交生成，不在服务器上手工构建。
- 提交正文里不要写镜像 digest、容器 ID、服务器口令；这些留痕写在服务器的部署记录里。
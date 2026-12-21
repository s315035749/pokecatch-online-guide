# 攻略站开发规范

本仓库发布中英文静态攻略站。独立克隆从这里开始。在完整开发工作区内，先读项目根目录的 `AGENTS.md` 和 `docs/项目维护/2026-12-20-Git协作与存量交接.md`，以用户本次授权为准。

## 开始任务

1. 先核对 `git status --short --branch`、`git worktree list` 和本次目标。留在共享旧工作树上的在途任务先保全自己的改动。新任务使用最新 `origin/main` 派生的独立分支及工作树。禁止清空、切换或整批提交其他会话的工作目录。
2. 完整工作区在项目根目录用 `node tools/git/task.mjs start feat/home-market --repo site`（换成实际任务名）。涉及模拟器或共享版本输入时选 `--repo both --inputs`。进入命令输出的目录再改文件。仅有站点仓库时，用 `git fetch origin main` 和 `git worktree add --no-track -b <分支> <独立目录> origin/main`。
3. 一个任务一条短分支。前缀选 `feat/`、`fix/`、`hotfix/`、`refactor/`、`research/`、`update/`、`docs/` 或 `chore/`。分支名用英文小写和短横线。历史恢复分支 `rescue/*` 仅供提取差异。
4. 按模块划分写入范围。导航、公共样式、共享规则和版本文件有重叠时先看双方改动。可复用决策写在共享模块，版本化数据保留来源。未经验证的旧实验不能改标为新版本。

## 功能版本与更新记录

每项玩家可见的功能更新都要在同一发布批次维护 [功能版本表](shared/feature-releases.mjs)，包含规则、模拟精度、推荐数据、奖励口径与界面行为的变化。站点包版本、游戏版本、实验数据来源和功能版本分别管理。仅更新每日团战名单、定时行情、构建配置或内部重构时沿用原功能号。

- 攻略、资料和工具页按去掉语言前缀和扩展名的路径登记，模拟玩法用 `sim/<mode>`，首页功能用 `home/<key>`。同一代码修改影响多个功能时，分别核对并为有变化的功能留记录。
- 保留原记录，在最前面追加独立版本、发布日期和面向玩家的中英文变更说明。修复升补丁位，新增兼容功能升次位，结果口径不兼容时升主位。既有无版本功能的首次登记可标为 baseline，日期表示开始记录。不要把未上线的草案写入当前版本。
- 文档一级标题由主题统一渲染版本按钮，无需再写死版本号。新增独立功能在其标题旁接入 FeatureVersion，核对中英文和手机布局、点击更新记录与关闭行为。运行 `node --test scripts/win-rate-feature-versions.test.mjs`，再按原流程构建和核对线上实际版本。

## 验证和交付

- 只暂存本任务文件，提交前检查 `git diff --cached --stat` 和 `git diff --cached --check`。提交及 PR 标题采用 `type(scope): summary`，例如 `fix(underground): preserve the selected reserve order`。
- 公开仓库不纳入原版游戏、个人配置、完整实验原始数据、临时预览和依赖。`npm run sync` 依赖父级数据且会改写文件，普通页面修改和发布构建都用 `npm run build`。先确认 `node_modules` 不是其他会话的目录联接再安装依赖。
- 变更对应的测试在本地执行，内容同步核对中英文。可独立运行 `node --test scripts/reference-published.test.mjs scripts/daily-raid-calendar.test.mjs scripts/home-market.test.mjs`。需要引擎的验证使用开发仓库的隔离输入，禁止把缓存带入站点提交。
- 完整工作区交接前从项目根目录执行 `node tools/git/task.mjs check feat/home-market`，换成实际分支。交付分支、基准与提交、测试、预览、数据版本、依赖和待核项。通过 PR 合并到 `main`，保持分支与主线同步，等待 `Guide PR checks` 通过后 Squash Merge。合并会触发 Pages 部署，按用户已有发布授权执行。共享分支不强推，线上问题用回退提交。
- `data/daily-raids` 仅保存 `daily-raids.json`，不向主线合并。使用 `Update Daily Shiny Raids` 归档或更正名单。PR 和 Pages 从该分支校验并载入最新记录，`main` 中的离线样本不随每日更新变化。发布后核对站点的 `data/daily-raids.json`。操作步骤见 [README](README.md)。

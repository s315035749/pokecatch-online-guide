# PokeCatch Online 实测攻略站

基于 VitePress 构建的静态攻略站，数据由上层目录的模拟结果同步生成，不包含原版游戏脚本。

## 本地开发

```bash
npm install
npm run sync   # 从 ../data 同步精简 JSON 与基础参考文档
npm run dev    # 启动本地预览
```

## 构建静态产物

```bash
npm run build:full
```

构建输出位于 `docs/.vitepress/dist/`。

## 重算养成路线

在本目录运行以下命令。模拟使用上层目录的本地游戏引擎、边际收益样本和 Python SciPy。

```bash
node ../sim/analyzers/growth-first-clear.mjs
node ../sim/analyzers/growth-first-clear.mjs --all
node ../sim/analyzers/marginal-v4-baseline-detail.mjs
node ../sim/analyzers/marginal-v4-parallel.mjs 16 12
node scripts/build-growth-route.mjs
npm run build
```

路线从满级非闪 R0 开始。开局阵容包含盖诺赛克特本体和火焰卡带。其余六个精英形态按首通顺序加入候选阵容。每个工作日口味与周末模式各使用 28 个战斗种子，按一周内的出现比例加权。首领里程碑以到达 R5 的样本比例至少 80% 为准。精英首通配置需在 200 场验证中获胜至少 3 场。路线推进时按当时的整队配置复测，并依次检查卡带阶位。

求解器按历史边际收益分批筛选下一步，用当前队伍实测候选，并比较直接升级与投入几步后解锁新形态的收益。宝石积累速度按当前地下碎片期望相对开局的比例估算，进阶后按练回满级评估战力。页面展示这组假设下的推荐顺序。

解锁收益使用相同的队员等级、进阶和口味配置对照。地下通道同时优化 12 支队伍，比较允许和禁用新形态时的总碎片差。页面只列出首通时能提升收益且用到新形态的阵容。

## 更新每日异色团体战池子

首页按巴黎日期读取站内记录。如果当天名单缺失、六区不全或站内记录加载失败，首页会直接从游戏公开日历（DayFile）读取当天的六区首领。浏览器不发送登录信息。日期、地区和图鉴编号通过校验后，名单会显示在首页和历史记录中。

页面可见时，若当天名单或历史记录尚未加载成功，首页会每分钟重试一次。巴黎时间跨日后，首页会重新读取记录。读取失败时，页面会标明上次成功获取的名单日期。

GitHub Actions 负责保存历史记录并发布网站。无需登录游戏或启动本地电脑。

- 计划每天巴黎时间 00:17 首次归档（北京时间夏令时 06:17、冬令时 07:17）。定时触发使用 UTC 22:17、23:17、23:47 和 02:17，覆盖夏冬令时和延迟发布。GitHub 可能延迟执行。
- 当天已有记录时，定时任务直接跳过。日期不符、地区不全、图鉴编号或异色头像无效时，任务失败并保留原记录，下一次定时触发会重试。
- 手动运行时留空所有参数，可立即获取并核对当天名单；若与已发布的名单冲突，自动同步会停止。本地可用 `npm run raids:update -- --auto --dry-run` 预览。

在 GitHub 仓库的 **Actions → Update Daily Shiny Raids → Run workflow** 中选择 `main`，任选一种录入方式。

- 在 `raid_json` 中粘贴完整的 `raid_today` 响应或按日期分组的 JSON，可一次补录多天。
- 在 `ids` 中按关都、城都、丰缘、神奥、合众、卡洛斯的顺序填写 6 个图鉴 ID 或宝可梦名称。也可以分别填写 `kanto` 到 `kalos`。

单日录入可填写 `date`，格式为 `YYYY-MM-DD`。留空时使用巴黎当天日期。数据有变化时，工作流只向 `data/daily-raids` 提交 `daily-raids.json`，再调用 Pages 部署。此分支只用于名单归档，不合入 `main`。名单无变化时跳过提交和部署。若归档已更新但部署失败，在 Actions 中对 `main` 手动运行 `Deploy Guide Site to GitHub Pages` 即可重发。

本地使用 Node.js 22。在仓库根目录运行以下命令。加 `--dry-run` 可先查看校验结果。

```bash
npm run raids:update -- --date 2026-12-08 --ids "16,161,327,431,504,701" --dry-run
npm run raids:update -- --file ./raid_today.json
```

本地试算请在独立工作树进行。`main` 中的 `docs/public/data/daily-raids.json` 是离线样本。要加载最新历史，先运行 `git fetch origin data/daily-raids`，再运行 `node scripts/update-daily-raids.mjs --load-archive`，这会覆盖本地样本。不要将这份临时副本提交到主线。正式补录使用上面的 Actions 入口。

## 部署到 GitHub Pages

仓库已内置 `.github/workflows/deploy.yml`：

1. 将短分支推送到本站仓库，向 `main` 发起 PR。标题采用 `type(scope): summary`。更新到最新主线并通过 `Guide PR checks` 后合并。
2. 仓库 Settings → Pages 中的 Source 为 **GitHub Actions**。合并代码和团战更新都触发同一部署流程，串行执行。
3. 构建时检出最新 `main`，只读取数据分支中的 JSON，校验历史日期、六区名单与图鉴编号。上传前核对构建产物中的名单和原文件完全一致。线上入口保持 `data/daily-raids.json`。

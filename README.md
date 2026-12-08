# 双色球历史统计与选号参考

纯静态网站，托管在 GitHub Pages；开奖数据由 GitHub Actions 定时抓取并提交到仓库。

- **统计**：红蓝球出现频率、冷热号、当前/最大遗漏、和值 / 奇偶 / 三区比 / 重号分布（均与理论值对照）、近 30 期走势
- **选号参考**：冷热均衡 / 追热号 / 博遗漏 / 纯随机四种策略，支持胆码、杀号和形态过滤
- **回测**：用真实开奖结果检验各策略的返奖率（结论：都在理论值附近，没有哪种策略更好）
- **号码体检**：任意一注号码从 2003 年买到现在的结果
- **历史开奖**：2003 年至今全部期次，可按期号 / 日期筛选

> 每期开奖相互独立，历史统计不能提高中奖概率。本项目仅供娱乐和学习，不构成购彩建议。

## 目录

```
index.html, assets/        前端（无依赖、无构建）
data/ssq.json              开奖数据，每期一行
scripts/fetch_ssq.py       抓取脚本（只用 Python 标准库）
.github/workflows/update.yml   定时抓取 + 部署 Pages
```

## 部署到 GitHub

```bash
gh auth login
gh repo create ssq-stats --public --source=. --push
# 把 Pages 的发布来源设为 GitHub Actions
gh api -X POST "repos/{owner}/ssq-stats/pages" -f build_type=workflow
# 手动触发一次（之后会自动定时运行）
gh workflow run update.yml
```

也可以在网页上操作：建仓库并推送后，进入 **Settings → Pages → Source** 选择 **GitHub Actions**。

部署完成后访问 `https://<用户名>.github.io/ssq-stats/`。

## 数据更新

工作流在每周二、四、日（开奖日）北京时间 21:45 和 23:30 各抓一次，另外每天 09:10 兜底一次；有新数据才提交并重新部署。

数据源依次尝试：

1. 500.com 历史数据页（一次返回全部期次）
2. 中国福彩网官方接口（仅最近 100 期，作为备用；该接口对海外 IP 经常返回 403）

已有数据只增不减，抓取失败不会破坏 `data/ssq.json`，只会让该次工作流运行标红。

注意：GitHub 会停用 60 天没有任何活动的仓库里的定时工作流，收到提醒邮件时点一下 Enable 即可。

## 本地运行

```bash
python3 scripts/fetch_ssq.py     # 更新数据
python3 -m http.server 8000      # 打开 http://localhost:8000
```

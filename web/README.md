# 开奖档案 Web 版

使用 Node.js 20.19.x 或 22.12 及以上版本。以下命令在仓库根目录运行。

```sh
npm ci --prefix web --include=dev
npm run build --prefix web
npm test --prefix web
npm run preview --prefix web
```

打开 [本机预览](http://127.0.0.1:4192/)。`npm run preview --prefix web` 使用 `web/server/preview-server.mjs`，`npm start --prefix web` 使用 `web/server.js`。两者都在本机提供静态页面、历史查询、选号分析和 `/healthz`，默认端口均为 4192。每次启动一个，按 Ctrl+C 停止。换端口可用 `PORT=4173 npm start --prefix web`。修改前端后重新构建，开发时也可用 `npm run dev --prefix web` 启动带同源接口的 Vite 服务（默认 5192）。

`web/index.html` 通过 `src/main.jsx` 加载工作台。旧模块 `src.jsx` 和 `style.css` 转到同一套入口和样式。`history.mjs` 沿用旧的导出名，查询、校验和分页复用 `src/lib/lottery.js`。默认测试包含旧版查询、分页、整数刻度用例，服务端与选号逻辑测试，以及 Vitest 组件测试。

## Vercel 与本地函数联调

项目根目录选仓库根，框架选 Other，Node.js 选 22.x。`vercel.json` 指定上面的安装和构建命令。发布目录为 `web/dist`，首页从 `/assets/` 加载带哈希的 JS 和 CSS。微信项目的 `packOptions.ignore` 排除了 `web`、`api` 和 `vercel.json`。

`api/history.js` 和 `api/prediction.js` 分别导出两个 Node 函数。两者加载 `web/server.js`、`web/prediction.js`、两个彩种的数据文件及 `utils/common.js`、`utils/analyzer.js`。完成构建后，运行 `node web/preview.js` 可通过 [4174 端口](http://127.0.0.1:4174/) 直接联调两个函数入口。线上路由仅配置了两个业务接口，健康检查供本地使用。

在干净的仓库根目录分别计算 Web 输入和构建产物摘要。产物按首页在前、资源文件按名称排序。

```sh
git ls-files -co --exclude-standard -- api vercel.json project.config.json web data/ssq-history.js data/dlt-history.js utils/common.js utils/analyzer.js | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256
shasum -a 256 web/dist/index.html web/dist/assets/* | shasum -a 256
```

Vercel Preview 需复核实际安装和构建日志、两个函数冷启动时的数据加载、同源查询与错误状态、静态资源类型及源文件路径的访问限制。

## 数据来源与更新

服务启动时读取仓库的 `data/ssq-history.js` 和 `data/dlt-history.js`。当前收录范围如下。

| 彩种 | 最早收录日期 | 最近收录日期 | 收录期数 |
| --- | --- | --- | ---: |
| 双色球 | 2013-01-01 | 2026-12-13 | 2,101 |
| 大乐透 | 2020-04-29 | 2026-12-14 | 1,000 |

页面只展示本地收录的记录。需要更新时，在仓库根目录手动运行 `node server/sync-data.js`，由现有脚本从福彩和体彩接口增量更新数据文件。更新后重启 Web 服务并刷新页面。页面不会自动同步。

## 查询接口

`GET /api/history?type=ssq&start=2025-12-30&end=2026-01-04&page=1`

- `type` 取 `ssq` 或 `dlt`。可选参数 `issue` 按原始期号前缀匹配，`start` 和 `end` 按开奖日期筛选，包含两端。每页 8 条。
- `latest` 和 `earliest` 分别为最近收录记录和最早收录日期。记录的 `issue`、`date` 为字符串，`front`、`back` 为两位号码字符串数组。
- `total` 为收录期数，`matched` 为匹配期数，`rows` 为当前页记录。`page` 从 1 开始，`pages` 为总页数。空结果时两者均为 0。
- `stats.front` 和 `stats.back` 分别提供分区名称 `label`、每期标准号码数 `count` 和按号码从 01 起排列的次数数组 `frequencies`。统计范围覆盖全部匹配记录。

## 选号和走势接口

`GET /api/prediction?type=dlt&mode=analysis&trendCount=30`

支持双彩种、均衡/热号/冷号策略、随机选号及近期走势。分析使用本地完整档案，历史页的筛选条件只影响历史查询和对应频次。参数、返回结构与示例见[接口说明](PREDICTION.md)。

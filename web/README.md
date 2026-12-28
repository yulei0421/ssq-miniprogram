# 开奖档案 Web 版

使用 Node.js 22.12 或更高版本。首次运行时，在仓库根目录执行以下命令。

```sh
cd web
npm ci
npm run build
npm start
```

打开 [本机预览](http://127.0.0.1:4173/)。Node.js 在本机提供 React 构建产物和开奖查询接口。按 Ctrl+C 停止服务。在 `web` 目录运行 `npm start` 即可重启。修改前端后先重新执行 `npm run build`。端口被占用时可用 `PORT=4174 npm start` 切换端口。

在 `web` 目录运行 `npm test` 检查数据和查询逻辑。微信项目的 `packOptions.ignore` 排除了整个 `web` 目录。

## Vercel 与本地函数联调

项目根目录选仓库根，框架选 Other，Node.js 选 22.x。根目录的 `vercel.json` 指定安装、构建与静态目录。根 `api/history.js` 导出 Node 请求处理函数，复用 `web/server.js`。两个彩种的数据和工具模块由函数读取。微信打包也排除了 `api` 和 `vercel.json`。

在仓库根执行以下命令，打开 http://127.0.0.1:4174/ 。联调服务把查询请求交给函数入口，其他请求使用原静态白名单。

```sh
npm ci --prefix web --include=dev
npm run build --prefix web
npm test --prefix web
PORT=4174 npm run preview --prefix web
```

在相同工作区的仓库根分别计算输入和产物的 SHA-256。输入包含已跟踪和新增文件，路径为摘要的一部分。

```sh
git ls-files -co --exclude-standard -- .gitignore api vercel.json project.config.json web data/ssq-history.js data/dlt-history.js utils/common.js utils/analyzer.js | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256
shasum -a 256 web/dist/* | shasum -a 256
```

Vercel Preview 需复核实际安装和构建日志、函数冷启动时两个彩种的数据加载、同源查询与错误状态、静态资源类型及源文件路径的访问限制。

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

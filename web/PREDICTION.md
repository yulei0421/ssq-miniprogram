# 预测、选号与深度分析接口契约（Web 迁移版）

本文档面向 Web 前后端联调，说明微信小程序预测/选号/分析逻辑向 Web 后端与共享逻辑层的迁移清单、接口约定、参数规则、响应结构与调用样例。

> **核心原则**：后端直接复用仓库既有 `utils/analyzer.js` 与 `utils/common.js`，不重写近似算法，不以普通随机数替代原有加权抽样、马尔可夫链与历史排重逻辑，保证与微信小程序在同等历史输入及同等随机序列下逐字段一致。

---

## 一、小程序与 Web（`6f2dc40` 基准）功能对照及缺失清单

| 小程序模块与源码位置 | 原有核心能力 / 算法调用 | Web `6f2dc40` 现状 | 本轮后端迁移状态 |
| --- | --- | --- | --- |
| 首页 · 智能随机选号 (`pages/index/index.js` -> `generateFilteredRandomTicket`) | 全量历史排重随机选号（最多重试 5001 次），输出号码、重试次数 `attempts`、单注指标 `metrics` 及一键复制文案 `formatTicketCopyText` | 缺失 | **已纳入** (`GET /api/prediction`, `random`) |
| 首页 · 轻量算法智能推荐 (`pages/index/index.js` -> `predictBySimpleAlgorithm`) | 支持 `balanced`（均衡加权，默认）/ `hot`（热号追击）/ `cold`（冷号回补）；融合全局频次、近 50 期活跃度、遗漏值、马尔可夫后区加成、形态区间过滤（和值/奇偶/大小/三区覆盖）与历史排重 | 缺失 | **已纳入** (`GET /api/prediction`, `prediction`) |
| 分析页 · 后区/蓝球深度分析 (`pages/analysis/analysis.js` -> `analyzeBackBalls`) | 频次 60% + 遗漏 40% 综合加权评分、当前热号、遗漏之王、综合推荐（ssq 1 球 / dlt 2 球）、动态推荐理由、1~16 / 1~12 遗漏与频次全景网格 `gridList` | 缺失（仅有匹配期次频次柱图） | **已纳入** (`GET /api/prediction`, `analysis.back`) |
| 分析页 · 马尔可夫链转移 (`pages/analysis/analysis.js` -> `analyzeBackMarkov`) | 基于全量历史正序转移矩阵与最新一期后区，输出首选推荐 `predicted`、转移次数 `transitions`、占比 `probability` 与 Top 3 候选 `topCandidates` | 缺失 | **已纳入** (`GET /api/prediction`, `analysis.markov`) |
| 分析页 · 前区/红球冷热 Top 6 (`pages/analysis/analysis.js` -> `analyzeFrontBalls`) | 近 50 期高频最热 Top 6（`hotList`）与当前最长遗漏 Top 6（`coldList`） | 缺失 | **已纳入** (`GET /api/prediction`, `analysis.front`) |
| 分析页 · 近期走势数据 (`pages/analysis/analysis.js` + `utils/chart.js`) | 最近 20 期开奖号码按从旧到新排列，支持双轴折线走势渲染 | 缺失（`/api/history` 每页 8 条） | **已纳入** (`GET /api/prediction`, `analysis.trend`) |
| 历史页 · 查询/分页/频次 (`pages/history/history.js`) | 期号/日期筛选、分页、频次统计 | 已有 `GET /api/history` | **保持兼容不变**（不改动 `/api/history` 既有契约） |
| 首页/历史页 · 云函数实时同步 (`utils/api.js` -> `fetchLottery`) | 微信云函数拉取官网最新期并写入微信本地缓存 | 本地档案离线读取（`node server/sync-data.js` 更新） | **保持本地档案模式**（与 Web 架构一致，不在预测接口发外网请求） |

---

## 二、接口总览与运行环境

- **统一路径**：`GET /api/prediction`
- **本机服务**：`web/server.js`（`npm start --prefix web`，默认端口 `4192`）
- **三维工作台预览**：先运行 `npm ci --prefix web --include=dev` 和 `npm run build --prefix web`，再运行 `PORT=4192 npm run preview --prefix web`。预览入口 `web/server/preview-server.mjs` 从同一端口提供静态页面、历史查询、选号分析及 `/healthz`。
- **Vercel Serverless 函数入口**：`api/prediction.js`（与 `api/history.js` 并列，通过 `vercel.json` 打包必要数据与工具文件）
- **数据输入与期序**：固定基于当前彩种全量本地档案（`data/ssq-history.js` 共 2,101 期；`data/dlt-history.js` 共 1,000 期），按最新期在前（索引 `0`）降序排列，与小程序 `decodeCompactHistory` 解码结果逐条一致，不混用 `/api/history` 的局部搜索筛选条件。

### 通用响应头

- `Content-Type: application/json; charset=utf-8`（`200` / `400`）
- `Cache-Control: no-store`（禁止浏览器与 CDN 缓存，保证每次点击「重新计算推荐」或「生成随机号码」实时生成）
- `X-Content-Type-Options: nosniff`

---

## 三、请求参数规范

| 参数名 | 是否必填 | 默认值 | 允许值 / 校验规则 | 说明 |
| --- | :---: | --- | --- | --- |
| `type` | **是** | 无 | `ssq` \| `dlt` | 彩种：`ssq`（双色球，33 选 6 + 16 选 1）、`dlt`（超级大乐透，35 选 5 + 12 选 2） |
| `strategy` | 否 | `balanced` | `balanced` \| `hot` \| `cold` | 轻量统计预测策略：`balanced` 均衡加权、`hot` 热号追击、`cold` 冷号回补 |
| `mode` | 否 | `all` | `all` \| `predict` \| `random` \| `analysis` | 返回范围控制，见下表 |
| `trendCount` | 否 | `20` | `1` ~ `100` 的十进制正整数 | 近期走势返回期数（超过收录总期数时自动截断为总期数） |

### `mode` 返回字段矩阵

| `mode` | `prediction` | `random` | `analysis` | 典型前端场景 |
| --- | :---: | :---: | :---: | --- |
| `all`（默认） | 返回对象 | 返回对象 | 返回对象 | 首次进入页面、切换彩种时一次性拉齐所有模块 |
| `predict` | 返回对象 | `null` | `null` | 切换预测策略、点击「重新计算推荐」 |
| `random` | `null` | 返回对象 | `null` | 点击「生成随机号码」 |
| `analysis` | `null` | `null` | 返回对象 | 仅刷新确定性深度分析或调整 `trendCount` 走势期数 |

### 错误状态码

- `400 Bad Request`：缺失或非法 `type`、`strategy`、`mode`、`trendCount`（含原型链属性如 `constructor`、`__proto__`，或小数/负数/超范围数字）。响应体为 JSON：
  ```json
  { "error": "参数错误：type 仅支持 ssq 或 dlt" }
  ```
- `405 Method Not Allowed`：非 `GET` 请求（如 `POST`），响应头带 `Allow: GET`，响应体为空。

---

## 四、响应数据结构与字段说明

### 顶层字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `string` | 当前彩种：`ssq` 或 `dlt` |
| `mode` | `string` | 本次生效模式：`all` \| `predict` \| `random` \| `analysis` |
| `strategy` | `string` | 本次生效策略：`balanced` \| `hot` \| `cold` |
| `lottery` | `object` | 来自 `utils/common.js` 的 `getLotteryConfig(type)`，含彩种名称、分区标签、号码上限、和值/奇偶/大小/三区阈值及高遗漏阈值 |
| `meta` | `object` | 档案元信息：`total` / `totalIssues`、`recentWindow`（固定 `50`）、`trendCount`、`latest`（最近一期开奖对象，空档案时为 `null`）、`earliest` / `earliestDate`（最早日期，空档案时为 `""`）、`dataSource`（`"本地历史档案"`） |
| `strategies` | `array` | 小程序策略 Tab 定义：`[{ key: 'balanced', label: '均衡加权' }, { key: 'hot', label: '热号追击' }, { key: 'cold', label: '冷号回补' }]` |
| `prediction` | `object \| null` | 轻量算法推荐结果（空历史或 `mode` 非 `all`/`predict` 时为 `null`） |
| `random` | `object \| null` | 智能随机选号结果（`mode` 非 `all`/`random` 时为 `null`） |
| `analysis` | `object \| null` | 深度统计与近期走势结果（`mode` 非 `all`/`analysis` 时为 `null`） |

### 1. `prediction` 对象（对应 `predictBySimpleAlgorithm`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `lotteryType` | `string` | `ssq` 或 `dlt` |
| `strategy` | `string` | `balanced` \| `hot` \| `cold` |
| `strategyName` | `string` | `均衡加权算法` / `热号趋势策略` / `冷号回补策略` |
| `strategyDesc` | `string` | 策略说明文案（与小程序原文一致） |
| `front` | `string[]` | 升序两位补零前区号码（ssq 6 个，dlt 5 个） |
| `back` | `string[]` | 升序两位补零后区号码（ssq 1 个，dlt 2 个） |
| `metrics` | `object` | 单注前区特征指标（见下表） |
| `copyText` | `string` | 一键复制文案，由 `formatTicketCopyText` 生成，如 `【双色球】红球：02 09 14 20 25 31 \| 蓝球：06` |

### 2. `random` 对象（对应 `generateFilteredRandomTicket`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `lotteryType` | `string` | `ssq` 或 `dlt` |
| `front` | `string[]` | 升序两位补零前区号码 |
| `back` | `string[]` | 升序两位补零后区号码 |
| `attempts` | `number` | 历史排重尝试次数（未撞历史为 `1`，最高 `5001`） |
| `metrics` | `object` | 单注前区特征指标 |
| `copyText` | `string` | 一键复制文案 |

### 3. `metrics` 对象（对应 `calcTicketMetrics`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sum` | `number` | 前区号码和值 |
| `odd` / `even` | `number` | 奇数个数 / 偶数个数 |
| `oddEvenText` | `string` | 奇偶比文本，如 `"3:3"` |
| `big` / `small` | `number` | 大号个数 / 小号个数（ssq `>16` 为大，dlt `>17` 为大） |
| `bigSmallText` | `string` | 大小比文本，如 `"3:3"` |
| `zones` | `number[]` | 三区分布计数 `[一区, 二区, 三区]`（ssq 界线 `11/22`，dlt 界线 `12/24`） |
| `zoneText` | `string` | 三区比文本，如 `"2:2:2"` |
| `span` | `number` | 跨度（最大前区号减最小前区号） |
| `serialCount` | `number` | 相邻连号对数 |

### 4. `analysis` 对象

- `analysis.back`（对应 `analyzeBackBalls`，空历史时为 `null`）：
  - `hotBall` / `hotCount`：历史累计出现最多号码与次数
  - `coldBall` / `coldOmit`：当前连续遗漏最长号码与遗漏期数
  - `recommendedBall`：综合加权推荐号码（ssq 如 `"07"`，dlt 按升序空格拼接如 `"01 07"`）
  - `recommendedScore`：首选推荐综合得分（百分制字符串，保留 1 位小数，如 `"92.0"`）
  - `reason`：动态推荐理由（高频热码 / 长遗漏回补型 / 均衡潜力型）
  - `gridList`：`1..backMax` 全景数组，每项含 `{ ball, label, count, recentCount, lastIndex, omit, prob, widthPct, isHighOmit }`
  - `highOmitLine`、`backMax`、`backLabel`
- `analysis.markov`（对应 `analyzeBackMarkov`，少于 2 期时回退 `lastBack: "--", predicted: "--", transitions: 0, probability: "0.0", topCandidates: []`）：
  - `lastBack`：最近一期后区号码（空格分隔）
  - `predicted`：转移频次最高推荐后区（ssq 1 球，dlt 2 球升序空格分隔）
  - `transitions`：第一候选的历史转移次数
  - `probability`：第一候选转移占比百分比字符串（保留 1 位小数）
  - `topCandidates`：前 3 候选数组，每项 `{ ball, label, count, prob }`
- `analysis.front`（对应 `analyzeFrontBalls`）：
  - `hotList`：近 50 期最热前区 Top 6（按 `recentCount` 降序、再按 `count` 降序）
  - `coldList`：当前遗漏最长前区 Top 6（按 `omit` 降序、再按 `count` 升序）
- `analysis.recentDraws`（与小程序 `drawTrendChart` 原始历史输入同序）：
  - 按**最新期在前（降序）**排列的最近 `count` 期数组，每项 `{ issue, date, front, back }`，便于直接对接按降序切片再反转的走势组件。
- `analysis.trend`（已反转为时间正序的走势结构）：
  - `count`：实际返回期数（`Math.min(trendCount, totalIssues)`）
  - `rows`：按**时间正序（从旧到新）**排列的最近 `count` 期记录，每项 `{ issue, date, front, back }`

---

## 五、调用样例与真实响应示例

### 样例 1：双色球全量请求（默认均衡策略）

```http
GET /api/prediction?type=ssq
```

响应示例（其中 `analysis` 数值基于当前本地 2,101 期真实计算，`prediction`/`random` 每次实时抽样）：

```json
{
  "type": "ssq",
  "mode": "all",
  "strategy": "balanced",
  "lottery": {
    "key": "ssq",
    "name": "双色球",
    "shortName": "双色球",
    "frontLabel": "红球",
    "backLabel": "蓝球",
    "frontCount": 6,
    "frontMax": 33,
    "backCount": 1,
    "backMax": 16,
    "bigThreshold": 16,
    "zoneBounds": [11, 22],
    "sumRange": [70, 135],
    "oddRange": [2, 4],
    "bigRange": [2, 4],
    "frontHighOmit": 10,
    "backHighOmit": 15,
    "backOmitCap": 50
  },
  "meta": {
    "totalIssues": 2101,
    "recentWindow": 50,
    "trendCount": 20,
    "latest": {
      "issue": "2026143",
      "date": "2026-12-13",
      "front": ["07", "15", "17", "21", "27", "30"],
      "back": ["14"]
    },
    "earliestDate": "2013-01-01",
    "dataSource": "本地历史档案"
  },
  "strategies": [
    { "key": "balanced", "label": "均衡加权" },
    { "key": "hot", "label": "热号追击" },
    { "key": "cold", "label": "冷号回补" }
  ],
  "prediction": {
    "lotteryType": "ssq",
    "strategy": "balanced",
    "strategyName": "均衡加权算法",
    "strategyDesc": "综合双色球历史频次、近 50 期活跃度与当前遗漏值，并融合马尔可夫链蓝球转移权重及常见形态区间过滤。",
    "front": ["02", "09", "14", "20", "25", "31"],
    "back": ["07"],
    "metrics": {
      "sum": 101,
      "odd": 3,
      "even": 3,
      "oddEvenText": "3:3",
      "big": 3,
      "small": 3,
      "bigSmallText": "3:3",
      "zones": [2, 2, 2],
      "zoneText": "2:2:2",
      "span": 29,
      "serialCount": 0
    },
    "copyText": "【双色球】红球：02 09 14 20 25 31 | 蓝球：07"
  },
  "random": {
    "lotteryType": "ssq",
    "front": ["04", "11", "16", "22", "28", "33"],
    "back": ["09"],
    "attempts": 1,
    "metrics": {
      "sum": 114,
      "odd": 2,
      "even": 4,
      "oddEvenText": "2:4",
      "big": 3,
      "small": 3,
      "bigSmallText": "3:3",
      "zones": [2, 2, 2],
      "zoneText": "2:2:2",
      "span": 29,
      "serialCount": 0
    },
    "copyText": "【双色球】红球：04 11 16 22 28 33 | 蓝球：09"
  },
  "analysis": {
    "back": {
      "hotBall": "01",
      "hotCount": 149,
      "coldBall": "07",
      "coldOmit": 45,
      "recommendedBall": "07",
      "recommendedScore": "92.0",
      "reason": "推荐焦点 07 属于【高频热码】，历史累计出现 139 次（近 50 期出现 1 次），活跃惯性突出，在综合加权模型中排名前列。",
      "gridList": [
        {
          "ball": 1,
          "label": "01",
          "count": 149,
          "recentCount": 2,
          "lastIndex": 2,
          "omit": 2,
          "prob": 7.09,
          "widthPct": 100,
          "isHighOmit": false
        }
      ],
      "highOmitLine": 15,
      "backMax": 16,
      "backLabel": "蓝球"
    },
    "markov": {
      "lastBack": "14",
      "predicted": "07",
      "transitions": 14,
      "probability": "10.9",
      "topCandidates": [
        { "ball": 7, "label": "07", "count": 14, "prob": "10.9" },
        { "ball": 6, "label": "06", "count": 11, "prob": "8.6" },
        { "ball": 1, "label": "01", "count": 9, "prob": "7.0" }
      ]
    },
    "front": {
      "hotList": [
        {
          "ball": 30,
          "label": "30",
          "count": 364,
          "recentCount": 16,
          "lastIndex": 0,
          "omit": 0,
          "prob": 17.33,
          "widthPct": 84,
          "isHighOmit": false
        }
      ],
      "coldList": [
        {
          "ball": 25,
          "label": "25",
          "count": 375,
          "recentCount": 8,
          "lastIndex": 14,
          "omit": 14,
          "prob": 17.85,
          "widthPct": 87,
          "isHighOmit": true
        }
      ]
    },
    "trend": {
      "count": 20,
      "rows": [
        {
          "issue": "2026124",
          "date": "2026-10-29",
          "front": ["03", "11", "17", "22", "23", "29"],
          "back": ["09"]
        }
      ]
    }
  }
}
```

### 样例 2：大乐透仅重算冷号回补预测

```http
GET /api/prediction?type=dlt&strategy=cold&mode=predict
```

返回中 `prediction` 包含 5 个前区 + 2 个后区及对应 `metrics`、`copyText`，`random` 与 `analysis` 为 `null`。

### 样例 3：仅生成一注历史排重随机选号

```http
GET /api/prediction?type=ssq&mode=random
```

返回中 `random` 包含新生成的一注号码（`front`、`back`、`attempts`、`metrics`、`copyText`），`prediction` 与 `analysis` 为 `null`。

### 样例 4：仅读取大乐透深度分析与近 30 期走势（纯确定性接口）

```http
GET /api/prediction?type=dlt&mode=analysis&trendCount=30
```

返回中 `analysis.back.recommendedBall` 为 `"01 07"`（`recommendedScore: "73.7"`），`analysis.markov.predicted` 为 `"06 07"`，`analysis.trend.rows` 包含按时间从旧到新排列的最近 30 期记录，`prediction` 与 `random` 为 `null`。

### 样例 5：三维工作台请求与复制

选号页独立请求随机组合和当前策略，走势页按窗口请求完整分析。切换参数和重试会立即隐藏旧结果，已取消的请求无法更新页面。复制、入篮和模拟预览均使用当前有效组合。选号篮按彩种在浏览器本地保存，模拟预览不写入开奖历史。历史数据无法预测未来。

```js
// 在 web/src/components/PredictionWorkspace.jsx 的 React 组件中调用
const random = usePredictionData(type, 'balanced', { mode: 'random' });
const recommendation = usePredictionData(type, activeStrategy, { mode: 'predict' });
const ticket = recommendation.currentPrediction;
// 仅当 ticket 有效时显示复制按钮
const onCopy = () => copy(formatTicketCopyText(ticket.front, ticket.back, type));
```

---

## 六、边界与算法行为说明

1. **随机性与不可缓存性**：`predictBySimpleAlgorithm` 与 `generateFilteredRandomTicket` 均依赖 `Math.random()`；接口已强制设置 `Cache-Control: no-store`，前端也无需手动拼随机时间戳（若需防御代理可自由附加，但后端仅识别约定参数）。
2. **形态过滤兜底（与小程序完全一致）**：算法推荐最多采样 120 次；前 80 次同时要求「未在历史中出现」且「满足和值/奇偶/大小/三区覆盖≥2」；第 81~120 次放宽形态仅要求不重复历史；若 120 次仍未命中，返回最后一次采样结果。
3. **历史排重上限（与小程序完全一致）**：智能随机选号在命中历史已开出组合时自动重试，最多尝试 5001 次（`attempts > 5000` 跳出）。
4. **空历史 / 极少期数边界**：
   - 0 期历史：`prediction` 为 `null`（与小程序空列表不执行预测一致）；`random` 正常生成；`analysis.back` 为 `null`；`analysis.markov` 返回占位结构（`lastBack: "--", predicted: "--", transitions: 0, probability: "0.0", topCandidates: []`）；`analysis.front` 返回空榜单；`analysis.trend` 返回 `{ count: 0, rows: [] }`。
   - 1 期历史：`analysis.markov` 同样返回占位结构，其余分析与预测均可正常计算且无除零或 `NaN`。
5. **合规提示**：所有统计、马尔可夫链与加权推荐结果均基于历史开奖数据，仅供数据学习与趋势观察参考，前端建议保留与小程序一致的理性购彩提示。

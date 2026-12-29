# 内网迁移清单

适用于从 `facf8d7` 或更早版本升级；若不确定旧版本边界，按旧目录结构迁移即可。四组数据分别选 `local` 或 `mock`。即使已经有 `data/local/`，也要设置来源。

## 1. 更新代码前先保存内网数据

1. 旧版支持 `npm run doctor` 时先运行一次，记下实际使用的文件路径。检查 `.env.local` 和启动脚本中的外部目录、单文件路径。只在浏览器中保存过的航线先导出为 `lanes.json`，新版不会沿用旧缓存键。
2. 将 `.env.local`、现有 `data/local/`、`data/demo/mirofish/local/`、外部路径中的源文件和所有在内网改过的业务文件备份到仓库外。旧版 `data/internal/`、`data/config/` 和 `data/demo/` 的受跟踪样例将移动到 `data/mock/`。
3. 用 `git status --short` 检查受跟踪文件。若有内网修改，建议在干净的新检出目录升级，保留旧目录用于核对。不要将内网文件提交到 Git 或放入 `data/mock/`。若已更新，直接从备份或仍保留的旧目录迁移。

## 2. 整理文件

只迁移要使用内网数据的组。下表目标路径均相对于 **`data/local/`**。已经同名同位置的文件保留。复制前核对目标内容，避免覆盖较新的数据。

| 原文件或识别方式 | 目标路径（MiroFish 为标准名称示例） | 何时需要 |
| --- | --- | --- |
| 事件证据 A，顶层有 `items` | `mirofish/evidence.json` | MiroFish 选 local |
| 图谱 B，有 `graph.nodes`、`graph.edges` 和 `ontology` | `mirofish/graph.json` | 同上 |
| 人设快照 C，有 `profiles`、`snapshot_id`、`graph_fingerprint` | `mirofish/snapshot.json` | 同上 |
| `studio-overlay.json` 或指定的映射文件 | `mirofish/overlay.json` | 可选 |
| 原 `*report*.md` 或指定的 Markdown 报告 | `mirofish/report.md` | 可选 |
| `data/internal/sites.json` 或原本地站点 | `catalog/sites.json` | 业务目录选 local |
| `data/internal/lanes.json`、原本地航线或浏览器导出 | `catalog/lanes.json` | 同上，选择最终要维护的版本 |
| `data/internal/custom-anchors.json` 或原本地自定义锚点 | `catalog/custom-anchors.json` | 同上，无记录填 `[]` |
| 旧 recent-news.json 的 `watchlistTemplates` 数组 | `risk/watchlist.json` | 风险选 local，仅迁移数组 |
| `data/config/newsSources.json` 或原本地来源列表 | `risk/newsSources.json` | 同上 |
| `data/demo/scenario.json` 或原本地情景 | `scenario.json` | 情景选 local |

**MiroFish 三份 JSON 无需改名。** 将旧版 `data/demo/mirofish/local/` 或外部目录中的导出文件直接复制到 `data/local/mirofish/`。已在该目录的文件可保留。设置 `MIROFISH_DATA_SOURCE=local` 后，只扫描该目录第一层，按上表结构识别 JSON。标准文件名仍可用。

- 多个版本按文件修改时间从新到旧尝试，同时间按文件名升序。先选人设快照，再选图谱，最后选证据，采用第一组通过校验的组合。图谱提供 `graph_fingerprint` 时须与快照一致。人设引用的节点和证据必须存在。
- 如果不同批次复用了相同 ID 且没有可比的指纹，校验无法区分批次。建议只放同一批文件，或用 `npm run doctor` 核对实际选中的路径。JSON 语法错误、缺少必需类型或没有兼容组合时会报错，不会切换到 mock。
- 可选映射从 `overlay.json` 和 `studio-overlay.json` 中选最新的，报告从 `*report*.md` 中选最新的（忽略大小写）。两者独立选择，请确认与本批数据配套。其他名称的映射或报告请改成标准名称。

## 3. 调整根目录的 .env.local

**常见组合**为内网图谱、人设、问答和访谈，其他文件仍用仓库样例。以下地址沿用项目示例，请保留内网实际地址。已有自定义存档 ID 时保留原值。

```dotenv
MIROFISH_DATA_SOURCE=local
CATALOG_SOURCE=mock
RISK_SOURCE=mock
SCENARIO_SOURCE=mock

MIROFISH_AGENT_URL=http://10.70.7.15:3000
MULTIMODAL_ROUTER_URL=http://127.0.0.1:4180
```

**如需维护内网航线**，备齐 `catalog/` 的三个文件后改为 `CATALOG_SOURCE=local`。风险和情景按同样方式分别切换。四项省略时各自默认 `mock`。

| 处理 | 变量 |
| --- | --- |
| 删除 | `MIROFISH_DATA_DIR`、`MIROFISH_EVIDENCE_FILE`、`MIROFISH_GRAPH_FILE`、`MIROFISH_SNAPSHOT_FILE`、`MIROFISH_OVERLAY_FILE`、`MIROFISH_REPORT_FILE`。启动脚本和 shell 里也要删除，留空仍会报错 |
| 改值 | `MIROFISH_DATA_SOURCE`、`RISK_SOURCE` 取消 `auto`。原来只靠目录自动发现的组要明确设置为 `local` |
| 按需新增 | `CATALOG_SOURCE` 控制站点、航线和锚点，`SCENARIO_SOURCE` 控制情景 |
| 保留 | `MIROFISH_AGENT_URL`、Router 地址和编译图路径、已有的 `VITE_MIROFISH_SIMULATION_ID` 与 `VITE_MIROFISH_REPORT_ID`。未指定时存档为 `sim_db9f15fe6e75` 和 `report_dc4f5894eba5` |
| 仅有独立推演网关时保留 | `VITE_MIROFISH_BASE_URL`。要让网关配合文件图谱，另设 `VITE_MIROFISH_CATALOG_SOURCE=files` 并确认实体 ID 匹配。仅接问答和访谈时无需这两项 |

## 4. 检查并重启

在仓库根目录运行以下命令。

```bash
npm run doctor
npm run doctor -- --online
```

`--online` 会探测已配置的 Router 和问答上游；配置独立推演网关且页面使用 gateway 图谱时，也会探测该网关。它只确认接口可访问并返回 JSON，不能代替真实问答与角色访谈联调。

对照上面的常见组合，确认输出符合下表。若用 preview 或静态构建，还要用 `npm run doctor -- --mode production` 核对构建配置。

| 检查项 | 预期 |
| --- | --- |
| `MiroFish dataset` | `local`、预期节点和人设数、`references OK`，三份路径都在 `data/local/mirofish/` |
| `Active catalog` | `files` 表示页面读取文件图谱。若显示 `gateway`，页面使用网关图谱 |
| `Simulation` | `mock rules` 表示用当前图谱进行本地三轮推演 |
| `Report & interview` | `proxy`。若显示 `mock API`，检查 `MIROFISH_AGENT_URL` |
| `Lane write-back` | 常见组合写入 `data/mock/catalog/lanes.json`。维护内网航线时必须指向 `data/local/catalog/lanes.json` |

检查通过后，后台服务执行 `npm run service:restart`，前台开发重新执行 `npm run dev`。二者都会同步数据。静态部署执行 `npm run build` 并更新整份产物，旧 `dist/` 仍会按旧文件名加载。以后单独替换静态图谱时使用 `dist/data/mirofish/` 下的五个标准文件名，无需 `report-meta.json`。

刷新页面核对节点、人设和报告，再连续问两次、访谈一个角色，确认通知与正文正常。问答对应指定存档，重新推演或替换 `report.md` 不会改变它。

### 事件与推演共用 evidence.json

每个 items 条目对应一张事件卡片。保留 evidence_id 与 snapshot.json 引用的一致性，图谱内嵌条目不再补缺。原新闻快照的 events 无需迁移。修改后运行 `npm run data:sync`，静态部署需重新构建并同时发布页面和数据。

Mock 与内网都由 Studio 自动关联，无需配置 overlay.json。Studio 用 applies_to.entity_ids 查找图谱节点的编码。直接编码未命中时，沿供应和服务关系查找相邻口岸。标题和摘要按锚点名称及别名识别风险地点，再按运输方式匹配线路暴露。没有可靠位置的事件保留卡片并标注未匹配。

明确封锁或强制绕飞会随事件选择加入避让。通行风险升级等提示可在卡片上勾选，作为路径推演的手动避让条件。正向、需求类事件不产生避让。规则只识别已覆盖的表述，检查卡片后再采用。负向影响按高、中、低分别示例赋分 90、65、35，其余为 0，其他评分因子保持 1。

### 本地三轮试算口径

- 单事件基准先用 delay_days 或 delay_weeks（每周 7 天）。只有运力折减比例时，假设原满载一周货量在折减后的运力下清完，额外天数按 7 / capacity_multiplier − 7 向上取整。多事件的基准延误取最大值，各仓只计传导到本仓的事件。主动与复合分支仍包含情景假设。
- 空运与海运分别传导，可接续公路。线路暴露按目录中的必经、主路径、共用和仅备选区分，不据此直接判定仓库受阻。
- 需求增长按关联交付中心及其下游仓库试算。假设在库数量和安全天数目标不变，覆盖天数按增长比例反向调整，再扣减本仓补货延误。保障资源单列为候选，不自动抵扣延误。
- 图谱关联地点参与影响评估，单凭关联不会生成避让选项。避让按新闻分句匹配，明确禁航、关闭等限制默认勾选，航司暂停经过或通行预警仅建议避让，拥堵、排队等运营风险提供手动选项。改绕目的地不作为受阻地点。评分不改变避让类型，用户可手动调整。关键词规则可能误判，请核对原文。

## 预测市场外网代理

预测市场在开发和预览服务中都使用同源 `GET /api/prediction-markets`。即便本体与线路使用演示数据，报价仍来自真实接口。纯静态托管需另行提供该接口。

在内网启动 Studio 前，通过进程环境或项目根目录的 `.env.local` 指定公司代理。以下地址仅为示例。

```dotenv
http_proxy=http://proxy.example.com:8080
https_proxy=http://proxy.example.com:8080
no_proxy=localhost,127.0.0.1
```

也支持大写变量。两个平台均使用 HTTPS，优先使用 `https_proxy`，缺省时使用 `http_proxy`。代理需允许访问 `gamma-api.polymarket.com:443`、`data-api.polymarket.com:443` 和 `external-api-read.kalshi.com:443`。不要为代理变量添加 `VITE_` 前缀。更改后执行 `npm run service:restart`。

打开「风险感知 → 预测市场」检查采集时间、两个平台的报价及错误提示。接口返回的 `errors` 按查询列出失败项，部分请求失败时仍展示成功的报价。服务端正常缓存 60 秒，有错误时缓存 15 秒。只向外部平台发送预设关键词与系列代码。节点与线路在页面内按当前数据匹配，不上传业务图谱。

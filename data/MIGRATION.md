# 内网迁移清单

适用于从 `facf8d7` 或更早版本升级。新版只读固定文件名，四组数据分别选 `local` 或 `mock`。即使已经有 `data/local/`，也要设置来源。

## 1. 更新代码前先保存内网数据

1. 旧版支持 `npm run doctor` 时先运行一次，记下实际使用的文件路径。检查 `.env.local` 和启动脚本中的外部目录、单文件路径。只在浏览器中保存过的航线先导出为 `lanes.json`，新版不会沿用旧缓存键。
2. 将 `.env.local`、现有 `data/local/`、`data/demo/mirofish/local/`、外部路径中的源文件和所有在内网改过的业务文件备份到仓库外。旧版 `data/internal/`、`data/config/` 和 `data/demo/` 的受跟踪样例将移动到 `data/mock/`。
3. 用 `git status --short` 检查受跟踪文件。若有内网修改，建议在干净的新检出目录升级，保留旧目录用于核对。不要将内网文件提交到 Git 或放入 `data/mock/`。若已更新，直接从备份或仍保留的旧目录迁移。

## 2. 整理文件

只迁移要使用内网数据的组。下表目标路径均相对于 **`data/local/`**。已经同名同位置的文件保留。复制前核对目标内容，避免覆盖较新的数据。

| 原文件或识别方式 | 新路径 | 何时需要 |
| --- | --- | --- |
| 事件证据 A，顶层有 `items` | `mirofish/evidence.json` | MiroFish 选 local |
| 图谱 B，有 `graph.nodes`、`graph.edges` 和 `ontology` | `mirofish/graph.json` | 同上 |
| 人设快照 C，有 `profiles`、`snapshot_id`、`graph_fingerprint` | `mirofish/snapshot.json` | 同上 |
| `studio-overlay.json` 或指定的映射文件 | `mirofish/overlay.json` | 可选 |
| 原 `*report*.md` 或指定的 Markdown 报告 | `mirofish/report.md` | 可选 |
| `data/internal/sites.json` 或原本地站点 | `catalog/sites.json` | 业务目录选 local |
| `data/internal/lanes.json`、原本地航线或浏览器导出 | `catalog/lanes.json` | 同上，选择最终要维护的版本 |
| `data/internal/custom-anchors.json` 或原本地自定义锚点 | `catalog/custom-anchors.json` | 同上，无记录填 `[]` |
| `data/demo/recent-news.json` 或原本地快照 | `risk/recent-news.json` | 风险选 local |
| `data/config/newsSources.json` 或原本地来源列表 | `risk/newsSources.json` | 同上 |
| `data/demo/scenario.json` 或原本地情景 | `scenario.json` | 情景选 local |

MiroFish 原文件可能在 `data/demo/mirofish/local/`、`data/local/mirofish/` 或旧环境变量指定的位置。选择同一批三份 JSON。多个版本不会按修改时间自动选择。报告和映射随该组一起切换。只提供报告也需要同目录的三份 JSON。若要沿用样例中的某一份配套文件，确认内容适用后手动复制到对应位置。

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

对照上面的常见组合，确认输出符合下表。若用 preview 或静态构建，还要用 `npm run doctor -- --mode production` 核对构建配置。

| 检查项 | 预期 |
| --- | --- |
| `MiroFish dataset` | `local`、预期节点和人设数、`references OK`，三份路径都在 `data/local/mirofish/` |
| `Active catalog` | `files` 表示页面读取文件图谱。若显示 `gateway`，页面使用网关图谱 |
| `Simulation` | `mock rules` 表示用当前图谱进行本地三轮推演 |
| `Report & interview` | `proxy`。若显示 `mock API`，检查 `MIROFISH_AGENT_URL` |
| `Lane write-back` | 常见组合写入 `data/mock/catalog/lanes.json`。维护内网航线时必须指向 `data/local/catalog/lanes.json` |

检查通过后，后台服务执行 `npm run service:restart`，前台开发重新执行 `npm run dev`。二者都会同步数据。静态部署执行 `npm run build` 并更新整份产物，旧 `dist/` 仍会按旧文件名加载。以后单独替换静态图谱时使用 `dist/data/mirofish/` 下的五个标准文件名，无需 `report-meta.json`。

刷新页面核对节点、人设和报告，再连续问两次、访谈一个角色，确认通知与正文正常。在线探测不能替代真实问答联调。问答对应指定存档，重新推演或替换 `report.md` 不会改变它。

# Studio 数据目录

**从旧版本升级请先看[内网迁移清单](MIGRATION.md)。** 目录和文件名已改变。只有选为 `local` 的组才读取内网文件。

| 目录 | 内容 | Git |
| --- | --- | --- |
| `data/official/` | 两种环境共用的地理基准 | 跟踪 |
| `data/mock/` | 外网开发与演示样例 | 跟踪 |
| `data/local/` | 内网业务数据，按需创建 | 忽略 |

## 测试数据

`npm test` 固定读取 `data/mock/` 和 `data/official/`，在内存中组装业务包。备选路线测试使用 `src/services/__tests__/fixtures/backup-routes.json` 中的精简路网。无需先运行 `data:sync`，测试不会覆盖内网同步结果。请将内网数据放在 `data/local/`，保留仓库中的 Mock 文件。验证当前配置和实际数据请运行 `npm run doctor` 和 `npm run data:sync`。

## 选择数据

在仓库根目录的 `.env.local` 中按组设置来源。各组默认 `mock`，缺少所选组的必需文件会报错。下表列出标准文件名。仅 `data/local/mirofish/` 支持[按内容识别三份 JSON 和多版本选择](MIGRATION.md#2-整理文件)，另支持 `studio-overlay.json` 和 `*report*.md`。

| 变量 | 两个数据根目录下的相对路径 | 要求 |
| --- | --- | --- |
| `CATALOG_SOURCE` | `catalog/sites.json`、`catalog/lanes.json`、`catalog/custom-anchors.json` | 三份数组。无自定义锚点时第三份填 `[]` |
| `RISK_SOURCE` | `risk/watchlist.json`、`risk/newsSources.json` | 仅配置关键词和来源列表 |
| `SCENARIO_SOURCE` | `scenario.json` | 区域锚点、优先航线与策略 |
| `MIROFISH_DATA_SOURCE` | `mirofish/evidence.json`、`mirofish/graph.json`、`mirofish/snapshot.json` | 必须提供同一组证据、图谱、人设快照 |
| 同上 | `mirofish/overlay.json`、`mirofish/report.md` | 可选。分别提供节点映射和影响评估报告 |

文件结构参考 [mock](mock/)。自定义锚点按 ID 替换或追加到基准记录中。图谱人设的节点引用必须存在，事件卡片和人设引用统一使用 evidence.json，图谱内嵌包仅用于解析引用前缀。同步和浏览器都检查这两类引用。

## 维护与验证

- `npm run doctor` 输出即将同步的文件、开发模式航线写入路径、图谱来源和服务选择。加 `-- --online` 可探测可直连的上游。探测成功只说明对应接口返回了 JSON。
- `npm run data:sync` 根据当前输入和 Router 编译图生成 `src/generated/` 与 `public/data/`。开发、类型检查和构建会自动同步。改动配置后重启服务。默认使用 development 模式，构建使用 production 模式，可用 `npm run doctor -- --mode production` 检查。进程环境变量优先于环境文件。
- 开发服务的 `/api/lanes` 读写 `CATALOG_SOURCE` 指定的整份航线文件。写入 mock 会改变 Git 跟踪的文件。内网编辑前请确认 `Lane write-back` 指向 `data/local/catalog/lanes.json`。保存后重新同步可更新预计算几何。纯静态部署中的编辑保存在浏览器，可导出 JSON。
- `dist/` 包含选中的数据，即使它们被 Git 忽略。分发前确认范围。业务数据变化后重新构建。只有 MiroFish 文件支持直接整组替换 `dist/data/mirofish/` 后刷新，使用表中的标准文件名，同时更新或移除未使用的可选文件。静态主机要单独提供同源 API 代理。

## 服务与文件的关系

- 未设置 `VITE_MIROFISH_BASE_URL` 时，文件图谱和人设参与本地三轮推演。演示规则仍有中东场景假设。启用独立推演网关后，默认从网关取得图谱和人设。若网关支持相同实体 ID，可设置 `VITE_MIROFISH_CATALOG_SOURCE=files` 继续使用文件图谱、人设和 Markdown。构建仍会打包选中的文件组。
- 报告问答和访谈仅走同源 `/api/mirofish/*`。配置 `MIROFISH_AGENT_URL` 时，由 Vite 代理到内网服务的 3000 端口，失败直接反馈。未配置时开发和预览使用 Mock。指定存档 ID 与当前试算独立，替换 Markdown 或重新推演不会更换存档。
- Router 通过 `MULTIMODAL_ROUTER_URL` 指定上游。同步优先读取同级 Router 的 `var/compiled/graph.json`，其次为 `data/compiled/graph.json`。可设置 `MULTIMODAL_ROUTER_DIR` 或 `MULTIMODAL_COMPILED_DIR` 指定位置。

## 公开基准

`data/official/` 的 `anchors.json`、`regions.json`、`countries.geojson` 迁自 `supply-network-reference v1.5.2`，已停止上游同步。企业站点的初始映射来自同一版本，后续由 Studio 维护。分发时保留 [LICENSE](official/LICENSE) 和 [NOTICE](official/NOTICE)，并核对原始快照研究用途和第三方条款。

## 仓库与库存

仓库实体及库存只取所选 MiroFish 图谱。旧版 `scenario.json` 的 `warehouses` 已忽略，可省略。情景策略的覆盖天数、成本、投资等仍是试算参数，不能新增仓库。图谱仓库 ID 用于匹配推演结果，地图位置和策略覆盖仍通过锚点匹配。

按仓库汇总其指向商品的 `STOCKS` 关系。仅计入在手量 `on_hand` 和安全库存 `safety_stock` 非负、周需求 `weekly_demand` 大于零的有效数值记录。同仓各商品须使用统一数量单位。日均出库量按合计周需求除以 7 估算。库存覆盖天数和安全线天数分别用合计在手量和合计安全库存除以日均出库量，保留一位小数。统计范围仅限有效记录，不能代表未提供的商品或单个商品的缺货情况。

无有效库存记录时不计算该仓的库存风险，节点沙盒还要求可定位的锚点。未配置独立网关时，风险等级由本地推演规则给出，预警按安全线加 2 天、红线按安全线试算。报告存档、角色发言和情景参数不作为库存输入。

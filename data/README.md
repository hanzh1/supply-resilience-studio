# Studio 数据资产与运维

`data/official/` 迁自 `supply-network-reference v1.5.2`，已停止上游同步。企业站点初始映射来自同一版本，后续由 Studio 维护。许可与来源声明随快照保留在 [LICENSE](official/LICENSE) 和 [NOTICE](official/NOTICE)。

下表的路径均相对于仓库根目录。

| 目录或文件 | 归属分类 | 更新频率 | 当前维护方式 | 产品化建议 |
| --- | --- | --- | --- | --- |
| `data/official/` | 官方静态 | 极低频 | 固定版本的基准快照，变更经 Git 审核 | 作为带版本的基准数据包管理，保留来源与许可 |
| `data/official/anchors.json` | 官方静态 | 极低频 | 保留标准节点 ID、名称、坐标和编码 | 导入只读基础地理维表，保持节点 ID 稳定 |
| `data/official/regions.json` | 官方静态 | 极低频 | 随基准快照维护区域 ID 和名称 | 导入区域维表并维护节点的区域引用 |
| `data/official/countries.geojson` | 官方静态 | 极低频 | Git 维护边界快照，构建时复制到 `public/data/` | 发布到静态资源 CDN，按版本缓存 |
| `data/official/LICENSE`、`data/official/NOTICE` | 官方静态 | 随许可、归属或基准版本变更 | 保留原始声明 | 纳入数据许可台账，发布时随数据分发 |
| `data/internal/` | 内部主数据 | 中高频 | 当前以 Git 中的 JSON 为主数据 | 由内部主数据服务提供版本、审批和审计 |
| `data/internal/sites.json` | 内部主数据 | 中频 | 审核变更后提交发货地和目的仓的节点映射 | 从 ERP 或仓网主数据系统同步站点及外部编码映射 |
| `data/internal/lanes.json` | 内部主数据 | 中高频 | 未提供本地航线时由开发服务通过 `/api/lanes` 读写 | 对接 TMS 或航线主数据表，记录生效区间和审核历史 |
| `data/internal/custom-anchors.json` | 内部主数据 | 按需，随节点变更 | 用 Git 管理与标准节点同结构的扩展记录，初始为空 | 迁入内部设施表，记录覆盖来源与稳定节点 ID |
| `data/config/` | 运营配置 | 高频 | Git 维护默认运营配置 | 接入配置中心，支持按环境发布和回滚 |
| `data/config/newsSources.json` | 运营配置 | 高频 | 在 JSON 中维护新闻与信号源的默认配置 | 由配置中心管理来源、开关与频道 |
| `data/demo/` | 演示场景 | 随演示版本 | 收口全量演示种子、新闻回放与 MiroFish 三文件（A/B/C） | 缺少本地数据时用于外网演示 |
| `data/demo/mirofish/local/` | 兼容旧目录（Git 忽略） | 按需 | 放置内网真实三份 JSON（文件名任意，按结构自动识别）及可选影响评估报告（文件名含 `report` 的 `.md` 文件） | 内网构建或本地开发零代码替换 |
| `src/generated/referenceBundle.json`、`scenarioBundle.json` | 自动生成 | 随本地数据和 Router 版本 | 由 `npm run data:sync` 生成，Git 忽略 | 用构建流水线发布版本化的业务数据投影 |
| `public/data/countries.geojson`、`country-shapes.json` | 自动生成 | 随官方边界快照 | 保留原始 GeoJSON，地图加载仅含几何数据的 JSON，Git 忽略 | 随静态资源发布并缓存 |
| `public/data/graph/*`、`public/data/mirofish/*`、`public/data/index.json` | 自动生成 | 随 Router 编译图与 MiroFish 数据 | 同步脚本导出，Git 忽略 | 支持静态部署下直接覆盖 `dist/data/mirofish/*.json` |

## 更新流程

1. 更新对应的数据源。自定义节点与 `anchors.json` 使用同一记录结构。同一 `id` 的自定义记录覆盖整条基准记录，新 `id` 则追加到构建产物。
2. 运行 `npm run data:sync`。脚本使用本仓库的数据以及 Router 的编译图生成产物，并记录输入修订号。通过 `MULTIMODAL_ROUTER_DIR` 或 `MULTIMODAL_COMPILED_DIR` 指定 Router 数据位置。
3. 提交源数据变更。上线前按各来源条款确认使用和分发范围，原始快照的研究用途与第三方条款见随附声明。

## 日常接入

在仓库根目录建立 `data/local/`，仅放需要的文件。该目录和 `.env.local` 由 Git 忽略。输入结构与同名样例一致。构建生成的浏览器资源会包含选中的数据，发布前请核对分发范围。

| 本地数据 | 没有本地数据时 | 说明 |
| --- | --- | --- |
| `catalog/lanes.json`、`sites.json`、`custom-anchors.json`（均位于 `catalog/`） | `data/internal/` | 按文件选择。Vite 开发服务读写同一份航线文件，保存整份目录。浏览器缓存按本地航线内容区分。 |
| `risk/recent-news.json` | `data/demo/recent-news.json` | 新闻快照。只替换输入，评分公式不变。 |
| `risk/newsSources.json` | `data/config/newsSources.json` | 来源列表配置。 |
| `scenario.json` | `data/demo/scenario.json` | 区域锚点、优先线路、库存基线、策略配置。演示规则仍包含中东场景假设。 |
| `mirofish/` | `data/demo/mirofish/local/`，然后 `data/demo/mirofish/` | 三份 JSON 按组选择，可另放报告和图谱映射。 |

### 文件与服务如何切换

1. `npm run doctor` 展示下一次同步使用的路径、各能力来源和引用检查结果。它不会读取已部署的 dist，也不会启动服务。用 `npm run doctor -- --online` 额外探测可直连的上游。返回 HTTP 和 JSON 只说明探测接口正常。
2. 同步、诊断和 Vite 都读取 `.env.local`。进程环境变量优先。默认使用 development 模式，构建使用 production 模式。生产模式可单独运行 `npm run data:sync -- --mode production`。
3. `MIROFISH_DATA_SOURCE` 和 `RISK_SOURCE` 各自支持 `auto`（默认）、`local`（必须有本地三文件或新闻快照）和 `mock`（强制样例）。切换文件来源不会关闭已配置的代理或网关。
4. 修改路径后重启开发服务。静态构建的业务数据需重新构建。只部署 dist 时还要为需要的 API 提供同源代理，Vite Mock 中间件不会进入静态产物。

### MiroFish 图谱、人设与报告

- 同步按显式文件变量、`MIROFISH_DATA_DIR`、`data/local/mirofish/`、旧目录的顺序查找。A 证据、B 图谱、C 人设快照按结构识别，文件名任意。每种角色取同目录最新文件。发现不完整的一组、损坏的 JSON 或无法解析的节点与证据引用时会报错。证据允许引用图谱内嵌的证据包。
- 可以用 `MIROFISH_EVIDENCE_FILE`、`MIROFISH_GRAPH_FILE`、`MIROFISH_SNAPSHOT_FILE` 指定文件，其余角色从选中的同一个本地目录读取。可选 `studio-overlay.json` 只取同目录或 `MIROFISH_OVERLAY_FILE`，本地数据不自动混入演示映射。
- 影响评估 Markdown 可以单独提供。优先使用 `MIROFISH_REPORT_FILE`，再按目录优先级取文件名含 report 的最新 .md 文件，忽略大小写。
- 静态发布可以整组替换 `dist/data/mirofish/{evidence,graph,snapshot}.json`。同时更新或移除旧的 `studio-overlay.json`、`report.md`、`report-meta.json`。刷新页面生效。必需文件读取失败会提示重试。
- `VITE_MIROFISH_BASE_URL` 启用独立推演网关。默认图谱和人设来自网关。设 `VITE_MIROFISH_CATALOG_SOURCE=files` 可保留文件图谱、人设和 Markdown，此时需确认网关认识这些实体 ID。网关自带的图谱使用网关返回的线路关系。

### 存档问答和访谈

浏览器仅调用同源 `/api/mirofish/*`。未配置 `MIROFISH_AGENT_URL` 时，Vite 在开发和预览模式使用 Mock。配置后由 Vite 代理到内网服务的 3000 端口，失败直接反馈。存档默认使用 `sim_db9f15fe6e75` 与 `report_dc4f5894eba5`，可在构建前设置 `VITE_MIROFISH_SIMULATION_ID` 与 `VITE_MIROFISH_REPORT_ID`。重新推演或替换 Markdown 不会改变这两个 ID。

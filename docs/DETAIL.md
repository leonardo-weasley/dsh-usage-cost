# 用量成本看板

在输入框下方原有的「Token 用量」胶囊里增加一栏「已用额度」：按**模型**分开展示本次会话的估算成本，并显示**当前模型**每 1M tokens 的 Input / Output / Cache Read / Cache Write 单价。侧边栏「用量价格」页负责价格维护与消费汇总。

## 用量价格页

页面顶部是价格汇总看板（读取本机全部会话日志，按当前价格表计价）：

- **累计消费金额**：全部历史估算总额。
- **时间维度**：今天 / 昨天 / 近 7 天 / 近 30 天 / 本月 / 上月 / 自定义日期；下方显示所选范围的消费金额、API 请求次数、Tokens。
- **消费曲线**：绿色为实际累计消费；虚线右侧的黄色部分是按已发生速度外推到范围结束的**预测**。今天/近 7 天/近 30 天/本月/未来的自定义范围会显示预测。
- **用量详情**：进入所选范围内按模型的明细表（模型、请求、输入、缓存读取、缓存写入、输出、费用），点「费用」表头可在升序/降序之间切换。

价格为手动维护或导入，不调用任何外部接口。

## 用量缓存

看板会按会话把已经提取好的请求样本存到 `$DSH_HOME/usage-cost/usage-samples.json`（与会话日志同源，不含原始文本）：

- 第一次打开（或升级后、出现新会话时）扫描全部会话日志建立缓存；之后打开只检查正在运行的会话是否增长，已结束的会话直接复用缓存，不再重读日志。
- 正在运行的会话直接从内存读取事件，不重新解压日志；当天数据只要会话有新消息就会被重新提取并替换，因此数字会随对话自动更正。
- 看板在浏览器里也会记住每个时间范围上一次的结果：重新打开面板时先立即显示已有数据，再在后台刷新，不会再出现“正在统计…”的空白加载。
- 一个原本正在运行、现在已结束的会话会在关闭后读取一次，补全最后的数据。
- 已从会话列表消失的会话会从缓存中移除；缓存文件损坏时会先另存为 `usage-samples.json.<原因>-<时间戳>` 再重建。

## 价格管理

点击左侧边栏的「用量价格」图标打开管理页（深色模式显示白色图标、浅色模式显示黑色图标，鼠标悬停时变为彩色）：

- 表格列出所有已保存的模型与四项单价，可直接修改后「保存全部」。
- 「新增模型」添加一行；「删除」移除某个模型的价格。
- 「导入价格表」粘贴 JSON 一次导入多个模型（可与已有价格合并）。
- 价格规则：每项最多保留 10 位小数（四舍五入）、必须 ≥ 0；无效或负数自动按 0 处理。

导入格式（键可写 `model` 或 `provider/model`，可省略不适用字段，省略按 0 计）：

```json
{
  "deepseek-chat": { "input": 0.27, "output": 1.1, "cacheRead": 0.07, "cacheWrite": 0.27 },
  "opencode/claude-sonnet-4": { "input": 3, "output": 15, "cacheRead": 0.3, "cacheWrite": 3.75 }
}
```

价格保存在环境变量 `DSH_HOME`（未设置时是 `~/.dsh`）下的 `usage-cost/prices.json`，重启 DSH 仍然保留；文件损坏时会先另存为 `prices.json.<原因>-<时间戳>` 再重建，不会直接覆盖。

## 自定义图标

侧边栏入口的图标定义在 `client.js` 中：`iconUri(color)` 生成一张 SVG 数据 URI，`ICON_MONO_LIGHT` / `ICON_MONO_DARK` / `ICON_COLOR` 分别用于浅色主题、深色主题和鼠标悬停。把 `iconUri` 里的 `<svg>` 换成自己的图形，或把三个常量替换为 PNG/SVG 的 data URI 即可；显示尺寸跟随侧边栏的 16px。

插件管理页的包图标默认没有提供；需要的话，在包根目录放一个图标文件，在 `package.json` 顶层写 `"icon": "./icon.svg"` 并把它加入 `files`。

## 弹窗里的读数

- **总成本**：形如 `US$0.00`（低于 US$0.01 时显示四位小数，如 `US$0.0042`），下面按模型名称逐行列出各自成本；中途切换过模型时各算各的。
- **当前价格**：只列出当前选中模型的四项单价；没有设置时显示 `—`。

## 计算方式与限制

- token 数直接采用会话日志里 provider 上报的 usage（与软件自带的 Token 用量统计同源），不按字符数估算。
- 插件按「提供方 / 模型」把每条 assistant 记录的未缓存输入、缓存读取、缓存写入、输出归集到对应模型，再用价格表里该模型的单价计算成本；总成本是各模型成本之和。
- **这是估算值，不是账单。** 不处理阶梯价、限时折扣、按张计费的图片，也不含标题生成等旁路调用；未设置价格的模型不计入总成本。
- 「性能与用量」设为「精简」时，胶囊仍显示缓存命中率，并且可以点开一个只含「已用额度」的弹窗。
- 会话还没有产生 token 用量时整颗胶囊不显示；发送第一条消息后即可查看。

---

## English

The Token usage popover gains a **Used quota** section: the session's estimated cost split by model, plus the current model's four US$ prices per 1M tokens (input, output, cache read, cache write).

The **Usage prices** page opens with a spend dashboard built from every local session log and the current price table: an all-time total, a range picker (today / yesterday / last 7 days / last 30 days / this month / last month / custom), range spend, API request count, and tokens, plus a cumulative spend chart whose dashed yellow tail is a linear forecast to the end of the range. **Usage details** opens the per-model table for the selected range, with a clickable Cost header that toggles ascending/descending order.

Prices are managed from the **Usage prices** icon in the left sidebar (white on the dark theme, black on the light theme, color on hover): edit the table in place and save, add or delete a model, or paste one JSON table to merge several models at once. Every price keeps **up to 10 decimals**, must be **non-negative**, and an invalid or negative value becomes 0. Keys may be `model` or `provider/model`; omitted fields count as 0. The table persists in `$DSH_HOME/usage-cost/prices.json` (default `~/.dsh`).

Costs use provider-reported token usage from the durable session log, attributed to the provider/model that served each request. Unpriced models show `—` and are excluded from the total. The figure is an estimate, not a bill: discounts, tiered rates, and per-image charges are not modelled.

The dashboard caches per-session request samples in `$DSH_HOME/usage-cost/usage-samples.json`. Closed sessions are reused without rereading logs; a live session is read from memory and refreshed only when its log grows, so today's figures self-correct; a session that was live is finalized once after it closes. A corrupt cache is backed up and rebuilt. The browser also remembers the last result per range, so reopening the panel paints immediately and refreshes in the background.

The sidebar icon is defined in `client.js`: `iconUri(color)` builds an SVG data URI, and `ICON_MONO_LIGHT` / `ICON_MONO_DARK` / `ICON_COLOR` cover the light theme, dark theme, and hover. Replace the `<svg>` inside `iconUri` (or the three constants with PNG/SVG data URIs) to customize it; the size follows the 16px sidebar slot. The Plugins page icon is not shipped; to add one, put an icon file at the package root, add a top-level `"icon": "./icon.svg"` in `package.json`, and include it in `files`.

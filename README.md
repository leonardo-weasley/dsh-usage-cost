# dsh-usage-cost · 用量成本看板

DeepSeek Harness（DSH）插件：在输入框下方的「Token 用量」胶囊里增加一栏「已用额度」，并在左侧边栏「用量价格」页管理模型单价、查看消费汇总。所有数据只留在本机，不发起任何外部网络请求。

[English](README.en.md) · [GitHub 仓库](https://github.com/leonardo-weasley/dsh-usage-cost)

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.1-4D6BFE.svg)](https://github.com/deepseek-ai/deepseek-harness)

## 功能

- **对话胶囊的「已用额度」**：按模型拆分本次会话的估算成本，并显示当前模型的四项单价（Input / Output / Cache Read / Cache Write，单位 US$ / 1M tokens）。「性能与用量」设为精简时，仍可打开只含这一栏的弹窗。
- **侧边栏「用量价格」页**：
  - 顶部消费看板：累计总额、时间范围（今天 / 昨天 / 近 7 天 / 近 30 天 / 本月 / 上月 / 自定义）、所选范围的消费金额、API 请求数与 Tokens。
  - 累计消费曲线：绿色为实际；黄色虚线是按当前速度外推到范围结束的预测。鼠标悬停显示对应时段的金额与累计值，预测段同样可悬停；前段若长时间为 0 会自动压缩，突出有用量的部分。
  - 用量详情：所选范围内按模型列出请求数、未缓存输入、缓存读取、缓存写入、输出与费用，可按费用排序。
  - 模型单价编辑：表格内直接修改并保存，可新增 / 删除模型，也可粘贴 JSON 一次导入多个模型（与已有价格合并）。
- **打开更快**：已结束会话的请求样本缓存在本机；运行中的会话直接从内存读取。看板先显示上次结果，再在后台刷新。
- **单价规则**：每项最多 10 位小数、必须 ≥ 0；无效或负数按 0 处理。

## 环境

- 在 DeepSeek Harness `0.3.0-rc.1` 上测试过。
- 需要 DSH 的插件系统（Desktop 或 web profile 均可）。

## 安装

直接安装 GitHub 仓库：

```bash
dsh plugin --profile <profile> add github:leonardo-weasley/dsh-usage-cost
```

本地开发安装：

```bash
git clone https://github.com/leonardo-weasley/dsh-usage-cost
dsh plugin --profile <profile> add ./dsh-usage-cost
```

（第二条命令在克隆出的 `dsh-usage-cost` 目录的上一级执行。）

安装后在插件页确认 `usage-cost` 已启用，重启 / 刷新 DSH。之后：

- 对话输入框下方出现带「已用额度」的「Token 用量」胶囊；
- 左侧边栏出现「用量价格」入口。

> Desktop 的 profile 由桌面端管理；也可以直接在插件管理界面按本地目录或包安装。

## 使用

- **价格**：打开左侧边栏「用量价格」，在「模型价格」里维护四项单价（每 1M tokens 的 US$）。模型键可写 `model` 或 `provider/model`。
- **看板**：管理页顶部即消费看板；点「用量详情」进入按模型明细。
- **对话胶囊**：点开「Token 用量」胶囊即可看到「已用额度」一栏。

### 价格导入格式

```json
{
  "deepseek-chat": { "input": 0.27, "output": 1.1, "cacheRead": 0.07, "cacheWrite": 0.27 },
  "opencode/claude-sonnet-4": { "input": 3, "output": 15, "cacheRead": 0.3, "cacheWrite": 3.75 }
}
```

字段可省略（按 0 计）。

## 数据与隐私

- `$DSH_HOME/usage-cost/prices.json`：单价表（`DSH_HOME` 默认是 `~/.dsh`）。
- `$DSH_HOME/usage-cost/usage-samples.json`：从本机会话日志提取的请求样本缓存（时间、provider/model、各类 token 数），不含对话正文，用于加快看板加载。
- 插件只读取本机会话日志与本机价格表，不调用外部接口，也不会上传任何数据。
- 价格表损坏时会先另存为 `prices.json.<原因>-<时间戳>` 再重建，不会直接丢弃。

## 计算说明

- token 数取会话日志中 provider 上报的 usage，与 DSH 自带的 Token 用量统计同源。
- 按 provider/model 归集 token 后，用对应单价计算；未设置价格的模型显示 `—`，不计入总成本。
- **这是估算值，不是账单**：不处理阶梯价、折扣、按张计费的图片等。
- 会话还没有 token 用量时，整颗胶囊不显示。

## 自定义图标

侧边栏入口的默认图标是 `client.js` 里内置的硬币 SVG 数据 URI，按主题/悬停切换三态：

- `ICON_MONO_LIGHT`：浅色主题（默认 `#202124`）
- `ICON_MONO_DARK`：深色主题（默认 `#ffffff`）
- `ICON_COLOR`：鼠标悬停（默认 `#3b82f6`）

要换成自己的图标，在 `client.js` 中搜索 `iconUri`：

- 修改 `iconUri` 里的 `<svg>` 内容（目前是一个带 `$` 的硬币），或把三个 `ICON_*` 常量直接替换成自己的图片地址，例如 `data:image/png;base64,...` 或 `data:image/svg+xml,...`。
- 显示尺寸跟随 `.uc-nav` 的 16px 与 DSH 侧边栏，无需额外处理。
- 如果希望插件管理页也显示图标：在包根目录放一个图标文件，在 `package.json` 顶层加 `"icon": "./icon.svg"`（或导出 `"./icon": "./icon.svg"`），并把该文件加入 `files`。
- 图标数据随插件本地加载，运行时不联网。

## 开发

- `index.js`：Host 端（价格表读写、会话用量、看板汇总与缓存）。
- `client.js`：客户端（React；无构建步骤，直接编辑即可）。
- `docs/DETAIL.md`：更详细的功能与行为说明（中英）。
- 修改后重新加载插件（或重装 / 重启 DSH）并刷新页面。

## License

MIT，见 [LICENSE](LICENSE)。

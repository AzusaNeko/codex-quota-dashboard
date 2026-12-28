# Codex 额度看板 · Codex Quota Dashboard

[下载 Windows / macOS 桌面版](https://github.com/AzusaNeko/codex-quota-dashboard/releases/latest) · [版本记录](https://github.com/AzusaNeko/codex-quota-dashboard/releases) · [MIT](LICENSE)

通过 Windows 或 macOS 悬浮条查看官方周额度与本机 Token 用量，用重置日历对比每轮实际 Token、按 API 价格折算的人民币金额和满周估算。支持提前重置、跨月记录和 CSV 导出，无需提供密钥。独立社区项目，与 OpenAI 无隶属关系。

A Windows and macOS desktop widget and local dashboard for Codex usage. Compare reset windows, review sample gaps and export usage history without providing an API key. The interface is in Simplified Chinese. Estimates are derived from local logs and can differ from account-wide usage.

## 快速开始

| 平台 | 下载文件后缀 | 安装方法 |
| --- | --- | --- |
| Windows x64 | `-win-x64.exe` | 运行安装程序，当前用户安装 |
| Apple 芯片 Mac | `-mac-arm64.dmg` | 打开镜像，将 Codex Quota 拖入「应用程序」 |
| Intel Mac | `-mac-x64.dmg` | 同上 |

1. 从 Releases 选择对应安装包，无需单独安装 Node.js。Mac 版使用 ad hoc 签名，暂未经过 Apple Developer ID 签名和公证，Gatekeeper 可能阻止打开。请遵循 [Apple 安全说明](https://support.apple.com/102445) 和设备管理要求。
2. 在 Windows 双击桌面「Codex 额度看板」，在 Mac 打开「应用程序」中的 Codex Quota。拖动调整悬浮条位置，双击用量区域展开，点击日期打开重置日历。蓝色为根据本机记录推算的重置日，绿色虚线为预计下次重置日。
3. 在「设置与更新」里选择是否随系统登录启动。右键悬浮条可切换置顶、紧凑模式、恢复位置或退出。每次启动悬浮条默认置顶。临时取消置顶后，点看板右上角「恢复置顶」即可重新置顶并收起看板。最小化、关闭主窗口或在托盘收起看板会保留本次取消置顶的状态。
4. 选择账号分组和套餐，在图表或表格中点击一个周期查看有效样本、跳过的百分点、模型明细及按日用量。导出范围跟随当前筛选。

## Tibo 公开消息（桌面版，可选）

从首页的 Tibo.watch 入口或「设置与更新」启用。每 5 分钟匿名读取 [Tibo.watch 公开接口](https://tibo.watch/api/signals)，不发账号、密钥、Cookie、会话内容或 Token 数。第三方服务会看到网络地址。仅接收匹配 @thsottiaux 原帖链接和 ID 的记录。此来源独立于 OpenAI，可能出现转载延迟、误判或遗漏，详见[来源说明](https://tibo.watch/about)。

- 悬浮条将个人预计重置和公开预告分开显示。点击 Tibo 进入消息列表，可看中文规则要点、原帖摘录或第三方摘要、原帖链接与北京时间。只对可明确解析且仍有效的时间提供倒计时。日历按明确目标日标注预告，无目标日的消息按发帖日展示。橙点为有效预告，紫点为重置卡，灰点为其他、过期或待核实消息。
- 新预告、提前约一小时、公开完成消息、重置卡或变更可收到系统通知。首次同步不追发历史通知，系统休眠、离线或通知权限限制可能导致延迟或错过。个人新周期提示要求同账号、同套餐的两次官方采样在 24 小时内，结束时间变化超过 2 分钟且用量比例下降。
- 接口失败时保留上次快照，最多退避至一小时。失败或快照超过 15 分钟时暂停预告及提醒。缓存保存在本机应用数据目录 public-signals-v1.json，最多 80 条。关闭同步后不再访问此接口。
- 公开消息不修改个人余额、重置窗口、额度统计和估算。中文要点基于明确的消息类型和时间规则生成，不提供逐字翻译。

## 账号分组与最小化

点账号选择框旁的编辑按钮，可以为每组设置只保存在本机的名称、显示未识别套餐、关闭推断合并。默认分开个人与团队，隐藏缺少套餐标识的历史分组。若只有未识别记录，仍显示该组。首次升级会重建匿名索引，不修改原始会话。

对切换工作区后沿用旧对话的情况，优先采用调用记录中明确的账号标识。若历史上只有创建者标识，仅在同一用户、同团队套餐、同一秒重置、存在跨套餐切换证据、候选团队唯一且至少三个不同用量进度在一分钟内分别一致时，才推断并归入团队周期。相冲突的明确标识不合并。推断合并可在分组管理中关闭，原始记录仍可查看。

右侧两键竖排，上方「－」最小化，下方斜箭头展开。展开后点右上角「设置与更新」，可以调整置顶和紧凑模式、恢复默认位置，点「显示悬浮条」按当前设置收起看板。点击悬浮条右侧的「－」或右键选择最小化即可隐藏悬浮条。后台同步、通知和更新仍会继续。点击 Windows 托盘或 macOS 菜单栏图标即可恢复，再次打开应用也可恢复。退出看板请使用菜单的「退出看板」。

## 同模型对比

在顶部选择「同模型对比」，选定一个模型后，把希望比较的重置周期分别勾选到基准组、对照组。每组可选多轮，同一轮不能重复归组。选择按账号分组及模型保存在本机，支持交换两组、清空、恢复推荐和导出 CSV。

- 首次打开默认选择有有效样本的最近一轮为对照组，优先挑选另一套餐中最近两轮有效样本至少 5 点且缺口较少的记录作基准。没有合适的跨套餐组合时，选前一轮对比。也可以自由比较同套餐的多轮。
- 只统计有效且完全由同一模型产生的 1% 区间。混用多模型的百分点无法精确分摊，排除并标明数量。自动审查不参与；主界面历史总量仍包含所有模型的计量调用。
- 每 1% Token = 组内各轮有效 Token 之和 ÷ 有效百分点总数。满周乘 100，月估算乘 4.33。变化按对照相对基准计算；缓存命中率的差值以百分点显示。无定价模型仍可比较 Token。
- Credits 参照[标准速度费率](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business)分别计算输入、缓存和输出，API 等值另计长上下文。两者均为按本机样本外推的参考值，无法证明官方套餐配额变动。

## 双数据源

桌面版默认调用已安装、已登录的 [Codex CLI](https://learn.chatgpt.com/docs/app-server)，经本地标准输入输出读取 `account/rateLimits/read`，并监听额度变化通知。只读取周进度、套餐、重置时间以及用于匹配的账号标识。不调用模型、不开启新对话，不读取或拷贝认证文件。CLI 自身会使用登录会话连接 OpenAI。每分钟查询，失败时最多退避五分钟，未安装或不可用时仍可查看本机统计。自定义 CLI 可通过 `CODEX_QUOTA_CLI` 指定可信的绝对可执行文件路径。Mac 从访达启动时请确保 CLI 位于常用路径。

在「设置与更新」可以独立关闭官方查询和低额度通知。官方读数记录在应用数据目录的 `official-usage-v1.jsonl` 中，包含时间、账号摘要、用量比例、套餐及重置窗口，无原始账号信息。历史不会上传。网页版只读本地记录。

- 绿色表示官方读数，蓝色表示本地记录。可查看最近一小时、24 小时和本轮趋势。跳变、两次官方采样间无对应本机调用的进度增长不参与满周估算，数据不足时无法区分其他设备、网页消耗或延迟上报。
- 近期速度按最长 60 分钟连续观测的百分点变化折算，样本不足 10 分钟、读数过期或中断时暂不预测。根据当前速度计算预计用完时间，重置前预计用不完时直接标明。
- 旧周期剩余以最后观测为准。未用 Token 和人民币为估算，不能结转或兑现。相邻周期比较的是按本机工作负载估算的满周 Token，不代表官方配额增减。
- 剩余不高于 20%、10%、5% 时提醒。同一账号同一轮每档一次，跨多档时只发最紧急一档，下一轮重新计数。系统通知展示取决于系统授权与勿扰设置。

## 怎样理解数字

| 指标 | 计算方法 |
| --- | --- |
| 剩余百分比 | 优先采用匹配账号和窗口的官方读数，否则使用最近记录。没有近期记录时可能滞后。 |
| 本轮 Token | 按累计计数去重，输入已包含缓存，输出已包含推理。自动审查另列。 |
| 满周估算 | 有效区间的本机 Token 合计 ÷ 有效百分点数 × 100。忽略不完整的首尾、非连续跳变、无调用和超过三小时的区间。 |
| 可信度 | 0 点不估算，1–4 点低，5–19 点中等，20 点起较高。跳过点数多于有效点数的四分之一时另标记缺口。分档仅表示样本量。 |
| API 等值 | 按请求分别计算普通输入、缓存输入、输出和长上下文价格，可设置汇率。基准不含加速、工具和额外写入费用。 |

周窗口按预定重置时间聚合，容许两分钟抖动。起点由窗口结束时间减七天推算。其他设备、ChatGPT 共享用量和速度模式都可能影响结果，无法还原没有记录的完整周期。估算不代表官方固定额度、余额或真实账单。

模型单价见 [periods.cjs](periods.cjs)，基准日为 2026-12-28。参阅 [OpenAI API 价格](https://developers.openai.com/api/docs/pricing) 和 [共享用量说明](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)。

## 隐私与更新

应用从 `CODEX_HOME` 或当前用户的 `.codex` 读取 sessions 与 archived_sessions，包括压缩归档。统计索引放在 Windows 的 `%LOCALAPPDATA%\QuotaLocal\v2` 或 Mac 的 `~/Library/Caches/QuotaLocal/v2`，不在索引中保存对话正文或 API 密钥。请妥善保管本机缓存及导出文件。桌面版无需本地 HTTP 服务。

自动更新默认开启。启动后和每 6 小时读取本仓库最新正式版中对应操作系统及架构的签名清单，访问 GitHub 及其资源服务器，不上传本机统计或会话。只有通过内置 Ed25519 公钥验签、版本比较、大小和 SHA-256 校验后才可安装。Windows 可点「立即重启更新」，也可选择托盘的「更新并退出」。Mac 自动检查并下载，通过验证后点击「打开更新镜像」，在访达中拖动替换应用。已关闭自动更新时可手动检查。离线可继续使用看板。签名用于应用内验证，安装程序没有 Windows Authenticode 证书。

## 开发与构建

- 运行网页版需要 Node.js 24，执行 `node server.cjs` 后访问 `http://127.0.0.1:47821/`。运行 `node --test dashboard.test.cjs` 执行合成数据测试。请勿提交本地快照、会话或私钥。
- Windows 打包使用 PowerShell 7、7-Zip、Node.js 24、Electron 43.4.1 x64、electron-builder 的 winCodeSign 2.6.0 和 NSIS 3.0.4.1。先运行 `pwsh -File prepare-build.ps1` 从上游下载并校验构建工具。已有对应 electron-builder 缓存时可直接构建。
- 在空白构建目录运行以下命令。生成物仅含应用文件和运行环境。

```powershell
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
./build-desktop.ps1 -Stage "$PWD/dist/runtime" -Output "$PWD/dist/CodexQuota-$v-win-x64.exe"
```

- 在 Apple 芯片或 Intel 的 macOS 主机上安装 Node.js 24 及 Xcode Command Line Tools，运行 `bash build-mac.sh`，脚本按本机架构构建并验证 DMG。

## 自动发布

将 package.json 中的稳定版号提高并推送到 main。工作流同时支持推送对应的 vX.Y.Z 标签或在 Actions 中手动运行。使用同一份源码在 Windows、Apple 芯片 Mac、Intel Mac 上分别构建。三个任务通过后再签署清单并上传同一份草稿，校验 GitHub 返回的附件摘要后转为正式版。已发布的版本不会被覆盖。只有发布任务有写权限和签名密钥。

1.4.0 是一次性迁移版本。它的 update.json 由原 Windows 发布者在本地签署，供 1.3.x 客户端升级。之后的版本自动沿用该兼容入口。1.4.0 及更新的客户端使用独立的 update-win-x64.json、update-mac-arm64.json、update-mac-x64.json，公钥在 ci-public.pem。请保留 1.4.0 的附件。

分叉项目应更换仓库地址、标识、安装目录和公钥，创建自己的仓库签名密钥 CODEX_QUOTA_RELEASE_KEY（Ed25519 PKCS#8 DER 的 Base64），并移除原项目专用的 1.3.x 迁移步骤。不要提交私钥。release-key.ps1 与 sign-release.cjs 仅用于旧版兼容。

源码采用 MIT 许可证。安装包保留 Electron 和 Chromium 组件的许可证。

若 GitHub 的 Apple 芯片运行器持续缺货，可在 Actions 手动运行时选择 cross_arm，或将仓库变量 QUOTA_CROSS_ARM_VERSION 设为目标版本号（例如 1.5.0）。仅在明确启用时使用 Intel Mac 交叉构建 ARM64 包，保留原架构 Electron、架构验证、签名、挂载和资源核对。界面测试在 Intel 运行，不能替代最终 ARM64 包在真机上的启动验证。其他版本默认仍使用原生运行器。

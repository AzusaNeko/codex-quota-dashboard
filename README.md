# Codex 额度看板 · Codex Quota Dashboard

[下载 Windows x64 桌面版](https://github.com/AzusaNeko/codex-quota-dashboard/releases/latest) · [版本记录](https://github.com/AzusaNeko/codex-quota-dashboard/releases) · [MIT](LICENSE)

通过 Windows 悬浮条查看本机最后记录的剩余额度，用重置日历对比每轮实际 Token、按 API 价格折算的人民币金额和满周估算。支持提前重置、跨月记录和 CSV 导出，无需提供密钥。独立社区项目，与 OpenAI 无隶属关系。

A Windows desktop widget and local dashboard for Codex usage. Compare reset windows, review sample gaps and export usage history without providing an API key. The interface is in Simplified Chinese. Estimates are derived from local logs and can differ from account-wide usage.

## 快速开始

1. 在 Releases 下载最新的 `CodexQuota-版本号-win-x64.exe` 并运行。安装范围为当前 Windows 用户。无需单独安装 Node.js。
2. 双击桌面「Codex 额度看板」。拖动调整悬浮条位置，双击用量区域展开，点击日期打开重置日历。蓝色为根据本机记录推算的重置日，绿色虚线为预计下次重置日。
3. 在「启动与更新」里选择是否随 Windows 登录启动。右键悬浮条可切换置顶、紧凑模式、恢复位置或退出。关闭主窗口会收回悬浮条。
4. 选择账号分组和套餐，在图表或表格中点击一个周期查看有效样本、跳过的百分点、模型明细及按日用量。导出范围跟随当前筛选。

## 怎样理解数字

| 指标 | 计算方法 |
| --- | --- |
| 剩余百分比 | 使用本机最后观测到的周窗口读数。没有近期记录时可能滞后。 |
| 本轮 Token | 按累计计数去重，输入已包含缓存，输出已包含推理。自动审查另列。 |
| 满周估算 | 有效区间的本机 Token 合计 ÷ 有效百分点数 × 100。忽略不完整的首尾、非连续跳变、无调用和超过三小时的区间。 |
| 可信度 | 0 点不估算，1–4 点低，5–19 点中等，20 点起较高。跳过点数多于有效点数的四分之一时另标记缺口。分档仅表示样本量。 |
| API 等值 | 按请求分别计算普通输入、缓存输入、输出和长上下文价格，可设置汇率。基准不含加速、工具和额外写入费用。 |

周窗口按预定重置时间聚合，容许两分钟抖动。起点由窗口结束时间减七天推算。其他设备、ChatGPT 共享用量和速度模式都可能影响结果，无法还原没有记录的完整周期。估算不代表官方固定额度、余额或真实账单。

模型单价见 [periods.cjs](periods.cjs)，基准日为 2026-12-28。参阅 [OpenAI API 价格](https://developers.openai.com/api/docs/pricing) 和 [共享用量说明](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)。

## 隐私与更新

应用从 `CODEX_HOME` 或当前用户的 `.codex` 读取 sessions 与 archived_sessions，包括压缩归档。统计索引放在 `%LOCALAPPDATA%\QuotaLocal\v1`，不在索引中保存对话正文或 API 密钥。请妥善保管本机缓存及导出文件。桌面版无需本地 HTTP 服务。

自动更新默认开启。启动后和每 6 小时读取本仓库最新正式版的 update.json，访问 GitHub 及其资源服务器，不上传本机统计或会话。只有通过内置 Ed25519 公钥验签、版本比较、大小和 SHA-256 校验后才可安装。可点「立即重启更新」，也可选择托盘的「更新并退出」。已关闭自动更新时可手动检查。离线可继续使用看板。签名用于应用内验证，安装程序没有 Windows Authenticode 证书。

## 开发与构建

- 运行网页版需要 Node.js 24，执行 `node server.cjs` 后访问 `http://127.0.0.1:47821/`。运行 `node --test dashboard.test.cjs` 执行合成数据测试。请勿提交本地快照、会话或私钥。
- Windows 打包使用 PowerShell 7、7-Zip、Node.js 24、Electron 43.4.1 x64、electron-builder 的 winCodeSign 2.6.0 和 NSIS 3.0.4.1。先运行 `pwsh -File prepare-build.ps1` 从上游下载并校验构建工具。已有对应 electron-builder 缓存时可直接构建。
- 在空白构建目录运行以下命令。生成物仅含应用文件和运行环境。

```powershell
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
./build-desktop.ps1 -Stage "$PWD/dist/runtime" -Output "$PWD/dist/CodexQuota-$v-win-x64.exe"
```

### 发布维护

分叉发布前将 updates.cjs 的仓库地址改为自己的地址、替换公钥、调整应用标识及安装位置。用 `./release-key.ps1 -Generate` 初始化发布密钥。私钥只保存在当前发布者的 Windows 用户目录并由 DPAPI 保护，请自行安全备份。不要在每次发布时重新生成。普通用户无需生成密钥。

更新 package.json 中的版本号，构建后运行 `./release-key.ps1 -Installer "$PWD/dist/CodexQuota-$v-win-x64.exe" -Manifest "$PWD/dist/update.json"`。将安装包与签名清单一同上传到标签 `v版本号` 对应的正式 Release。保留稳定版标签与附件名，发布前先测试。

源码采用 MIT 许可证。随安装包分发的 Electron 和 Chromium 组件保留各自许可证。

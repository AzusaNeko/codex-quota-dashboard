### 1.5.0 · 双数据源额度看板

- 官方 Codex App Server 周进度与本机 Token 关联，自动回退和缺口提示。
- 额度变化曲线、每小时消耗速度、耗尽预测、历史周期末次剩余和满周环比。
- 20%、10%、5% 本机提醒，支持关闭和按周期去重。使用官方数据需本机已安装并登录 Codex CLI，纯本机模式仍可用。

### 下载与安装

- **Windows 64 位**：选择 `win-x64.exe`。已有旧版请先从悬浮条菜单退出，或通过应用内更新。
- **Apple 芯片 Mac（M 系列）**：选择 `mac-arm64.dmg`。
- **Intel Mac**：选择 `mac-x64.dmg`。

打开 Mac 镜像后，将 Codex Quota 拖到「应用程序」。Mac 版采用 ad hoc 签名，尚未经过 Apple Developer ID 签名和公证，系统可能拦截首次启动。请遵循 [Apple 安全说明](https://support.apple.com/102445)。Windows 安装包未使用 Authenticode 证书。

各平台均支持本机用量统计、重置日历、桌面悬浮条和按样本动态估算。自动更新清单由应用读取，无需手动下载 JSON。可用 SHA256SUMS.txt 核对安装文件。

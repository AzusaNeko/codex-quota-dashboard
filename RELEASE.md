### 2.0.0 · 迁移到 Tauri

- Windows 使用原生悬浮条，展开看板时再启动 WebView2。macOS 采用系统 WKWebView。关闭看板后保留 10 秒快速重开时间。
- 保留官方与本机用量、额度重置和同模型对比、项目和模型双向统计、人民币折算、CSV、日历、提醒、Tibo.watch 和应用内更新。
- 沿用原来的用户目录、计量缓存及签名更新通道。首次打开尝试迁移旧版偏好。Windows 需要 Edge WebView2，Mac 需要 macOS 13.5 或更高版本。升级前退出旧程序，Mac 升级后请核对登录启动设置。

### 下载与安装

- **Windows 64 位**：选择 `win-x64.exe`。已有旧版请先从悬浮条菜单退出，或通过应用内更新。
- **Apple 芯片 Mac（M 系列）**：选择 `mac-arm64.dmg`。
- **Intel Mac**：选择 `mac-x64.dmg`。

打开 Mac 镜像后，将 Codex Quota 拖到「应用程序」。Mac 版采用 ad hoc 签名，尚未经过 Apple Developer ID 签名和公证，系统可能拦截首次启动。请遵循 [Apple 安全说明](https://support.apple.com/102445)。Windows 安装包未使用 Authenticode 证书。

各平台均支持本机用量统计、重置日历、桌面悬浮条和按样本动态估算。自动更新清单由应用读取，无需手动下载 JSON。可用 SHA256SUMS.txt 核对安装文件。

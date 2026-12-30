## Codex 额度看板 2.1.0

### 项目用量

- 选择 Token 用量、请求次数或缓存命中率，同一张日历会更新色阶和排名，保留选中的项目、模型与时间范围。点日期可查看当日明细和项目排名。
- 点指标下方的圆形箭头，展开新增输入、输出、缓存写入和缓存命中。将鼠标停在数字上可查看完整数值。缓存命中率平时显示两位小数，悬停、详情和 CSV 保留四位。
- 缓存写入量取自日志的独立计数字段，不重复计入总量。日志未提供时显示「—」，明确为零才显示 0。

### 界面与悬浮窗

- 启用飞燕图标。Windows 版将窗口控制按钮整合到看板顶栏，修复窄窗口侧栏遮挡、最小化后窗口变小和悬浮条不可见的问题。窗口已占满工作区时，双击顶栏也能正确切换最大化和还原图标。
- 在「设置与更新」调整悬浮窗背景、透明度及文字颜色。可选择标准、减少或关闭界面动效。背景模糊效果取决于系统支持。
- 额度概览增加今日累计和下次重置，重置日历和同模型对比可从顶栏打开。改进刚归零时连续零用量读数的合并显示。

### 下载与升级

| 设备 | 安装包 |
| --- | --- |
| Windows x64 | [CodexQuota-2.1.0-win-x64.exe](https://github.com/AzusaNeko/codex-quota-dashboard/releases/download/v2.1.0/CodexQuota-2.1.0-win-x64.exe) |
| Mac（Apple 芯片） | [CodexQuota-2.1.0-mac-arm64.dmg](https://github.com/AzusaNeko/codex-quota-dashboard/releases/download/v2.1.0/CodexQuota-2.1.0-mac-arm64.dmg) |
| Mac（Intel） | [CodexQuota-2.1.0-mac-x64.dmg](https://github.com/AzusaNeko/codex-quota-dashboard/releases/download/v2.1.0/CodexQuota-2.1.0-mac-x64.dmg) |

可在「设置与更新」中检查更新。手动升级前请先从悬浮条或托盘菜单退出旧版。沿用原有本地数据和偏好，首次启动会重新读取本机日志补建计量索引，可能比平时稍慢。

Mac 需要 macOS 13.5 或更高版本。打开镜像后，将 Codex Quota 拖入「应用程序」替换旧版。Mac 安装包使用临时签名（ad hoc），未使用 Apple Developer ID 签名或公证，系统可能阻止打开。Windows 安装包未使用 Authenticode 证书。各平台的应用内更新均验证签名清单和 SHA-256。

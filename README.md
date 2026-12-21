# Token监测 · Token Monitor for Codex

**Codex Token 用量监控、周额度预测与模型指纹对照**，支持 Codex 侧栏与 Windows 桌面手动开关。

A local Codex usage monitor for Windows. Track token usage, five-hour and weekly quotas, output speed, and model fingerprints when available. No npm dependencies.

[中文主页](https://darkbobi.github.io/Token-Monitor/) · [English guide](https://darkbobi.github.io/Token-Monitor/en/) · [下载 v3.1.0 ZIP](https://github.com/darkbobi/Token-Monitor/archive/refs/tags/v3.1.0.zip) · [版本说明](https://github.com/darkbobi/Token-Monitor/releases/tag/v3.1.0) · [MIT](LICENSE)

[![Token Monitor for Codex 演示图，含虚构的额度和速度示例](docs/cover.png)](https://darkbobi.github.io/Token-Monitor/)

## 如何安装

准备 Windows 10 / 11 x64、[Node.js 24](https://nodejs.org/) 和已登录的 Codex 客户端。请先完成一次任务，让本机生成用量日志。Windows 桌面开关和托盘需要系统 .NET Framework 编译器及默认安装在 Program Files 的 Node.js。

解压 ZIP，在含有 `install.ps1` 的目录中打开 PowerShell，检查[安装脚本](install.ps1)后选择一种方式。

| 命令 | 效果 |
| --- | --- |
| `.\install.ps1 -Desktop` | 安装技能及「Token监测」桌面快捷方式。双击启动，再双击停止。无需登录自启 |
| `.\install.ps1` | 只安装 Codex 技能和网页面板 |
| `.\install.ps1 -Tray` | 额外编译托盘程序，手动运行安装目录下的 `scripts\TokenTray.exe` |
| `.\install.ps1 -FollowChatGPT` | 可选登录联动，添加当前用户的启动快捷方式并立即启动助手 |

重开 Codex，在目标对话输入 **`$token-monitor`**，可在侧栏查看该对话的任务。桌面模式优先展示正在进行的主任务，多个任务同时运行时优先选择最新开始的任务。点击右上角电源按钮可停止本机服务。启用了托盘或登录联动的用户需先退出托盘，以免助手重新启动服务。

登录联动只适用于能识别到 `OpenAI.Codex` 安装目录和 `ChatGPT.exe` 的 Windows 版本，不能和 `-Desktop` 同时安装。助手会在 ChatGPT 运行期间维持服务。普通模式关闭所有页面和托盘后，服务空闲约 15 分钟会退出。

### 只想先试用

```powershell
git clone https://github.com/darkbobi/Token-Monitor.git
Set-Location Token-Monitor
node .\scripts\open.cjs
```

在浏览器打开终端返回的完整地址。端口为 `127.0.0.1:47683`。旧书签显示「连接被拒绝」时，可再次运行启动命令。

<a id="upgrade"></a>

## 旧版升级和卸载

1. 若启用过联动，按 Win + R 输入 `shell:startup`，移除 `ChatGPT Token Monitor.lnk`。退出托盘和面板，等待旧服务停止。
2. 把 `%USERPROFILE%\.codex\skills\token-monitor` 移至技能目录之外备份。如已创建同名桌面快捷方式，也先将它移走。安装脚本遇到已有目录或同名快捷方式会停止。
3. 升级时，从新版本源码目录运行上面的安装命令。卸载时，无需再安装。历史额度数据库单独保留，可按[隐私说明](PRIVACY.md)清理。

## 面板里能看到什么

| 页面 | 可查信息 |
| --- | --- |
| 总览 | 整周 Token 预估、剩余可用量、重置时间、近 60 秒输出均速与缓存占比 |
| 性能 | 首 Token 延迟、工具耗时、同类任务基准、降速提示和模型指纹 |
| 额度 | 5 小时与每周剩余百分比、本周与历史权重、样本明细及 CSV 导出 |
| 任务 | 按会话、日期、模型筛选，查看请求批次、用量热力图与导出 |
| 网络 | 本机日志中能识别的 HTTP 403、连接失败和重试事件 |
| 设置 | 主题、精简模式、账号统计范围、显示精度、刷新周期和降速阈值 |

### 周额度如何折算成 Token？

剩余百分比来自已登录的客户端额度接口或本机快照。面板用额度下降区间内的本机输入与输出总量除以下降百分点，估算每 1% 对应多少 Token。缓存输入已包含在内。

同一账号近 28 天最多取 3 个历史周期，排除本地有记录的降幅不足一半的周期。历史有效区间达到 3 个时，可在本周刚重置时提供参考。本周每增加 1 个有效区间，当前周期权重增加 10 个百分点。达到 10 个后完全使用本周数据。没有可靠历史时，只用本周已记录的区间，完全没有样本则不显示推算值。

模型组合、缓存、其他设备和额度取整都会影响结果。预估仅用于安排用量，不能当作官方固定配额或 API 账单。

### 模型指纹能确认后台模型吗？

面板区分请求名称、返回标识、重路由记录和可用的 `system_fingerprint`。历史关联要求指纹和返回名称出现在同一个主响应中。自动审查记录不参与主模型比对。指纹可能由多个模型共用，速度和上下文窗口也无法单独证明模型身份。证据不足时会显示「实际模型未确认」。

## 本地运行与开发

- 服务仅监听本机。额度查询可通过 Codex 客户端访问官方服务。无需在面板里输入 API Key。请勿向公网暴露端口、登录凭据或原始日志。
- 面板隐藏时暂停完整用量刷新。输出速度包含等待，扣工具估速只减去已记录的工具时间。
- 执行 `node --test tests/*.test.cjs` 运行合成测试。项目主页位于 `docs/`，使用静态示例，网页不会访问本机监控端口。

[隐私说明](PRIVACY.md) · [安全报告](SECURITY.md) · [第三方说明](NOTICE.md) · [提交问题](https://github.com/darkbobi/Token-Monitor/issues)

Copyright (c) 2026 darkbobi · [MIT License](LICENSE)。独立社区项目，与 OpenAI 无隶属关系。

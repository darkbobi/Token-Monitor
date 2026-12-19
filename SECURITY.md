# Token监测 · 安全报告指引

如果发现未经授权的数据访问、敏感信息泄露、安装脚本异常或类似安全问题，请先通过私密渠道联系维护者。普通安装和显示问题可以提交[公开问题](https://github.com/darkbobi/Token-Monitor/issues)，请使用虚构数据。

## 如何联系维护者

1. 查看[仓库安全页](https://github.com/darkbobi/Token-Monitor/security)。若显示 **Report a vulnerability**，请按 [GitHub 私密报告指南](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)提交。
2. 若该入口不可用，请在[公开问题区](https://github.com/darkbobi/Token-Monitor/issues/new)仅留言「希望私下报告安全问题，请提供安全联系方式」。请勿在公开区、提交记录或拉取请求中附上漏洞细节。
3. 确认对方是仓库维护者后，再通过约定的私密渠道提供必要信息。请不要发送有效密钥、登录令牌、真实会话、原始日志、数据库或未脱敏的截图。

## 私密报告建议内容

- 受影响的版本或提交编号、Windows 版本和 Node.js 主版本。
- 使用的启动方式，以及是否启用了托盘或联动助手。
- 问题的影响范围、预期行为和实际现象。优先使用合成数据说明复现条件。

## 本机使用注意事项

服务只在本机回环地址运行，没有单独的用户登录机制。请避免端口转发和共享设备上的不受信任进程。安装前可检查 [安装脚本](https://github.com/darkbobi/Token-Monitor/blob/main/install.ps1) 和 [数据与隐私说明](PRIVACY.md)。如果怀疑凭据泄露，请停止共享相关材料，并通过对应服务的官方渠道处理受影响的凭据。

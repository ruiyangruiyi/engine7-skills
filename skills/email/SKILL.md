---
name: email
version: 1.0.0
license: MIT
description: "TRIGGER: 邮件/邮箱/发邮件/收邮件/查邮箱/看信/email/发信/收信。通过 IMAP/SMTP 收发邮件（QQ/163/126/188 系/Gmail/Outlook 通用）。凭证通过配置文件或 .env 提供。"
---

# 邮件（IMAP/SMTP）

收信：`scripts/imap.js`（check / list-subjects / list-senders / search / fetch / download / mark-read）
发信：`scripts/smtp.js`（send / test）
分级闸与联系人名单：`scripts/email-gate.js`

所有命令都支持 `--json`：成功 `{ok:true, reason:'success'|'no_new_mail', result}`；失败 `{ok:false, reason:'auth_failed'|'network'|'timeout'|'rate_limited'|'config_missing'|'daily_limit'|'not_found'|'unknown'}`。**agent 判定一律加 `--json`**——错误分类是硬要求，绝不能把「连不上」说成「没收到」。

## 配置与首次引导

凭证支持两种方式：`.env` 文件（推荐，见 `.env` 示例）或已有的配置文件（通过 `ENGINE_STATE_DIR` 等环境变量定位）。

**未配置时（用户第一次提出用邮箱）**，按此顺序引导（QQ 部分为 1010 实测——四步截图与结论存档于 docs/assets/qq-mail-authcode/）：

1. **准备凭证**：在技能目录创建 `.env`（复制 `.env.example` 为 `.env` 填写），填 IMAP/SMTP 服务器、**完整邮箱地址**（xxx@qq.com，不能填 QQ 号）和授权码。
2. **拿授权码**（按用户邮箱给对应叫法：QQ/163=授权码，Gmail=App Password）：
   - QQ 实测路径：**mail.qq.com → 右上角头像 → 账号与安全 → 左侧「安全设置」→ 页面最底部**找「POP3/IMAP/SMTP… 服务」区（注意：新版叫「账号与安全」不是老的「设置→账户」；服务开关在**安全设置页底部**，不在账号设置里）
   - 服务**早已开启**（大多数老 QQ 号默认开过）→ 直接点「**生成授权码**」；只有看到「开启服务」才需要先开
   - **验证是「用户主动发一条短信」**（不是收验证码！）：用绑定手机给指定号码发一条指定内容的短信 → 回电脑点「我已发送」。两个更省事的逃逸路径先告诉用户：**微信扫页面二维码代发**——扫码后手机微信自动弹出「发送短信」确认页，点一下「发送」就代发了（手机不在手边时的首选）；左下角「选择其他方式验证」有备选
   - 授权码在**验证后的网页弹窗**里出现（短信里没有码），提醒用户复制 + 建议顺手填「备注用途」（授权码管理页可分辨多把码；**QQ 支持多码并存，新生成不作废旧码**——用户家里另一台设备在用的码不受影响，可以放心告诉用户）
   - 用户卡住时可以发截图——**先提醒「把授权码/密码区域遮住再发」**；或让用户只说「现在在哪个页面」。收到含疑似授权码的图：不复述、不落盘引用。
2. **测试连接**：运行 `node scripts/imap.js check` 确认凭证可用。
4. **验活**：用户说「好了」后跑 `node scripts/imap.js check --limit 3 --json`：
   - `ok:true` → 接管完成，顺带报未读摘要
   - `reason:auth_failed` → **先排地址再排授权码**：「方便回我一句你填的完整邮箱地址吗？QQ 邮箱要 xxx@qq.com 全称，不能填 QQ 号」——地址没错再让用户重新生成授权码
   - `reason:network/timeout` → 网络/服务器问题，稍后再试，**别说是凭证错**

**陪用户拿授权码的两个手段，按这个顺序用**：

1. **Playwright 陪操作**（首选）：用 Playwright 的 browser_navigate 在用户电脑上打开浏览器窗口（headed，用户看得见），把路直接带到对应页面——QQ 开 `mail.qq.com`（登录后可直接导航到「账号与安全」）、163 开 `mail.163.com`、Gmail 直达 `myaccount.google.com/apppasswords`。**分工**：导航、找入口这些 agent 代劳（用户卡的多是「找不到在哪」）；登录输密码、短信验证、生成授权码这些**让用户自己动手**（agent 别碰凭证），你在旁边看着页面状态提示下一步就行。
2. **发步骤图**（Playwright 不可用或用户不习惯时；assets/ 目录，QQ 流程实拍已脱敏）：把对应的图直接发到聊天里，比文字描述有效得多——发之前提醒用户**回图时遮住授权码区域**：

- `assets/1-account-menu.jpg` 找不到入口 → 「点右上角头像 → 账号与安全」
- `assets/2-security-settings-generate.jpg` 找不到生成按钮 → 「安全设置页最底部 → 生成授权码」
- `assets/3-sms-verify.jpg` 验证步骤懵了 → 「发一条短信 / 微信扫码代发 → 我已发送」
- `assets/4-wechat-send-confirm.jpg` 手机不在手边 → 「微信扫码，手机上点一下发送就行」
- `assets/5-code-generated.jpg` 验证通过后 → 「码就弹在这个页面，点复制」

## 收信命令

```bash
# 监控「有没有新邮件」的落地命令（不下载正文，快）：
node scripts/imap.js list-subjects --limit 20 --recent 30m --json
# 发件人分布（监控选址：先看分布再决定搜什么）：
node scripts/imap.js list-senders --limit 50 --recent 7d --json
# 查未读（拉正文）：
node scripts/imap.js check --limit 10 --recent 2h --json
# 搜邮件：
node scripts/imap.js search --from certum.pl --recent 30d --json
# 读全文（关键判读必须 fetch 正文，激活码/链接常在正文里）：
node scripts/imap.js fetch <uid> --json
# 下载附件 / 标已读 / 列文件夹：
node scripts/imap.js download <uid> --dir <path> --json
node scripts/imap.js mark-read <uid> --json
node scripts/imap.js list-mailboxes --json
```

## 发信：分级闸（必须遵守）

发信前**必须**先跑闸判定，凭 verdict 行动：

```bash
node scripts/email-gate.js check --to a@x.com,b@y.com [--cc ...] [--bcc ...] [--attach] [--ext-link]
# → {"action":"send"}     全部收件人已验证且无附件无外链：直接发
# → {"action":"confirm","reasons":{...}}  有陌生收件人/附件/外链：起草给用户过目，用户明确说发才发
```

规则：
- **候选/已验证两级**：任何来信/去信地址自动入「候选」；agent 遇到要发往候选地址时问用户一句「这个地址以后可以直接回吗？」，用户同意后 `node scripts/email-gate.js verify --addr <addr>` 升级为已验证（此后直发不再问）
- **逐收件人判定**：to+cc+bcc 拆开逐个判，任一地址未验证 → 整封降级需确认（防「回复 A 直发、夹带的 B 跟着出去」）
- 带附件 / 正文含外链 → 永远需要确认，且**不参与攒批**（攒批仅限纯文本待确认件，≤3 封一批一起过目）
- 发送永远留底（`email-sent.log`）；单日上限默认 20 封（超限报 `daily_limit`），防失控群发

```bash
node scripts/smtp.js send --to a@x.com --subject "..." --body "..." --json
# --cc/--bcc/--attach file1,file2/--body-file f/--html-file f
```

## 邮件监控四规则（写 cron/定时任务时必须遵守）

239 事故（2026-09-30～10-08，8 天误报）的教训，四条缺一不可：

1. **先看发件人分布再决定搜什么**：`list-senders` 看实际来源——同一事件的邮件可能来自不同域/第三方发信域（SendGrid 等），**不要预设单一域名**，更不要搜事件名（「证书签发了」这种事件名几乎从不出现在真实标题里）
2. **监控「有没有新邮件」，别监控「某封到没到」**：`list-subjects --recent 30m` 拿标题列表，标题命中才算收到
3. **判读必须 fetch 正文**：激活码/关键信息常在正文，只看标题就判「不是它」是 239 的直接死因
4. **死线**：连续多次无命中（建议 24h 内 20 次）→ 自动降级：`list-subjects --limit 10` 列最近标题给用户看，问「有没有你要的」。关键词死等必须有尽头——规则只管怎么找，死线管找不到怎么办

## Gmail 用户（⚠️ 推演未实测——高级用户向：能自己走到这的人不需要逐步引导）

Gmail 的授权码叫 **App Password（应用密码）**，两个前提先确认：
1. **网络**：这台电脑要能正常访问 Google 服务——连不上的话 IMAP（imap.gmail.com）也连不上，配了也用不了，先解决网络再谈
2. **两步验证（2FA）**：账号必须已开启两步验证，否则看不到应用密码入口（没开的先去 Security → 2-Step Verification 启用，比 QQ 的短信验证麻烦）

流程：用 Playwright 直接打开 `https://myaccount.google.com/apppasswords` → 用户登录并输一次密码 → 应用名随便填 → 生成 16 位码（格式 xxxx xxxx xxxx xxxx，**含空格**，填面板时把空格去掉）。

## 163/126/188 用户（✅ 1010 实测端到端通过——IMAP/SMTP/发信全绿；入口页截图归档 docs/assets/163-mail-authcode/）

网易系的授权码叫**客户端授权密码**。流程（步骤图在 assets/163/，1010 实测）：
Playwright 开 `mail.163.com`（126/188 同理）→ 登录 → 顶部**设置 → POP3/SMTP/IMAP**：
- **服务没开**（显示「已关闭」）：点 IMAP/SMTP 服务右侧「**开启**」→ **中途会弹「账号安全提示」**（吓唬人的：邮件泄露风险+推荐装邮箱大师）——**必须点「继续开启」**，小白最容易被这页劝退，要预告 → 成功后**授权码当场弹出**（只显示一次，立即复制）。⚠️ POP3/SMTP 是另一个开关，**我们不需要**（收信走 IMAP），别开
- **服务已开**：页面上点 **「新增授权密码」** 再拿一把（支持多把并存）
- 可能要求**收**短信验证码（是收不是发，比 QQ 容易）

码是 16 位**大小写混合**（区分大小写，QQ 是纯小写），复制时别动大小写。⚠️ 163 风控会给绑定手机发「新设备登录提醒」——正常现象不拦截，提前告诉用户别慌。与 QQ 的另一差异：入口在设置页一级菜单（不藏在「安全设置」底部）。

163 步骤图（assets/163/）：`1-settings-menu.jpg` 入口 / `2-service-closed.jpg` 服务开关 / `3-security-warning.jpg` 安全提示（点继续开启）/ `5-imap-code.jpg` 出码页。

## 常见服务商

QQ / 163 / 126 / 188 / vip 系列 / Gmail / Outlook 的服务器映射已内置（按邮箱域名自动识别，未知域名需在面板手动填 host）。授权码不是登录密码——各家的叫法与入口见上面各段。

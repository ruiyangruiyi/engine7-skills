// email-config.test.js — 配置解析/域名映射/错误分类 单测（node 直跑）
// 运行：node scripts/email-config.test.js
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { resolveEmailConfig, providerHostsFor, classifyError } = require('./email-config.js')

// === providerHostsFor：域名 → IMAP/SMTP 映射 ===
{
  const qq = providerHostsFor('user@qq.com')
  assert.equal(qq.imap.host, 'imap.qq.com')
  assert.equal(qq.imap.port, 993)
  assert.equal(qq.smtp.host, 'smtp.qq.com')
  assert.equal(qq.smtp.port, 465)
  assert.equal(qq.smtp.secure, true)

  const netease = providerHostsFor('a@163.com')
  assert.equal(netease.imap.host, 'imap.163.com')
  const vip = providerHostsFor('a@vip.126.com')
  assert.equal(vip.imap.host, 'imap.vip.126.com')

  const gmail = providerHostsFor('x@gmail.com')
  assert.equal(gmail.imap.host, 'imap.gmail.com')
  assert.equal(gmail.smtp.port, 587)
  assert.equal(gmail.smtp.secure, false, 'gmail 走 587 STARTTLS')

  const unknown = providerHostsFor('x@some-corp.cn')
  assert.equal(unknown, null, '未知域名返回 null（面板/用户手动填），不猜')
}

// === resolveEmailConfig：config 块优先，.env 回退，地址自动补 host ===
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'e7-email-cfg-'))
  // 1) 无 config 无 .env → null
  assert.equal(resolveEmailConfig({ stateDir: tmp }), null)

  // 2) config tools.email 完整 → 直接用
  fs.mkdirSync(path.join(tmp, 'configs'), { recursive: true })
  fs.writeFileSync(path.join(tmp, 'configs', 'main.json'), JSON.stringify({
    tools: { email: { address: 'a@qq.com',
      imap: { host: 'imap.qq.com', port: 993, user: 'a@qq.com', pass: 'k1' },
      smtp: { host: 'smtp.qq.com', port: 465, secure: true, user: 'a@qq.com', pass: 'k1' } } },
  }))
  let cfg = resolveEmailConfig({ stateDir: tmp })
  assert.equal(cfg.imap.pass, 'k1')
  assert.equal(cfg.source, 'config')

  // 3) config 只给 address+pass（面板最简形态）→ 域名映射自动补 host
  fs.writeFileSync(path.join(tmp, 'configs', 'main.json'), JSON.stringify({
    tools: { email: { address: 'b@163.com', pass: 'k2' } },
  }))
  cfg = resolveEmailConfig({ stateDir: tmp })
  assert.equal(cfg.source, 'config')
  assert.equal(cfg.imap.host, 'imap.163.com')
  assert.equal(cfg.imap.user, 'b@163.com')
  assert.equal(cfg.imap.pass, 'k2')
  assert.equal(cfg.smtp.host, 'smtp.163.com')
  assert.equal(cfg.smtp.secure, true)
  // 独立授权码可覆盖（IMAP/SMTP 授权码可能是两个）
  fs.writeFileSync(path.join(tmp, 'configs', 'main.json'), JSON.stringify({
    tools: { email: { address: 'b@163.com', pass: 'k2', smtpPass: 'k3' } },
  }))
  cfg = resolveEmailConfig({ stateDir: tmp })
  assert.equal(cfg.imap.pass, 'k2')
  assert.equal(cfg.smtp.pass, 'k3')

  // 4) 无 config → 回退 skill 目录 .env
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'e7-email-env-'))
  fs.writeFileSync(path.join(tmp2, '.env'), 'IMAP_HOST=imap.qq.com\nIMAP_PORT=993\nIMAP_USER=c@qq.com\nIMAP_PASS=k4\nSMTP_HOST=smtp.qq.com\nSMTP_PORT=465\nSMTP_SECURE=true\nSMTP_USER=c@qq.com\nSMTP_PASS=k4\n')
  const cfg2 = resolveEmailConfig({ stateDir: tmp2, envFile: path.join(tmp2, '.env') })
  assert.equal(cfg2.source, 'env')
  assert.equal(cfg2.imap.user, 'c@qq.com')
  fs.rmSync(tmp, { recursive: true, force: true })
  fs.rmSync(tmp2, { recursive: true, force: true })
}

// === classifyError：错误分类（--json 的 reason 枚举） ===
{
  const auth = new Error('AUTHENTICATIONFAILED Authentication failed')
  auth.authenticationFailed = true
  assert.equal(classifyError(auth), 'auth_failed')
  assert.equal(classifyError(new Error('NO Login error. (163)')), 'auth_failed')
  assert.equal(classifyError(new Error('getaddrinfo ENOTFOUND imap.qq.com')), 'network')
  assert.equal(classifyError(new Error('connect ECONNREFUSED 1.2.3.4:993')), 'network')
  assert.equal(classifyError(new Error('read ECONNRESET')), 'network')
  assert.equal(classifyError(new Error('connect ETIMEDOUT')), 'timeout')
  assert.equal(classifyError(new Error('NO [RATELIMITED]')), 'rate_limited')
  assert.equal(classifyError(new Error('缺少 IMAP_USER 或 IMAP_PASS 配置')), 'config_missing')
  assert.equal(classifyError(new Error('别的什么错')), 'unknown')
}

console.log('email-config.test ALL PASS')

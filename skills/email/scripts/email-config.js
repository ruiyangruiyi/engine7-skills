// email-config.js — 邮件凭证/配置解析（imap.js、smtp.js 共用）
// 凭证来源优先级：宿主配置文件（tools.email 块，可选）→ skill 目录 .env。
// 面板最简形态只需 address+pass，host 按邮箱域名自动映射（providerHostsFor）。
const fs = require('node:fs')
const path = require('node:path')

// 域名 → 服务器映射（设计 §3.2；QQ/163/126/188/vip 系/Gmail/Outlook）
const PROVIDER_MAP = {
  'qq.com': { imap: ['imap.qq.com', 993], smtp: ['smtp.qq.com', 465, true] },
  'foxmail.com': { imap: ['imap.qq.com', 993], smtp: ['smtp.qq.com', 465, true] },
  '163.com': { imap: ['imap.163.com', 993], smtp: ['smtp.163.com', 465, true] },
  'vip.163.com': { imap: ['imap.vip.163.com', 993], smtp: ['smtp.vip.163.com', 465, true] },
  '126.com': { imap: ['imap.126.com', 993], smtp: ['smtp.126.com', 465, true] },
  'vip.126.com': { imap: ['imap.vip.126.com', 993], smtp: ['smtp.vip.126.com', 465, true] },
  '188.com': { imap: ['imap.188.com', 993], smtp: ['smtp.188.com', 465, true] },
  'vip.188.com': { imap: ['imap.vip.188.com', 993], smtp: ['smtp.vip.188.com', 465, true] },
  'yeah.net': { imap: ['imap.yeah.net', 993], smtp: ['smtp.yeah.net', 465, true] },
  'gmail.com': { imap: ['imap.gmail.com', 993], smtp: ['smtp.gmail.com', 587, false] },
  'outlook.com': { imap: ['outlook.office365.com', 993], smtp: ['smtp.office365.com', 587, false] },
  'hotmail.com': { imap: ['outlook.office365.com', 993], smtp: ['smtp.office365.com', 587, false] },
}

/** 按邮箱地址返回 {imap:{host,port}, smtp:{host,port,secure}}；未知域名返回 null（不猜） */
function providerHostsFor(address) {
  const domain = String(address || '').toLowerCase().split('@')[1]
  if (!domain) return null
  const p = PROVIDER_MAP[domain]
  if (!p) return null
  return {
    imap: { host: p.imap[0], port: p.imap[1] },
    smtp: { host: p.smtp[0], port: p.smtp[1], secure: p.smtp[2] },
  }
}

/** 从宿主配置文件（tools.email 块，可选）+ .env 兜底解析出统一配置。
 * 返回 {address?, imap:{host,port,user,pass}, smtp:{host,port,secure,user,pass}, source:'config'|'env'} 或 null */
function resolveEmailConfig(opts = {}) {
  const stateDir = opts.stateDir
    || process.env.ENGINE_STATE_DIR
    || process.env.ENGINE7_STATE_DIR
    || null
  // 宿主实际加载的具名配置优先；显式选中后不能误读同目录的另一邮箱。
  const configFilePath = opts.configFilePath || process.env.ENGINE7_CONFIG_FILE || process.env.ENGINE_CONFIG
  const configFiles = configFilePath ? [path.resolve(configFilePath)]
    : stateDir ? [path.join(stateDir, 'configs', 'main.json')] : []

  // 1) 宿主配置文件的 tools.email 块（可选来源）
  if (configFiles.length) {
    for (const p of configFiles) {
      try {
        if (!fs.existsSync(p)) continue
        const cfg = JSON.parse(fs.readFileSync(p, 'utf8'))
        const block = cfg?.tools?.email
        if (block && block.address) {
          const hosts = providerHostsFor(block.address)
          const imapBlock = block.imap || {}
          const smtpBlock = block.smtp || {}
          const out = {
            address: block.address,
            imap: {
              host: imapBlock.host || hosts?.imap.host,
              port: imapBlock.port || hosts?.imap.port || 993,
              user: imapBlock.user || block.address,
              pass: imapBlock.pass || block.pass || '',
            },
            smtp: {
              host: smtpBlock.host || hosts?.smtp.host,
              port: smtpBlock.port || hosts?.smtp.port || 465,
              secure: smtpBlock.secure !== undefined ? smtpBlock.secure : (hosts ? hosts.smtp.secure : true),
              user: smtpBlock.user || block.address,
              // 授权码优先级：smtp 块自带 > 顶层 smtpPass（IMAP/SMTP 两个码）> 顶层 pass（最简形态一个码）
              pass: smtpBlock.pass || block.smtpPass || block.pass || '',
            },
            source: 'config',
          }
          if (out.imap.host && out.imap.pass && out.smtp.host) return out
        }
      } catch { /* config 损坏 → 落到 .env */ }
    }
  }

  // 2) .env 兜底
  const envFile = opts.envFile || path.join(__dirname, '..', '.env')
  if (fs.existsSync(envFile)) {
    const parsed = {}
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
      if (m && !process.env[m[1]]) parsed[m[1]] = m[2]
    }
    const g = (k) => process.env[k] || parsed[k]
    if (g('IMAP_HOST') && g('IMAP_USER')) {
      return {
        address: g('IMAP_USER'),
        imap: { host: g('IMAP_HOST'), port: parseInt(g('IMAP_PORT')) || 993, user: g('IMAP_USER'), pass: g('IMAP_PASS') || '' },
        smtp: {
          host: g('SMTP_HOST') || g('IMAP_HOST'), port: parseInt(g('SMTP_PORT')) || 465,
          secure: g('SMTP_SECURE') !== 'false', user: g('SMTP_USER') || g('IMAP_USER'), pass: g('SMTP_PASS') || g('IMAP_PASS') || '',
        },
        source: 'env',
      }
    }
  }
  return null
}

/** 错误分类 → --json 的 reason 枚举（设计 §4.1；239 事故防线：连接失败≠邮箱空≠认证失败） */
function classifyError(err) {
  const text = `${err?.message || ''} ${err?.response?.text || err?.responseText || ''}`
  if (/缺少|Missing IMAP_USER|Missing.*PASS|no email config/i.test(text)) return 'config_missing'
  if (err?.authenticationFailed || /AUTHENTICATIONFAILED|authentication failed|Login error|LOGIN failed|invalid login|auth.*denied/i.test(text)) return 'auth_failed'
  if (/RATELIMITED|rate limit|too many|频繁/i.test(text)) return 'rate_limited'
  if (/ETIMEDOUT|timed?\s*out|timeout/i.test(text)) return 'timeout'
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|EPIPE|EAI_AGAIN|network|socket hang up/i.test(text)) return 'network'
  return 'unknown'
}

module.exports = { PROVIDER_MAP, providerHostsFor, resolveEmailConfig, classifyError }

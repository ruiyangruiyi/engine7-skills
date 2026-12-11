#!/usr/bin/env node

/**
 * SMTP Email CLI — email skill v2
 *
 * v2 改造（设计 docs/superpowers/specs/2026-10-10-installer-email-skill-design.md）：
 * - 凭证：宿主配置文件（可选）优先，.env 回退（email-config.js）
 * - 发送留底：每次 send 记入 <stateDir>/email-sent.log（jsonl：时间/收件人/主题）
 *   ——「直接发」也永远有记录（分级闸的追责基础；SMTP 无真撤回）
 * - 收件人自动入候选名单（email-gate.js candidates；用户确认后升级 verified）
 * - --json 统一错误分类（同 imap.js）
 * - 单日发信熔断 dailySendLimit（默认 20，config 可调；防 agent 失控群发）
 */

const nodemailer = require('nodemailer')
const path = require('path')
const fs = require('fs')
const { resolveEmailConfig, classifyError } = require('./email-config.js')
const { addCandidate } = require('./email-gate.js')

const DAILY_SEND_LIMIT_DEFAULT = 20

// Parse command-line arguments
function parseArgs() {
  const args = process.argv.slice(2)
  const command = args[0]
  const options = {}
  const positional = []

  for (let i = 1; i < args.length; i++) {
    const arg = args[i]
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const value = args[i + 1]
      options[key] = value || true
      if (value && !value.startsWith('--')) i++
    } else {
      positional.push(arg)
    }
  }

  return { command, options, positional }
}

function stateDirPath() {
  return process.env.ENGINE_STATE_DIR || process.env.ENGINE7_STATE_DIR || path.join(__dirname, '..', '..', '..')
}

// Create SMTP transporter（凭证来自 email-config）
function createTransporter() {
  const cfg = resolveEmailConfig()
  if (!cfg) {
    const err = new Error('缺少邮件配置：提供 .env（复制 .env.example 填写）或设置配置文件路径')
    err.reason = 'config_missing'
    throw err
  }
  const config = {
    host: cfg.smtp.host,
    port: cfg.smtp.port,
    secure: cfg.smtp.secure,
    auth: { user: cfg.smtp.user, pass: cfg.smtp.pass },
    tls: { rejectUnauthorized: process.env.SMTP_REJECT_UNAUTHORIZED !== 'false' },
  }
  if (!config.host || !config.auth.user || !config.auth.pass) {
    const err = new Error('SMTP 配置不完整（host/user/pass）')
    err.reason = 'config_missing'
    throw err
  }
  return nodemailer.createTransport(config)
}

// 发送留底（jsonl 追加；不记正文——正文可能含隐私，主题+收件人足够追责）
function appendSentLog(entry) {
  const p = path.join(stateDirPath(), 'email-sent.log')
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.appendFileSync(p, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n')
  } catch (err) {
    console.error('[smtp] 留底失败（不影响发送结果）:', err.message)
  }
}

// 单日已发计数（熔断用）
function todaySentCount() {
  const p = path.join(stateDirPath(), 'email-sent.log')
  const today = new Date().toISOString().slice(0, 10)
  try {
    return fs.readFileSync(p, 'utf8').split('\n')
      .filter(Boolean)
      .filter(line => line.includes(`"ts":"${today}`)).length
  } catch { return 0 }
}

function dailyLimit() {
  const stateDir = stateDirPath()
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(stateDir, 'configs', 'main.json'), 'utf8'))
    return cfg?.tools?.email?.dailySendLimit || DAILY_SEND_LIMIT_DEFAULT
  } catch { return DAILY_SEND_LIMIT_DEFAULT }
}

// Send email
async function sendEmail(options) {
  const transporter = createTransporter()

  try {
    await transporter.verify()
  } catch (err) {
    throw new Error(`SMTP connection failed: ${err.message}`)
  }

  const mailOptions = {
    from: options.from || process.env.SMTP_FROM || undefined,
    to: options.to,
    cc: options.cc || undefined,
    bcc: options.bcc || undefined,
    subject: options.subject || '(no subject)',
    text: options.text || undefined,
    html: options.html || undefined,
    attachments: options.attachments || [],
  }

  if (!mailOptions.text && !mailOptions.html) mailOptions.text = options.body || ''

  const info = await transporter.sendMail(mailOptions)

  // 发送留底 + 收件人自动入候选（agent 侧分级闸的名单数据基础）
  const recipients = String(options.to).split(',').map(s => s.trim()).filter(Boolean)
  appendSentLog({ to: options.to, cc: options.cc || '', subject: mailOptions.subject, messageId: info.messageId })
  for (const r of recipients) {
    try { addCandidate(r) } catch { /* 名单写失败不阻塞发送 */ }
  }

  return { success: true, messageId: info.messageId, response: info.response, to: mailOptions.to }
}

// Read file content for attachments
function readAttachment(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Attachment file not found: ${filePath}`)
  }
  return { filename: path.basename(filePath), path: path.resolve(filePath) }
}

// Send email with file content
async function sendEmailWithContent(options) {
  if (options.attach) {
    const attachFiles = options.attach.split(',').map(f => f.trim())
    options.attachments = attachFiles.map(f => readAttachment(f))
  }
  return await sendEmail(options)
}

// Test SMTP connection
async function testConnection() {
  const transporter = createTransporter()
  const cfg = resolveEmailConfig()
  try {
    await transporter.verify()
    const info = await transporter.sendMail({
      from: cfg.address, // 发件人必须是授权码账号本身——缺失会让 nodemailer 生成畸形 envelope（QQ 报 502 Invalid parameters，1010 冒烟实测）
      to: cfg.address, // Send to self
      subject: 'SMTP Connection Test',
      text: 'This is a test email from the email skill.',
    })
    appendSentLog({ to: 'self', subject: 'SMTP Connection Test', messageId: info.messageId, test: true })
    return { success: true, message: 'SMTP connection successful', messageId: info.messageId }
  } catch (err) {
    throw new Error(`SMTP test failed: ${err.message}`)
  }
}

// Main CLI handler
async function main() {
  const { command, options } = parseArgs()
  const jsonMode = options.json === true

  try {
    let result

    switch (command) {
      case 'send': {
        if (!options.to) throw new Error('Missing required option: --to <email>')

        // 单日熔断
        if (todaySentCount() >= dailyLimit()) {
          const err = new Error(`已达单日发信上限 ${dailyLimit()} 封（dailySendLimit），暂停发信`)
          err.reason = 'daily_limit'
          throw err
        }

        if (!options.subject && !options['subject-file']) {
          throw new Error('Missing required option: --subject <text> or --subject-file <file>')
        }
        if (options['subject-file']) {
          options.subject = fs.readFileSync(options['subject-file'], 'utf8').trim()
        }
        if (options['body-file']) {
          const content = fs.readFileSync(options['body-file'], 'utf8')
          if (options['body-file'].endsWith('.html') || options.html) options.html = content
          else options.text = content
        } else if (options['html-file']) {
          options.html = fs.readFileSync(options['html-file'], 'utf8')
        } else if (options.body) {
          options.text = options.body
        }

        result = await sendEmailWithContent(options)
        break
      }

      case 'test':
        result = await testConnection()
        break

      default:
        console.error('Available commands: send, test')
        console.error('  send   --to <email> --subject <text> [--body <text>] [--html] [--cc <email>] [--bcc <email>] [--attach <file>] [--json]')
        console.error('  test   Test SMTP connection [--json]')
        process.exit(1)
    }

    if (jsonMode) console.log(JSON.stringify({ ok: true, reason: 'sent', command, result }, null, 2))
    else console.log(JSON.stringify(result, null, 2))
  } catch (err) {
    const reason = err.reason || classifyError(err)
    if (jsonMode) {
      console.log(JSON.stringify({ ok: false, reason, command: process.argv[2], error: String(err.message).slice(0, 300) }, null, 2))
    } else {
      console.error(`Error [${reason}]:`, err.message)
    }
    process.exit(1)
  }
}

if (require.main === module) main()

module.exports = { parseArgs, appendSentLog, todaySentCount, dailyLimit }

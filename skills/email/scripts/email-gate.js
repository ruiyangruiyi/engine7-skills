// email-gate.js — 发信分级闸（设计 v2 §3.2：候选/已验证两级 + 逐收件人判定）
// 协议层实现：agent 发信前必须先跑本判定（CLI 或 require），凭 verdict 组装话术。
//   node email-gate.js check --to a@x.com,b@y.com [--cc ...] [--bcc ...] [--attach] [--ext-link]
//   → {"action":"send"|"confirm","reasons":{...}}
const fs = require('node:fs')
const path = require('node:path')

/** "Name <a@b.c>" / "a@b.c" / 大小写 → 归一地址 */
function normalizeAddress(addr) {
  const m = String(addr || '').match(/<([^>]+)>/) || [null, String(addr || '')]
  return m[1].trim().toLowerCase()
}

/**
 * @param {{to:string[], cc?:string[], bcc?:string[], hasAttachment?:boolean, hasExternalLink?:boolean,
 *          verified:Set<string>, policy?:'tiered'|'confirm-all'|'auto'}} input
 * @returns {{action:'send'|'confirm'|'invalid', reasons?:{unverified:string[], requiresReview:string[]}}}
 */
function gateCheck({ to = [], cc = [], bcc = [], hasAttachment = false, hasExternalLink = false, verified, policy = 'tiered' }) {
  if (policy === 'auto') return { action: 'send' }
  if (policy === 'confirm-all') return { action: 'confirm', reasons: { unverified: [], requiresReview: ['policy'] } }

  const all = [...to, ...cc, ...bcc].map(normalizeAddress).filter(Boolean)
  if (all.length === 0) return { action: 'invalid' }

  const unverified = all.filter(a => !verified.has(a))
  const requiresReview = []
  if (hasAttachment) requiresReview.push('attachment')
  if (hasExternalLink) requiresReview.push('external_link')
  if (unverified.length > 0 || requiresReview.length > 0) {
    return { action: 'confirm', reasons: { unverified, requiresReview } }
  }
  return { action: 'send' }
}

/** 攒批规划：direct=免确认直发；batchable=仅因陌生收件人待确认（≤3 封一批）；
 *  singles=带附件/外链必须单独过（设计 §3.2） */
function planBatch(mails) {
  const direct = []
  const batchable = []
  const singles = []
  for (const m of mails) {
    const v = gateCheck(m)
    if (v.action === 'send') { direct.push(m); continue }
    if (v.reasons?.requiresReview?.length) singles.push(m)
    else batchable.push(m)
  }
  return { direct, batchable: batchable.slice(0, 3), nextBatch: batchable.slice(3), singles }
}

// === 联系人名单（candidates 来信自动入册 / verified 用户确认后升级）===
function contactsPath() {
  const stateDir = process.env.ENGINE_STATE_DIR || process.env.ENGINE7_STATE_DIR
  return stateDir ? path.join(stateDir, 'email-contacts.json') : path.join(__dirname, '..', 'email-contacts.json')
}

function loadContacts() {
  try { return JSON.parse(fs.readFileSync(contactsPath(), 'utf8')) } catch { return { candidates: [], verified: [] } }
}

function saveContacts(c) {
  fs.mkdirSync(path.dirname(contactsPath()), { recursive: true })
  fs.writeFileSync(contactsPath(), JSON.stringify(c, null, 2))
}

/** 来信地址入候选（幂等；已在 verified 不降级） */
function addCandidate(address) {
  const a = normalizeAddress(address)
  if (!a) return loadContacts()
  const c = loadContacts()
  if (!c.verified.includes(a) && !c.candidates.includes(a)) c.candidates.push(a)
  saveContacts(c)
  return c
}

/** 用户确认 → 升已验证（直发权） */
function verifyAddress(address) {
  const a = normalizeAddress(address)
  const c = loadContacts()
  if (a && !c.verified.includes(a)) c.verified.push(a)
  c.candidates = c.candidates.filter(x => x !== a)
  saveContacts(c)
  return c
}

function verifiedSet() {
  return new Set(loadContacts().verified)
}

// === CLI ===
if (require.main === module) {
  const args = process.argv.slice(2)
  const cmd = args[0]
  const flag = (name) => args.includes(`--${name}`)
  const val = (name) => {
    const i = args.indexOf(`--${name}`)
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null
  }
  const list = (name) => (val(name) ? val(name).split(',').map(s => s.trim()).filter(Boolean) : [])

  if (cmd === 'check') {
    const verdict = gateCheck({
      to: list('to'), cc: list('cc'), bcc: list('bcc'),
      hasAttachment: flag('attach'), hasExternalLink: flag('ext-link'),
      verified: verifiedSet(),
      policy: (val('policy') || 'tiered'),
    })
    console.log(JSON.stringify(verdict))
  } else if (cmd === 'add-candidate') {
    addCandidate(val('addr'))
    console.log(JSON.stringify(loadContacts()))
  } else if (cmd === 'verify') {
    verifyAddress(val('addr'))
    console.log(JSON.stringify(loadContacts()))
  } else if (cmd === 'list') {
    console.log(JSON.stringify(loadContacts(), null, 2))
  } else {
    console.error('Usage: email-gate.js check --to a@x.com[,b@y.com] [--cc ...] [--bcc ...] [--attach] [--ext-link] [--policy tiered|confirm-all|auto]')
    console.error('       email-gate.js add-candidate --addr a@x.com | verify --addr a@x.com | list')
    process.exit(1)
  }
}

module.exports = { gateCheck, planBatch, normalizeAddress, addCandidate, verifyAddress, verifiedSet, loadContacts, saveContacts }

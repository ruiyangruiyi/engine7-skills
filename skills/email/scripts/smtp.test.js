// smtp.test.js — 留底/熔断/名单接线单测（不真发信，测纯逻辑层）
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'e7-smtp-'))
process.env.ENGINE_STATE_DIR = tmp

const { appendSentLog, todaySentCount, dailyLimit } = require('./smtp.js')

// 留底追加 + 当日计数
appendSentLog({ to: 'a@x.com', cc: '', subject: '测试1', messageId: 'm1' })
appendSentLog({ to: 'b@x.com', cc: '', subject: '测试2', messageId: 'm2' })
assert.equal(todaySentCount(), 2)
// 历史日期不计入
fs.appendFileSync(path.join(tmp, 'email-sent.log'), JSON.stringify({ ts: '2020-01-01T00:00:00Z', to: 'old@x.com' }) + '\n')
assert.equal(todaySentCount(), 2, '非当日留底不计数')
// 留底内容：时间/收件人/主题（无正文）
const line = fs.readFileSync(path.join(tmp, 'email-sent.log'), 'utf8').trim().split('\n')[0]
const entry = JSON.parse(line)
assert.ok(entry.ts && entry.to === 'a@x.com' && entry.subject === '测试1')
assert.ok(!('text' in entry) && !('body' in entry), '留底不含正文')

// 熔断上限：无 config 默认 20
assert.equal(dailyLimit(), 20)
fs.mkdirSync(path.join(tmp, 'configs'), { recursive: true })
fs.writeFileSync(path.join(tmp, 'configs', 'main.json'), JSON.stringify({ tools: { email: { dailySendLimit: 5 } } }))
assert.equal(dailyLimit(), 5)

// 名单接线：send 后收件人自动入候选（用 email-gate 的存储同 stateDir）
const { loadContacts, verifyAddress } = require('./email-gate.js')
const c = loadContacts()
assert.equal(c.candidates.length, 0, '初始无候选')
// 直接调 addCandidate 模拟 smtp 发送后的入册（smtp.js 真发信路径里调用）
require('./email-gate.js').addCandidate('someone@new.com')
const c2 = loadContacts()
assert.ok(c2.candidates.includes('someone@new.com'), '发送对象自动入候选')
verifyAddress('someone@new.com')
assert.ok(loadContacts().verified.includes('someone@new.com'), '确认后升级')
assert.equal(loadContacts().candidates.includes('someone@new.com'), false)

fs.rmSync(tmp, { recursive: true, force: true })
console.log('smtp.test ALL PASS — 留底/熔断/名单接线绿')

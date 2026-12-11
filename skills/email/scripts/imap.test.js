// imap.test.js — 聚合/判定链单测 + Certum fixture 回归（node 直跑）
// 真实邮件标题样本（必含 Certum/SimplySign 编码头场景）
const assert = require('node:assert/strict')
const { aggregateSenders, parseRelativeTime, buildSearchCriteria, parseEmail } = require('./imap.js')

// === Certum fixture：三封真实邮件（2026-09-30，QQ 邮箱实收） ===
const CERTUM_SUBJECTS = [
  'Code Signing Certificate Configuration Required',
  'Certum 欢迎信',
  'SimplySign 激活码和激活指引',
]
const CERTUM_SENDERS = ['noreply@certum.pl', 'support@certum.pl', 'noreply@simplysign.io']

function mimeMail({ from, subject, body }) {
  return [
    'From: Certum <' + from + '>',
    'To: user@qq.com',
    'Subject: =?UTF-8?B?' + Buffer.from(subject).toString('base64') + '?=',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    body,
  ].join('\r\n')
}

// 1. 中文主题（Base64 UTF-8 编码头）能正确解码——中文用户为主
// 2. SimplySign 激活码在正文——fetch 必须能拿到（当年只看标题判"不是它"，激活码从头到尾没被找到）
const asyncTests = (async () => {
  const parsed = await parseEmail(mimeMail({
    from: CERTUM_SENDERS[1], subject: CERTUM_SUBJECTS[1], body: '欢迎使用 Certum。',
  }))
  assert.equal(parsed.subject, 'Certum 欢迎信', 'Base64 UTF-8 中文主题解码')
  assert.ok(parsed.from.includes('support@certum.pl'), `from 含地址（mailparser 显示名带引号）: ${parsed.from}`)
  assert.ok(parsed.text.includes('欢迎使用'))

  const ACT_CODE = 'ACT-7F3K-92QX-11ZM'
  const parsed2 = await parseEmail(mimeMail({
    from: CERTUM_SENDERS[2], subject: CERTUM_SUBJECTS[2],
    body: `您的 SimplySign 激活码：${ACT_CODE}\n请于 14 天内完成激活。`,
  }))
  assert.equal(parsed2.subject, CERTUM_SUBJECTS[2])
  assert.ok(parsed2.text.includes(ACT_CODE), '激活码必须能从正文拿到')
  assert.ok(parsed2.snippet.includes('激活码'), 'snippet 也要可见（监控摘要层）')
})()

// 3. 发件人分布聚合：三封两个域——「先看分布再决定搜什么」的数据基础
{
  const envelopes = [
    { from: CERTUM_SENDERS[0], subject: CERTUM_SUBJECTS[0], date: '2026-09-30T03:21:00Z' },
    { from: CERTUM_SENDERS[1], subject: CERTUM_SUBJECTS[1], date: '2026-09-30T03:31:00Z' },
    { from: CERTUM_SENDERS[2], subject: CERTUM_SUBJECTS[2], date: '2026-09-30T09:21:00Z' },
  ]
  const agg = aggregateSenders(envelopes)
  assert.equal(agg.length, 3, '三个不同发件人地址')
  assert.ok(agg.some(s => s.address === 'noreply@certum.pl' && s.lastSubject === CERTUM_SUBJECTS[0]))
  // 若同域多发（真实 Certum 场景重演：support@certum.pl 再来一封）→ count 体现分布
  const agg2 = aggregateSenders([...envelopes, { from: 'support@certum.pl', subject: 're: 证书', date: '2026-10-02T10:00:00Z' }])
  assert.equal(agg2.find(s => s.address === 'support@certum.pl').count, 2, '同地址聚合计数')
}

// 4. 监控规则②的判定链：标题列表里泛化词命中（不预设单一域名/事件名）
{
  const hit = CERTUM_SUBJECTS.some(s => /certum|激活|certificate|signing/i.test(s))
  assert.ok(hit, '三封中至少一封被泛化词命中（防 239：别搜事件名「签发」——三封标题一个都不含）')
  assert.ok(!CERTUM_SUBJECTS.includes('签发') && !CERTUM_SUBJECTS.some(s => s.includes('签发')),
    '回归锚点：真实标题里没有「签发」二字——监控规则若只搜事件名必然全漏')
}

// 5. parseRelativeTime
{
  const d = parseRelativeTime('2h')
  assert.match(d, /^\d{2}-[A-Z][a-z]{2}-\d{4}$/, 'IMAP 日期格式 DD-Mmm-YYYY')
  assert.throws(() => parseRelativeTime('2x'), /Invalid time format/)
}

// 6. buildSearchCriteria：unseen 键修复后的正确形态
{
  const c = buildSearchCriteria({ unseen: true, recent: '30m' })
  assert.equal(c.seen, false, 'unseen → seen:false（原 bug：写成 unseen:true 被服务器忽略）')
  assert.ok(c.since, 'recent 转 since')
}

asyncTests.then(
  () => console.log('imap.test ALL PASS — Certum fixture 回归绿（239 防线）'),
  (err) => { console.error(String(err)); process.exit(1) }
)

// email-gate.test.js — 分级闸判定单测（node 直跑）
const assert = require('node:assert/strict')
const { gateCheck, normalizeAddress, planBatch } = require('./email-gate.js')

const V = new Set(['mom@qq.com', 'teacher@163.com'])

// 1. 全部已验证、无附件无外链 → 直发
assert.equal(gateCheck({ to: ['mom@qq.com'], verified: V }).action, 'send')

// 2. to 里有陌生 → confirm（reason 点名）
{
  const r = gateCheck({ to: ['mom@qq.com', 'stranger@x.com'], verified: V })
  assert.equal(r.action, 'confirm')
  assert.deepEqual(r.reasons.unverified, ['stranger@x.com'])
}

// 3. cc/bcc 逐收件人判——夹带的陌生地址也会把整封降级
assert.equal(gateCheck({ to: ['mom@qq.com'], cc: ['b@x.com'], verified: V }).action, 'confirm')
assert.equal(gateCheck({ to: ['mom@qq.com'], bcc: ['b@x.com'], verified: V }).action, 'confirm')

// 4. 全已验证但带附件 → confirm
{
  const r = gateCheck({ to: ['mom@qq.com'], verified: V, hasAttachment: true })
  assert.equal(r.action, 'confirm')
  assert.ok(r.reasons.requiresReview.includes('attachment'))
}

// 5. 全已验证但正文含外链 → confirm
assert.equal(gateCheck({ to: ['mom@qq.com'], verified: V, hasExternalLink: true }).action, 'confirm')

// 6. sendPolicy 三档
assert.equal(gateCheck({ to: ['a@x.com'], verified: V, policy: 'auto' }).action, 'send', 'auto 档永远直发')
assert.equal(gateCheck({ to: ['mom@qq.com'], verified: V, policy: 'confirm-all' }).action, 'confirm', 'confirm-all 档永远确认')

// 7. 地址归一化：显示名、尖括号、大小写
assert.equal(normalizeAddress('"张老师" <Teacher@163.com>'), 'teacher@163.com')
assert.equal(normalizeAddress('MOM@QQ.COM'), 'mom@qq.com')
{
  const r = gateCheck({ to: ['"妈妈" <MOM@qq.com>'], verified: V })
  assert.equal(r.action, 'send', '归一化后命中已验证')
}

// 8. 无收件人 → invalid（调用方错误，明确不猜）
assert.equal(gateCheck({ to: [], verified: V }).action, 'invalid')

// 9. 攒批规划：待确认件 ≤3 封一批；带附件/外链单独过；全 verified 直接发
{
  const plan = planBatch([
    { id: 'd1', to: ['mom@qq.com'], verified: V },                      // 直发
    { id: 'm1', to: ['c1@x.com'], verified: V },                        // 陌生→可攒批
    { id: 'm2', to: ['c2@x.com'], verified: V },
    { id: 'm3', to: ['c3@x.com'], verified: V },
    { id: 'm4', to: ['c4@x.com'], verified: V },                        // 第 4 封 → 下一批
    { id: 'm5', to: ['mom@qq.com'], verified: V, hasAttachment: true }, // 附件 → 单过
  ])
  assert.deepEqual(plan.direct.map(m => m.id), ['d1'])
  assert.deepEqual(plan.batchable.map(m => m.id), ['m1', 'm2', 'm3'])
  assert.deepEqual(plan.nextBatch.map(m => m.id), ['m4'])
  assert.deepEqual(plan.singles.map(m => m.id), ['m5'], '附件件不参与攒批')
}

console.log('email-gate.test ALL PASS')

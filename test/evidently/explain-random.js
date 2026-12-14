// Scenario `explain-random` (evidently/plain-english/tool): a contract made up from the seed,
// put into words by the real code everywhere a reader sees rules. The seed decides the events
// (with a meaning, a blank Means cell, or no Means column at all), the rules (checked or a gap)
// and each check: every clause kind, scopes nested up to three deep, fields bound earlier, new,
// literal, negated or `_`, actors and `*`. The scenario records what it made (sim
// rule.generated, meaning.generated); the code records what it read and said.
const fs = require('fs')
const os = require('os')
const path = require('path')
// the code under test, from this checkout (a before or bug run is its own worktree)
const world = require('../../scenario')()
const contract = require('../../lib/contract')
const { checkRule } = require('../../lib/check')
const manifest = require('../../lib/manifest')
const runner = require('../../lib/runner')
const pr = require('../../lib/pr')
const explain = require('../../lib/explain')

const rng = world.rng
const AREAS = ['msg', 'conn', 'run', 'device', 'job', 'peer', 'file', 'sync']
const VERBS = ['sent', 'applied', 'opened', 'closed', 'queued', 'started', 'dropped', 'saved']
const KEYS = ['id', 'conn', 'device', 'lane']
const LITERALS = ['a', 'b', 'mixed', 'true', 'false', '3']
const ACTORS = ['phone', 'mac', 'sim']

// The events, and what the contract says each one means
const hasColumn = rng.bool(0.7)
const types = rng.shuffle(AREAS.flatMap((a) => VERBS.map((v) => `${a}.${v}`))).slice(0, rng.int(3, 8))
const events = types.map((type) => ({ type, meaning: !hasColumn ? 'nocolumn' : rng.bool(0.7) ? 'given' : 'blank' }))
for (const e of events) world.sim.emit('meaning.generated', { type: e.type, meaning: e.meaning })

let vars = 0
function pattern(bound, { fresh = false, any = true } = {}) {
  const type = any && rng.bool(0.1) ? '*' : rng.pick(types)
  const fields = []
  for (const key of rng.shuffle(KEYS.slice()).slice(0, rng.int(0, 2))) {
    const r = rng()
    if (bound.length && r < 0.4) fields.push(`${key}: ${rng.bool(0.15) ? '!' : ''}$${rng.pick(bound)}`)
    else if (fresh && r < 0.65) {
      const v = 'v' + vars++
      bound.push(v)
      fields.push(`${key}: $${v}`)
    } else if (r < 0.85) fields.push(`${key}: ${rng.bool(0.2) ? '!' : ''}${rng.pick(LITERALS)}`)
    else fields.push(`${key}: _`)
  }
  let text = type + (fields.length ? ` {${fields.join(', ')}}` : '')
  if (rng.bool(0.15)) text += ' on ' + (bound.length && rng.bool(0.4) ? '$' + rng.pick(bound) : (rng.bool(0.3) ? '!' : '') + rng.pick(ACTORS))
  return text
}

// Clause lines, indented, each kind the language has; a forall's clauses see its bindings
function clauses(depth, bound, indent, out) {
  const n = rng.int(1, 3)
  for (let i = 0; i < n; i++) {
    const kind = rng.pick(depth < 3 ? ['forall', 'forall', 'expect', 'once', 'never', 'before', 'count'] : ['expect', 'once', 'never', 'before', 'count'])
    const scope = bound.slice()
    if (kind === 'forall') {
      const anchor = pattern(scope, { fresh: true, any: false })
      const where = rng.bool(0.3) ? ' where ' + pattern(scope, { fresh: true }) : ''
      out.push(`${indent}forall ${anchor}${where}:`)
      clauses(depth + 1, scope, indent + '  ', out)
    } else if (kind === 'never') out.push(`${indent}never ${pattern(scope)}${rng.bool(0.4) ? ' until ' + pattern(scope) : ''}`)
    else if (kind === 'before') out.push(`${indent}${pattern(scope)} before ${pattern(scope)}`)
    else if (kind === 'count') out.push(`${indent}count ${pattern(scope)} ${rng.pick(['==', '<=', '>=', '<', '>'])} ${rng.int(0, 4)}`)
    else out.push(`${indent}${kind} ${pattern(scope)}`)
  }
}

// The rules: checked, or a gap (evidence: human, no check)
const rules = []
for (let i = 1, n = rng.int(2, 6); i <= n; i++) {
  const id = `GEN-${String(i).padStart(2, '0')}`
  if (rng.bool(0.2)) {
    rules.push({ id, check: null })
    continue
  }
  const lines = []
  clauses(1, [], '', lines)
  rules.push({ id, check: lines })
}
// every event is named by some check, so each meaning (or its absence) is put into words
const used = rules.flatMap((r) => r.check || []).join('\n')
const unused = types.filter((t) => !new RegExp('(^|[\\s{])' + t.replace('.', '\\.') + '([\\s{]|$)', 'm').test(used))
if (unused.length) rules.push({ id: 'GEN-99', check: unused.map((t) => `expect ${t}`) })
for (const r of rules) world.sim.emit('rule.generated', { rule: r.id, checked: !!r.check })

// The contract, in a case folder of its own
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'evidently-explain-'))
const dir = path.join(root, 'evidently', 'gen')
fs.mkdirSync(dir, { recursive: true })
const md = ['# Contract: gen@0', '', '## Events', '']
if (hasColumn) md.push('| Event | Emitted by | Means |', '| --- | --- | --- |', ...events.map((e) => `| \`${e.type}\` | sim | ${e.meaning === 'given' ? `the ${e.type.split('.')[0]} is ${e.type.split('.')[1]}` : ''} |`))
else md.push('| Event | Emitted by |', '| --- | --- |', ...events.map((e) => `| \`${e.type}\` | sim |`))
md.push('', '## Rules', '')
for (const r of rules) {
  md.push(`### ${r.id}: rule ${r.id}`, '')
  if (r.check) md.push('- evidence: internals', '- scenario: gen', '', '```ruby check', ...r.check, '```', '')
  else md.push('- evidence: human', '')
}
const file = path.join(dir, 'contract.md')
fs.writeFileSync(file, md.join('\n'))
fs.writeFileSync(path.join(dir, 'evidently.json'), JSON.stringify({ command: 'true' }) + '\n')

try {
  const c = contract.loadContract(file)
  contract.lintContract(c)

  // the manifest, from results the real checker gives with no traces (made-up runs: none)
  const results = c.rules.map((r) => checkRule(r, []))
  const m = manifest.build({ contract: c, results, runs: 0, mode: 'strict', runId: 'gen' })
  manifest.markdown(m, { regressed: [], fixed: [] })

  // the PR block, from a report with one after stage
  runner.configure({ cwd: root })
  const report = {
    profile: 'pr',
    targets: ['gen'],
    base: null,
    stages: [{ kind: 'after', name: 'after', targets: [{ target: 'gen', counts: m.counts, runs: [{ label: null, manifest: m, traces: [] }] }] }],
    ok: true,
    problems: [],
    gaps: 0,
    warnings: [],
    shots: []
  }
  pr.render(report, { from: root })

  // evidently explain
  explain.report(c)
} finally {
  runner.configure({})
  fs.rmSync(root, { recursive: true, force: true })
  world.close()
}

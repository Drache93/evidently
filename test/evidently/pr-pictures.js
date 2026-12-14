// Scenario `pr-pictures` (evidently/pr-pictures/tool): the PR block, built by the real pr() from a
// ci report made up from the seed, in a throwaway git repo whose evidence branch is written but
// never pushed. The seed decides whether the output image is asked for, the rules (new in this
// change, failing, or met before it: kept), the pictures each names or a rule's reason for none,
// and which pictures no rule names. The scenario records what it made and where each picture
// should go; the code records what it did.
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
// the code under test, from this checkout (a before or bug run is its own worktree)
const world = require('../../scenario')()
const runner = require('../../lib/runner')
const pr = require('../../lib/pr')

const rng = world.rng
const sim = world.sim

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'evidently-pictures-'))
const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 'sim', GIT_AUTHOR_EMAIL: 'sim@example.com', GIT_COMMITTER_NAME: 'sim', GIT_COMMITTER_EMAIL: 'sim@example.com' })
for (const k of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE']) delete env[k]
const git = (...args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }).trim()
const write = (rel, data) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), data)
}

// The pictures, and the rules: each new, failing or kept; each names some pictures, or none with a reason
const image = rng.bool()
sim.emit('pr.requested', { image })
const shots = []
for (let i = 1, n = rng.int(1, 7); i <= n; i++) {
  const recording = rng.bool(0.25)
  shots.push({ name: `step-${i}`, recording, file: `.evidently/lanes/e2e/runs/r/shots/flow/1/step-${i}.${recording ? 'gif' : 'png'}` })
}
const rules = []
for (let i = 1, n = rng.int(1, 6); i <= n; i++) {
  const group = rng.pick(['new', 'new', 'failing', 'kept'])
  const none = rng.bool(0.25)
  const names = none ? [] : rng.shuffle(shots.map((x) => x.name)).slice(0, rng.int(0, Math.min(3, shots.length)))
  rules.push({ id: `PIC-${String(i).padStart(2, '0')}`, group, names, none })
}
for (const r of rules) sim.emit('rule.generated', { rule: r.id, group: r.group, noshots: r.none })
for (const x of shots) {
  const by = rules.filter((r) => r.names.includes(x.name))
  sim.emit('shot.generated', { shot: x.name, group: !by.length ? 'untied' : by.some((r) => r.group !== 'kept') ? 'lead' : 'also' })
  for (const r of by) sim.emit('shot.named', { shot: x.name, rule: r.id })
}

// The repo: the case's contract, committed; the pictures and the report under .evidently/, ignored
const md = ['# Contract: pics@0', '', '## Rules', '']
for (const r of rules) {
  md.push(`### ${r.id}: rule ${r.id} reads right`, '', '- evidence: internals', '- scenario: flow')
  md.push(r.none ? '- shots: none: nothing on screen shows it' : r.names.length ? `- shots: ${r.names.join(', ')}` : '', '', '```ruby check', 'expect flow.done', '```', '')
}
write('evidently/pics/contract.md', md.join('\n'))
write('evidently/pics/evidently.json', JSON.stringify({ command: 'true' }) + '\n')
write('.gitignore', '.evidently/\n')
for (const x of shots) write(x.file, x.name)
git('init', '-q')
git('add', '-A')
git('commit', '-q', '-m', 'pics')
const commit = git('rev-parse', 'HEAD')

const status = (r) => (r.group === 'failing' ? 'fail' : 'pass')
const results = rules.map((r) => Object.assign({ id: r.id, title: `rule ${r.id} reads right`, status: status(r), runs: 1, scenarios: ['flow'], shots: r.names }, r.none ? { noShots: 'nothing on screen shows it' } : {}, r.group === 'failing' ? { seeds: [1], failures: [{ scenario: 'flow', seed: 1, reason: 'no matching event' }] } : {}))
const counts = results.reduce((a, r) => Object.assign(a, { [r.status]: (a[r.status] || 0) + 1 }), {})
const report = {
  evidently: '0.1.0',
  profile: 'pr',
  commit,
  dirty: false,
  base: 'main',
  ok: !rules.some((r) => r.group === 'failing'),
  targets: ['pics'],
  problems: [],
  gaps: 0,
  warnings: [],
  shots: shots.map((x) => ({ target: 'pics', lane: 'e2e', scenario: 'flow', seed: 1, name: x.name, recording: x.recording, file: path.join(root, x.file) })),
  stages: [
    { name: 'after', kind: 'after', status: 'passed', targets: [{ target: 'pics', counts, runs: [{ label: null, traces: null, manifest: { contract: 'pics@0', runs: 1, rules: results } }] }] },
    {
      name: 'before',
      kind: 'before',
      status: 'passed',
      targets: [{ target: 'pics', before: { ref: 'main', rules: rules.map((r) => ({ id: r.id, title: `rule ${r.id} reads right`, before: r.group === 'kept' ? 'pass' : 'fail', after: status({ group: r.group }), verdict: r.group === 'kept' ? 'held' : 'new', evidence: r.group === 'kept' ? null : 'not met before' })) } }]
    }
  ]
}
write('.evidently/ci/report.json', JSON.stringify(report))

runner.configure({ cwd: root })
pr.pr({ from: '.evidently/ci/report.json', evidence: 'evidently-evidence', remote: root, repo: 'acme/app', image, push: false })
  .finally(() => {
    runner.configure({})
    fs.rmSync(root, { recursive: true, force: true })
    world.close()
  })
  .catch((err) => {
    console.error(err.stack)
    process.exitCode = 1
  })

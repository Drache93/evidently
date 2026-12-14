// MCP server (JSON-RPC 2.0 over newline-delimited stdio). No SDK, no dependencies.
const path = require('path')
const { version } = require('../package.json')
const evidently = require('../index')

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

const INSTRUCTIONS = `evidently checks a feature against its contract: numbered rules, each with a
check that runs against event traces from seeded scenario runs. It answers
"does this rule hold, and what is the evidence", where bugbear answers "why
did this happen".

WHEN: a task names a case (evidently_cases lists them), or a contract exists for
the code you are changing. The evidently skill has the whole workflow: load it.
To write a new contract, use the evidently-contract skill.

ALWAYS:
- Before writing code, evidently_run the case to save a baseline.
- "can't run" is not a pass, and neither is a gap (a rule with no check):
  a rule you can't check yet is a gap to report, with the check it needs,
  never a rule to mark human and move on.
- When a rule fails: evidently_replay its seed, evidently_step to the event, find
  out why with bugbear. Fix the code, not the check: never edit a check block
  to make it pass. A wrong rule is a contract change for a human to review.
- A bug you fix that a rule should catch goes under ## Bugs (evidently_bug_add).
- Before declaring a PR done: evidently_ci. It is the green that counts (lint,
  after, before the change, every bug, every lane); evidently_prove is the same
  for one case. Paste its report and explain every warning. evidently_pr renders
  the PR's evidence block for the user to decide on; don't write it by hand.
- Scenarios and check: cmd rules get EVIDENTLY_BASE: compare against
  \${EVIDENTLY_BASE:-origin/main}, never a hard-coded branch.`

const caseDir = { type: 'string', description: 'Case or feature name (see evidently_cases; a part is feature/part), or a folder' }
const traceFile = { type: 'string', description: 'Path to a trace (.ndjson)' }

const TOOLS = [
  {
    name: 'evidently_cases',
    description: 'List the cases (features with a contract) and the result of their last run.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'evidently_run',
    description: 'Run a case: every scenario its rules need, once per seed, then check every rule. Writes .evidently/manifest.md and compares with the baseline. Returns the manifest markdown and the problems: failures with their seeds, and gaps (rules with no check, which count as not met).',
    inputSchema: {
      type: 'object',
      properties: {
        case: caseDir,
        rules: { type: 'array', items: { type: 'string' }, description: 'Only these rule ids (a partial run is never saved as the baseline)' },
        seeds: { type: 'number', description: 'Override the number of seeds for every scenario' },
        mode: { type: 'string', enum: ['strict', 'causal'] },
        rebaseline: { type: 'boolean', description: 'Save this run as the new baseline. Only when a human asked for it' },
        at: { type: 'string', description: 'Run the code as of this ref with the current contract and scenarios, in a scratch worktree' },
        bug: { type: 'array', items: { type: 'string' }, description: 'Put these bugs from the ## Bugs table back into the code, one variant each, in a scratch worktree' },
        bugs: { type: 'boolean', description: 'Run once with each bug in the ## Bugs table put back' },
        lane: { type: 'string', description: 'Run the rules on this lane (default after): a lane from evidently.json. With at or bug, that lane runs against the variant (its builds as configured, HEAD the variant)' },
        fresh: { type: 'boolean', description: 'Random seeds; a failing one is pinned in pinned-seeds.json' }
      },
      required: ['case']
    }
  },
  {
    name: 'evidently_prove',
    description:
      "Prove the rules have teeth. Runs the contract against the code as it is (every rule must be met), against the code at base with the current contract, each rule on its lanes (new rules must not be met, guards must be), and with each bug in the ## Bugs table put back, on the lanes of the rules that claim to catch it (a mixed lane gets its old build as configured, with the bugged code as HEAD; those rules must not be met). A bug whose lane can't run here (no build, no sandbox, exit 77) is can't run, with why. Writes one manifest with every section. Run it before declaring a PR done.",
    inputSchema: {
      type: 'object',
      properties: {
        case: caseDir,
        base: { type: 'string', description: 'The code before the change: the branch the PR targets, e.g. origin/main' },
        strict: { type: 'boolean', description: "Fail on warnings too: rules met before the change, stale, unavailable or can't-run bugs" },
        seeds: { type: 'number', description: 'Override the number of seeds for every scenario' },
        mode: { type: 'string', enum: ['strict', 'causal'] }
      },
      required: ['case']
    }
  },
  {
    name: 'evidently_ci',
    description:
      "The green that counts: run before saying a PR is done. Runs a ci profile's stages in order, stopping at the first that fails: lint, the after lane, before the change (base), every known bug, the profile's other lanes (mixed versions), and e2e lanes (with e2e). Writes .evidently/ci/report.md. Returns the verdict, each stage's summary per target, the problems, warnings, the report's path and every screenshot's path.",
    inputSchema: {
      type: 'object',
      properties: {
        targets: { type: 'array', items: { type: 'string' }, description: 'Features, parts or cases (default: every one found)' },
        profile: { type: 'string', description: 'pr (default), nightly, or a profile from evidently.json' },
        e2e: { type: 'boolean', description: 'Add every e2e lane: lanes with shots, a sandbox, or "e2e": true' },
        base: { type: 'string', description: 'The code before the change, for the before stage: the branch the PR targets, e.g. origin/main' }
      }
    }
  },
  {
    name: 'evidently_pr',
    description:
      "The PR's evidence block, as markdown: evidently's own output (ci's stages, every rule after the change, before it, and each known bug put back, as the terminal prints it), screenshots, and folded under it why each new or failing rule fails, with its trace. Built from an evidently ci report for the current commit (from), or by running evidently ci. Show the markdown to the user, who decides whether it goes in the PR (evidently pr --update, on the command line); never write a PR body about evidently by hand, and never update the PR from here.",
    inputSchema: {
      type: 'object',
      properties: {
        targets: { type: 'array', items: { type: 'string' }, description: 'Features, parts or cases (default: every one the report has, or every one found)' },
        base: { type: 'string', description: 'The code before the change, when evidently ci runs: the branch the PR targets' },
        from: { type: 'string', description: 'An evidently ci report.json for this commit, e.g. .evidently/ci/report.json' },
        stale_ok: { type: 'boolean', description: 'Render a report for another commit or a dirty tree, with a stale banner' },
        images: { type: 'string', description: 'A base URL the screenshots are hosted at, to show them inline' }
      }
    }
  },
  {
    name: 'evidently_bug_add',
    description: "Add a known bug to a case's ## Bugs table as the reverse of the commit that fixed it. Writes only the row; nothing is stored. In an open PR, name the fix commit on its branch; after a squash merge, lint reports where it moved so the row can be updated.",
    inputSchema: {
      type: 'object',
      properties: {
        case: caseDir,
        name: { type: 'string', description: 'A short name for the bug' },
        fix: { type: 'string', description: 'The commit that fixed it' },
        caught_by: { type: 'array', items: { type: 'string' }, description: 'The rule IDs that must catch it' },
        base: { type: 'string', description: 'Warn unless the fix is on this ref (default origin/HEAD)' }
      },
      required: ['case', 'name', 'fix', 'caught_by']
    }
  },
  {
    name: 'evidently_bug_save',
    description: "Save a bug that isn't one commit's reverse as a patch on the evidently-bugs branch (never checked out; working tree and index untouched), and add a `ref <name>` row to ## Bugs. Saving again refreshes a stale bug.",
    inputSchema: {
      type: 'object',
      properties: {
        case: caseDir,
        name: { type: 'string', description: 'A short name for the bug' },
        from: { type: 'string', description: 'A patch file that puts the bug in' },
        staged: { type: 'boolean', description: 'The staged changes put the bug in' },
        diff: { type: 'string', description: 'The changes since this ref put the bug in' },
        caught_by: { type: 'array', items: { type: 'string' }, description: 'The rule IDs that must catch it (kept when refreshing)' },
        ref: { type: 'string', description: 'The branch to save to (default evidently-bugs)' }
      },
      required: ['case', 'name']
    }
  },
  {
    name: 'evidently_check',
    description: "Check a contract's rules against traces you already have, such as a real device run or a saved seed.",
    inputSchema: {
      type: 'object',
      properties: {
        contract: { type: 'string', description: 'Case name, case folder or path to contract.md' },
        traces: { type: 'array', items: { type: 'string' } },
        rules: { type: 'array', items: { type: 'string' } },
        mode: { type: 'string', enum: ['strict', 'causal'], description: 'causal for real runs (default strict)' }
      },
      required: ['contract', 'traces']
    }
  },
  {
    name: 'evidently_replay',
    description: 'Re-run one scenario seed. With times > 1, reports how many distinct traces it produced: 1 means it reproduces exactly.',
    inputSchema: {
      type: 'object',
      properties: { case: caseDir, scenario: { type: 'string', description: 'Scenario name, or <scenario>@<lane> as a failure on a lane names it' }, seed: { type: 'number' }, times: { type: 'number' }, lane: { type: 'string', description: 'Replay it on this lane' } },
      required: ['case', 'scenario', 'seed']
    }
  },
  {
    name: 'evidently_step',
    description: 'The events around one step of a trace (the "event N" a failure names).',
    inputSchema: {
      type: 'object',
      properties: { trace: traceFile, step: { type: 'number' }, before: { type: 'number' }, after: { type: 'number' } },
      required: ['trace', 'step']
    }
  },
  {
    name: 'evidently_events',
    description: 'Query a trace by event type (prefix), actor or regex.',
    inputSchema: {
      type: 'object',
      properties: { trace: traceFile, type: { type: 'string' }, actor: { type: 'string' }, grep: { type: 'string' }, limit: { type: 'number' } },
      required: ['trace']
    }
  },
  {
    name: 'evidently_diff',
    description: 'The first event where two traces differ. causal compares each actor separately, for a real run against a simulated one.',
    inputSchema: {
      type: 'object',
      properties: { a: traceFile, b: traceFile, causal: { type: 'boolean' }, contract: { type: 'string', description: 'Case whose volatile fields to ignore' } },
      required: ['a', 'b']
    }
  },
  {
    name: 'evidently_rules',
    description:
      "The rule sets a case or feature holds itself to (evidently.json's rulesets, local or pinned git sets through the cache), each rule in full: title, fields, body and check, and where each part stands on it (inherited, answered, waived, not answered). Read a set's rules here before answering or waiving them: lint shows titles only.",
    inputSchema: { type: 'object', properties: { case: caseDir, rule: { type: 'string', description: 'Only this rule ID' } }, required: ['case'] }
  },
  {
    name: 'evidently_lint',
    description: 'Check a contract before any code: parse errors, rules without scenarios, acceptance criteria in requirements.md that no rule covers, unused events, and gaps (rules with no check: a warning, an error with strict).',
    inputSchema: { type: 'object', properties: { contract: { type: 'string', description: 'Feature, case, case folder or path to contract.md' }, strict: { type: 'boolean', description: 'Gaps (rules with no check) are errors' } }, required: ['contract'] }
  },
  {
    name: 'evidently_explain',
    description:
      "Every rule of a case or feature with what its check checks in plain words, generated from the check, for a reader who doesn't know the code (a PM reviewing a contract). Events read as their meaning from the Events table's Means column, or by name when they have none (listed as unnamed). A gap has no words. Show these when asking a person to review rules; a rule whose words don't match its title is a contract problem.",
    inputSchema: { type: 'object', properties: { contract: { type: 'string', description: 'Feature, case, case folder or path to contract.md' }, rule: { type: 'string', description: 'Only this rule ID' } }, required: ['contract'] }
  }
]

// Every tool can work from another folder (like evidently -C) and find a feature's parts in other repos (--with)
for (const t of TOOLS) {
  t.inputSchema.properties.cwd = { type: 'string', description: 'Folder to work from, like evidently -C: usually the repo the feature lives in. Default: where the server started' }
  t.inputSchema.properties.with = { type: 'array', items: { type: 'string' }, description: 'Other repos (or their evidently/ folders) holding parts of the same features, like evidently --with' }
}

function compact(e) {
  return { step: e.seq, actor: e.actor, type: e.type, data: e.data }
}

function createServer({ write, cwd = process.cwd() }) {
  let here = cwd
  const abs = (p) => path.resolve(here, p)
  // A case, feature or part (feature/part) by name, or a folder: resolved by runner.resolveTarget,
  // relative to cwd (configured per call), like every CLI command
  const caseArg = (p) => p
  const contractArg = (p) => (/\.md$/.test(p) ? abs(p) : path.join(evidently.runner.resolveCase(caseArg(p)), 'contract.md'))

  const handlers = {
    evidently_cases() {
      return evidently.runner.listCases()
    },
    async evidently_run(a) {
      const opts = { rules: a.rules, seeds: a.seeds, mode: a.mode, rebaseline: !!a.rebaseline, lane: a.lane || 'after', fresh: !!a.fresh }
      const problems = (m, prefix = '') => m.rules.filter((x) => x.status !== 'pass' && x.status !== 'waived').map((x) => ({ id: prefix + x.id, status: x.status, reason: x.reason, seeds: x.seeds, failures: x.failures, unproven: x.unproven }))
      const target = evidently.runner.resolveTarget(caseArg(a.case))
      if (a.at || (a.bug && a.bug.length) || a.bugs) {
        if (a.at && ((a.bug && a.bug.length) || a.bugs)) throw new Error('at and bug are different variants: give one or the other')
        const parts = evidently.variant.partsOf(target)
        const jobs = a.at ? parts.map((p) => ({ part: p, spec: { at: a.at } })) : evidently.variant.findBugs(parts, a.bug || [], !!a.bugs).map((e) => ({ part: e.part, spec: { bug: e.bug }, bug: e.bug }))
        const variants = []
        for (const job of jobs) {
          const ran = await evidently.variant.runVariant([{ dir: job.part.dir, label: job.part.name }], job.spec, opts)
          const r = ran.runs[0] && ran.runs[0].result
          variants.push({
            name: ran.name,
            part: job.part.name,
            status: ran.status,
            reason: ran.reason,
            verdict: job.bug ? evidently.variant.verdict(job.bug, ran, (id, label) => (label && label !== job.part.name ? `${label}/${id}` : id)) : undefined,
            markdown: r && r.markdown,
            problems: r ? problems(r.manifest) : [],
            traces: r && r.traces,
            manifest: r && r.files.md
          })
        }
        return { variants }
      }
      if (target.kind === 'feature') {
        const f = await evidently.feature.runFeature(target.dirs || target.dir, opts)
        return {
          markdown: f.markdown,
          regressed: f.manifest.regressed,
          problems: f.manifest.parts.flatMap((p) => problems(p.manifest, p.part + '/')),
          traces: Object.fromEntries(f.manifest.parts.map((p) => [p.part, p.traces])),
          manifest: f.files.md,
          warnings: f.warnings
        }
      }
      const r = await evidently.runner.run(target.dir, opts)
      return {
        markdown: r.markdown,
        baselined: r.baselined,
        regressed: r.manifest.regressed,
        problems: problems(r.manifest),
        traces: r.traces,
        manifest: r.files.md,
        warnings: r.warnings
      }
    },
    async evidently_prove(a) {
      const r = await evidently.variant.prove(evidently.runner.resolveTarget(caseArg(a.case)), { base: a.base, strict: !!a.strict, seeds: a.seeds, mode: a.mode })
      return { ok: r.ok, failures: r.failures, warnings: r.warnings, markdown: r.markdown, before: r.before, bugs: r.bugs.map((b) => ({ name: b.name, from: b.from, lanes: b.lanes, status: b.status, by: b.by, on: b.on, met: b.met, reason: b.reason, evidence: b.evidence })), manifest: r.files.md }
    },
    async evidently_ci(a) {
      const r = await evidently.ci.ci({ targets: a.targets || [], profile: a.profile || 'pr', e2e: !!a.e2e, base: a.base || null })
      return {
        ok: r.ok,
        verdict: r.ok ? 'green' : `red: ${evidently.ci.redCount(r)} at ${r.stopped}`,
        gaps: r.gaps,
        profile: r.profile,
        base: r.base,
        stages: r.stages.map((st) => ({ name: st.name, status: st.status, note: st.note, targets: st.targets.map((t) => ({ target: t.target, summary: t.summary || (t.unavailable ? "can't run: " + t.unavailable : t.counts), problems: t.problems, warnings: t.warnings })) })),
        problems: r.problems,
        warnings: r.warnings,
        pinned: r.pinned,
        report: r.files.md,
        shots: r.shots.map((x) => ({ target: x.target, part: x.part, lane: x.lane, scenario: x.scenario, seed: x.seed, name: x.name, file: x.file }))
      }
    },
    async evidently_pr(a) {
      const r = await evidently.pr.pr({ targets: a.targets || [], base: a.base || null, from: a.from || null, staleOk: !!a.stale_ok, images: a.images || null })
      return { markdown: r.markdown, ok: r.ok, stale: r.stale }
    },
    evidently_bug_add(a) {
      return evidently.bugs.add(evidently.runner.resolveCase(caseArg(a.case)), a.name, { fix: a.fix, caughtBy: a.caught_by || [], base: a.base })
    },
    evidently_bug_save(a) {
      return evidently.bugs.save(evidently.runner.resolveCase(caseArg(a.case)), a.name, { from: a.from ? abs(a.from) : null, staged: !!a.staged, diff: a.diff || null, caughtBy: a.caught_by || [], ref: a.ref || null })
    },
    evidently_check(a) {
      const contract = evidently.loadContract(contractArg(a.contract))
      const ts = a.traces.map((f) => ({ scenario: 'given', seed: path.basename(f), file: abs(f), events: evidently.traces.read(abs(f)) }))
      const mode = a.mode || 'strict'
      const results = contract.rules.filter((r) => !a.rules || a.rules.includes(r.id)).map((r) => evidently.checkRule(Object.assign({}, r, { scenarios: ['given'] }), ts, { mode, allScenarios: ['given'] }))
      const m = evidently.manifest.build({ contract, results, runs: ts.length, mode, runId: 'check' })
      return { markdown: evidently.manifest.markdown(m, { regressed: [], fixed: [] }), rules: results }
    },
    evidently_replay(a) {
      return evidently.runner.replay(caseArg(a.case), a.scenario, a.seed, { times: a.times || 1, lane: a.lane || null })
    },
    evidently_step(a) {
      const s = evidently.traces.step(evidently.traces.read(abs(a.trace)), a.step, { before: a.before ?? 5, after: a.after ?? 3 })
      return { before: s.before.map(compact), event: compact(s.event), after: s.after.map(compact) }
    },
    evidently_events(a) {
      const evs = evidently.traces.select(evidently.traces.read(abs(a.trace)), { type: a.type, actor: a.actor, grep: a.grep, limit: a.limit ?? 200 })
      return evs.map(compact)
    },
    evidently_diff(a) {
      const volatile = a.contract ? evidently.loadContract(contractArg(a.contract)).events.volatile : undefined
      return evidently.traces.diff(evidently.traces.read(abs(a.a)), evidently.traces.read(abs(a.b)), { causal: !!a.causal, volatile })
    },
    evidently_rules(a) {
      const r = evidently.contract.rulesFor(evidently.runner.targetParts(caseArg(a.case)), a.rule || null)
      return { rulesets: r.rulesets.map((set) => Object.assign({}, set, { rules: set.rules.map(({ text, ...rest }) => rest) })) }
    },
    evidently_explain(a) {
      const pick = (rep) => (a.rule ? Object.assign({}, rep, { rules: rep.rules.filter((r) => r.id === a.rule) }) : rep)
      if (!/\.md$/.test(a.contract)) {
        const target = evidently.runner.resolveTarget(caseArg(a.contract))
        if (target.kind === 'feature') {
          const f = evidently.feature.loadFeature(target.dirs || target.dir)
          return { feature: f.name, parts: f.parts.map((p) => Object.assign({ part: p.name }, pick(evidently.explain.report(p.contract)))) }
        }
      }
      return pick(evidently.explain.report(evidently.loadContract(contractArg(a.contract))))
    },
    evidently_lint(a) {
      if (!/\.md$/.test(a.contract)) {
        const target = evidently.runner.resolveTarget(caseArg(a.contract))
        if (target.kind === 'feature') {
          const f = evidently.feature.loadFeature(target.dirs || target.dir)
          const l = evidently.feature.lintFeature(f, { strict: !!a.strict })
          return { feature: f.name, errors: l.errors, warnings: l.warnings, coverage: l.coverage, parts: f.parts.map((p) => ({ part: p.name, contract: p.contract.name, rules: p.contract.rules.map((r) => ({ id: r.id, title: r.title, covers: r.covers, relies: r.relies, blocked: r.blocked })) })) }
        }
      }
      const c = evidently.loadContract(contractArg(a.contract))
      const l = evidently.lintContract(c, { strict: !!a.strict })
      return {
        name: c.name,
        errors: l.errors,
        warnings: l.warnings,
        acceptance: c.requirements ? c.requirements.acs : null,
        events: [...c.events.declared],
        rules: c.rules.map((r) => ({ id: r.id, title: r.title, evidence: r.evidence, scenarios: r.scenarios, seeds: r.seeds, kind: r.ast ? 'check' : r.custom ? 'custom' : r.command ? 'command' : r.paths ? 'paths' : r.chaos ? 'chaos' : r.gap ? 'gap' : 'none', problem: r.problem || null, blocked: r.blocked, covers: r.covers }))
      }
    }
  }

  async function handle(msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
      write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } })
      return
    }
    const { id, method } = msg
    const params = msg.params || {}
    const isRequest = id !== undefined && id !== null
    try {
      let result
      switch (method) {
        case 'initialize':
          result = {
            protocolVersion: PROTOCOL_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOL_VERSIONS[0],
            capabilities: { tools: {} },
            serverInfo: { name: 'evidently', version },
            instructions: INSTRUCTIONS
          }
          break
        case 'ping':
          result = {}
          break
        case 'tools/list':
          result = { tools: TOOLS }
          break
        case 'tools/call': {
          const fn = handlers[params.name]
          if (!fn) {
            const err = new Error('Unknown tool: ' + params.name)
            err.code = -32602
            throw err
          }
          try {
            const a = params.arguments || {}
            here = a.cwd ? path.resolve(cwd, a.cwd) : cwd
            evidently.runner.configure({ cwd: here, with: (a.with || []).map(abs) })
            const out = await fn(a)
            result = { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] }
          } catch (err) {
            result = { content: [{ type: 'text', text: String((err && err.message) || err) }], isError: true }
          }
          break
        }
        default:
          if (!isRequest) return
          {
            const err = new Error('Method not found: ' + method)
            err.code = -32601
            throw err
          }
      }
      if (isRequest) write({ jsonrpc: '2.0', id, result })
    } catch (err) {
      if (isRequest) write({ jsonrpc: '2.0', id, error: { code: err.code || -32603, message: String(err.message || err) } })
    }
  }

  return { handle }
}

function serve() {
  const write = (msg) => process.stdout.write(JSON.stringify(msg) + '\n')
  const server = createServer({ write })
  let buf = Buffer.alloc(0)
  process.stdin.on('data', (chunk) => {
    buf = Buffer.concat([buf, Buffer.from(chunk)])
    let nl
    while ((nl = buf.indexOf(10)) !== -1) {
      const line = buf.subarray(0, nl).toString().trim()
      buf = buf.subarray(nl + 1)
      if (!line) continue
      let msg
      try {
        msg = JSON.parse(line)
      } catch {
        write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
        continue
      }
      server.handle(msg).catch(() => {})
    }
  })
  process.stdin.on('end', () => process.exit(0))
}

module.exports = { serve, createServer, TOOLS, INSTRUCTIONS }

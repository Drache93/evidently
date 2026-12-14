// Scenario `examples` (evidently/plain-english/tool): each check in the contract's Examples
// section, put into words by the real parser. It records what each example must read as (sim
// example.expected) and lets the code emit what it did read as (explain.rule); EN-07 compares
// them. Deterministic: no choice is drawn from the seed.
const fs = require('fs')
const path = require('path')
// the code under test, from this checkout (a before or bug run is its own worktree)
const world = require('../../scenario')()
const { parseContract } = require('../../lib/contract')

const CONTRACT = path.join(__dirname, '..', '..', 'evidently', 'plain-english', 'tool', 'contract.md')

function examples(text) {
  const at = text.indexOf('\n## Examples')
  if (at < 0) throw new Error('no ## Examples section in ' + CONTRACT)
  const lines = text.slice(at + 1).split('\n')
  const meanings = []
  const list = []
  let current = null
  let fence = null
  for (const line of lines.slice(1)) {
    if (/^##\s/.test(line)) break
    if (fence) {
      if (/^```\s*$/.test(line)) fence = null
      else current[fence].push(line)
      continue
    }
    const row = /^\|\s*`([^`]+)`\s*\|(.*)\|\s*$/.exec(line)
    if (row) meanings.push({ type: row[1], means: row[2].trim() })
    const head = /^####\s+([A-Z][A-Z0-9]*-\d+):\s*(.+)$/.exec(line)
    if (head) list.push((current = { id: head[1], title: head[2], check: [], words: [] }))
    if (current && /^```(?:\w+\s+)?check\s*$/.test(line)) fence = 'check'
    if (current && /^```text\s+words\s*$/.test(line)) fence = 'words'
  }
  return { meanings, list }
}

const { meanings, list } = examples(fs.readFileSync(CONTRACT, 'utf8'))
for (const ex of list) world.sim.emit('example.expected', { rule: ex.id, words: ex.words.join('\n') })

const md = ['# Contract: examples@0', '', '## Events', '', '| Event | Means |', '| --- | --- |']
for (const m of meanings) md.push(`| \`${m.type}\` | ${m.means} |`)
md.push('', '## Rules', '')
for (const ex of list) md.push(`### ${ex.id}: ${ex.title}`, '', '- evidence: internals', '- scenario: examples', '', '```ruby check', ...ex.check, '```', '')
parseContract(md.join('\n'), 'examples.md')

world.close()

// A check in plain words, for a reader who doesn't know the code: generated from the check
// itself, so the words can't drift from what it tests. Each event is described by its meaning
// from the Events table's Means column, or by its name when it has none. The wording is
// specified by evidently/plain-english/tool/contract.md (its Examples).
const trace = require('../trace')

const actor = trace.actor('evidently')

function capital(s) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function value(v) {
  return v === null ? 'null' : String(v)
}

function and(list) {
  if (list.length <= 1) return list.join('')
  return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]
}

// scope: Map of variable name to the field (or 'actor') that first bound it
function pattern(p, scope, ctx, slot, line) {
  const meaning = p.type === '*' ? null : ctx.meanings.get(p.type)
  const words = p.type === '*' ? 'any' : meaning ? 'meaning' : 'name'
  let text = p.type === '*' ? 'anything happens' : meaning || '`' + p.type + '` happens'
  const quals = []
  for (const { key, value: v } of p.fields) {
    if (v.kind === 'any') continue
    if (v.kind === 'lit') {
      quals.push(`${key} ${v.negate ? 'not ' : ''}${value(v.value)}`)
      continue
    }
    const from = scope.get(v.name)
    if (from === undefined) {
      scope.set(v.name, key)
      continue
    }
    const what = from === key || from === 'actor' ? key : `${key} ${v.negate ? 'different from' : 'the same as'} the ${from}`
    if (from === key || from === 'actor') quals.push(v.negate ? `a different ${what}` : `the same ${what}`)
    else quals.push(what)
  }
  if (quals.length) text += ' with ' + and(quals)
  if (p.actor) {
    const a = p.actor
    if (a.kind === 'var') {
      const from = scope.get(a.name)
      if (from === undefined) scope.set(a.name, 'actor')
      else text += `, ${a.negate ? 'not ' : ''}on that ${from === 'actor' ? 'actor' : from}`
    } else text += `, ${a.negate ? 'not ' : ''}on ${value(a.value)}`
  }
  if (ctx.emit) actor.emit('explain.pattern', { parse: ctx.parse, rule: ctx.rule, line, slot, type: p.type, words })
  return text
}

function count(op, n) {
  const times = (k) => (k === 1 ? 'once' : `${k} times`)
  if (op === '==') return n === 0 ? 'Never' : `Exactly ${times(n)}`
  if (op === '<=') return n === 0 ? 'Never' : `At most ${times(n)}`
  if (op === '<') return n <= 1 ? 'Never' : `Fewer than ${n} times`
  if (op === '>=') return n <= 0 ? 'Any number of times' : `At least ${times(n)}`
  return `At least ${times(n + 1)}` // '>': more than n is at least n + 1
}

// One clause as a sentence (a forall as its heading line); its own bindings stay in `scope`
function clause(node, scope, ctx) {
  const P = (p, slot) => pattern(p, scope, ctx, slot, node.line)
  let text
  if (node.kind === 'forall') {
    const anchor = P(node.anchor, 'anchor')
    const where = node.where ? `, if ${P(node.where, 'where')} before it` : ''
    text = `Each time ${anchor}${where}, from then on:`
  } else if (node.kind === 'expect') text = `At least once: ${P(node.pattern, 'pattern')}.`
  else if (node.kind === 'once') text = `Exactly once: ${P(node.pattern, 'pattern')}.`
  else if (node.kind === 'never') {
    const what = P(node.pattern, 'pattern')
    text = node.until ? `Never, until ${P(node.until, 'until')}: ${what}.` : `Never: ${what}.`
  } else if (node.kind === 'before') {
    const first = P(node.first, 'first')
    text = `Only after ${first}: ${P(node.then, 'then')}.`
  } else if (node.kind === 'count') text = `${count(node.op, node.n)}: ${P(node.pattern, 'pattern')}.`
  if (ctx.emit) actor.emit('explain.clause', { parse: ctx.parse, rule: ctx.rule, line: node.line, kind: node.kind, text })
  return text
}

// Clauses as a list, one '- ' line each; a forall's clauses nest under it
function list(nodes, scope, ctx, indent, out) {
  for (const node of nodes) {
    const inner = new Map(scope)
    out.push(indent + '- ' + clause(node, inner, ctx))
    if (node.kind === 'forall') list(node.body, inner, ctx, indent + '  ', out)
  }
}

// ast: a parsed check (lang.parse); meanings: Map of event type to its meaning.
// The words: one sentence for a single clause; a forall's heading with its clauses listed under
// it; several clauses as a list.
function words(ast, meanings = new Map(), { parse = null, rule = null } = {}) {
  const ctx = { meanings, parse, rule, emit: trace.enabled }
  const out = []
  const scope = new Map()
  const top = ast.body
  if (top.length === 1 && top[0].kind === 'forall') {
    out.push(clause(top[0], scope, ctx))
    list(top[0].body, scope, ctx, '', out)
  } else if (top.length === 1) out.push(capital(clause(top[0], scope, ctx)))
  else list(top, scope, ctx, '', out)
  const text = out.join('\n')
  if (ctx.emit) actor.emit('explain.rule', { parse, rule, words: text })
  return text
}

// What a rule checks, in words: its check's words, or how a rule with no check block is checked.
// null for a gap: nothing checks it, so there is nothing to say.
function describe(r) {
  if (r.words) return r.words
  if (r.command) return `Checked by a command: \`${r.command}\``
  if (r.custom) return `Checked by custom code: \`${r.custom}\``
  if (r.paths) return `Every path listed for \`${r.paths.type}\` is taken, and no other.`
  if (r.chaos) return 'Every scenario also runs with faults injected (chaos).'
  return null
}

// A reader was shown a rule's words: surface is manifest, pr or explain
function shown(rule, surface) {
  if (trace.enabled) actor.emit('explain.shown', { rule, surface })
}

// "### What each rule checks", for the manifest and the PR block: rules is [{ id, title, words }]
// (words from describe); rules with none (gaps) are left out.
function section(rules, surface, heading = '###') {
  const said = rules.filter((r) => r.words)
  if (!said.length) return []
  const out = [`${heading} What each rule checks`, '']
  for (const r of said) {
    out.push(`**${r.id}: ${r.title}**`, '', r.words, '')
    shown(r.id, surface)
  }
  return out
}

// evidently explain: every rule of a contract with what it checks in words (null for a gap), and
// the events its own checks read by name because the Events table gives them no meaning
function report(c) {
  const rules = c.rules.map((r) => {
    const w = r.gap ? null : describe(r)
    if (w) shown(r.id, 'explain')
    return { id: r.id, title: r.title, words: w, gap: !!r.gap, inherited: r.inherited || null }
  })
  const named = new Set()
  for (const r of c.rules) {
    if (r.inherited || !r.types) continue
    for (const k of ['anchors', 'absent', 'present']) for (const t of r.types[k]) if (t !== '*' && !c.events.meanings.has(t)) named.add(t)
  }
  return { contract: c.name, rules, events: c.events.declared.size, meanings: c.events.meanings.size, unnamed: [...named].sort() }
}

module.exports = { words, describe, shown, section, report }

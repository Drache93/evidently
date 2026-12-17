const test = require('brittle')
const path = require('path')
const fs = require('fs')
const { execFileSync } = require('child_process')

// The Go module in go/ is held to goldens this JavaScript wrote. A change here that
// alters a parse, an evaluation or a verdict must regenerate them, so Go sees it too.
test('the Go goldens are what this JavaScript says today', (t) => {
  const dir = path.join(__dirname, '..', 'go', 'check', 'testdata')
  const fresh = JSON.parse(execFileSync(process.execPath, [path.join(dir, 'gen.cjs')], { encoding: 'utf8' }))
  const kept = JSON.parse(fs.readFileSync(path.join(dir, 'golden.json'), 'utf8'))
  delete fresh.evidently
  delete kept.evidently
  t.alike(fresh, kept, 'out of date: run node go/check/testdata/gen.cjs > go/check/testdata/golden.json, then go test ./... in go/')
})

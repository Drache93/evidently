// Helper for scenario scripts run by `evidently run` under Node: reads the seed
// and trace path the runner passes, attaches a file sink, and gives the
// scenario a seeded rng and the `sim` actor for faults.
const fs = require('fs')
const trace = require('./trace')
const rng = require('./rng')

function scenario() {
  const seed = Number(process.env.EVIDENTLY_SEED || 1)
  const file = process.env.EVIDENTLY_TRACE || null
  let fd = null
  if (file) {
    fd = fs.openSync(file, 'w')
    trace.attach((line) => fs.writeSync(fd, line + '\n'))
  }
  const sim = trace.actor('sim')
  return {
    seed,
    name: process.env.EVIDENTLY_SCENARIO || null,
    rng: rng(seed),
    trace,
    sim,
    fault(kind, data) {
      return sim.emit('fault.' + kind, data)
    },
    close() {
      if (fd !== null) fs.closeSync(fd)
      fd = null
    }
  }
}

module.exports = scenario

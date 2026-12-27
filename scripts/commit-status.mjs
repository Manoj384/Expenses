import { spawnSync } from 'child_process'

const shouldPush = process.argv.includes('--push')
const shouldWatch = process.argv.includes('--watch')

const STEPS = [
  { name: 'Error Feedback Registry Check', cmd: 'node', args: ['scripts/check-error-feedback.mjs'] },
  { name: 'Diff & Whitespace Check', cmd: 'git', args: ['diff', '--check'] },
  { name: 'Oxlint (Code Quality)', cmd: 'npm', args: ['run', 'lint'] },
  { name: 'Unit Tests (Vitest)', cmd: 'npm', args: ['test'] },
  { name: 'Master E2E & Security Audit', cmd: 'npm', args: ['run', 'audit'] },
  { name: 'Dependency Security Audit', cmd: 'npm', args: ['audit', '--omit=dev', '--audit-level=high'] },
  { name: 'Production Build (Vite)', cmd: 'npm', args: ['run', 'build'] },
]

function renderBar(done, total, width = 24) {
  const filled = Math.round((done / total) * width)
  const pct = Math.round((done / total) * 100)
  return `[${'█'.repeat(filled)}${'░'.repeat(width - filled)}] ${String(pct).padStart(3)}%`
}

function detectWarnings(stepName, output) {
  const text = String(output || '')
  const warnings = []
  if (/warning:/i.test(text) && stepName.includes('Diff')) {
    warnings.push('line-ending notice (LF/CRLF)')
  }
  const lintWarnMatch = text.match(/Found\s+(\d+)\s+warning/i)
  if (lintWarnMatch && Number(lintWarnMatch[1]) > 0) {
    warnings.push(`${lintWarnMatch[1]} lint warning(s)`)
  }
  if (/PLUGIN_TIMINGS/i.test(text) || /Some chunks are larger/i.test(text)) {
    warnings.push('build timing/chunk-size notice')
  }
  const vulnMatch = text.match(/(\d+)\s+(moderate|low)\s+severity/i)
  if (vulnMatch) {
    warnings.push(`${vulnMatch[1]} ${vulnMatch[2]} advisory`)
  }
  const openFeedbackMatch = text.match(/(\d+)\s+open\s+warning/i)
  if (openFeedbackMatch && Number(openFeedbackMatch[1]) > 0) {
    warnings.push(`${openFeedbackMatch[1]} open error feedback item(s)`)
  }
  return warnings
}

function runCommand(cmd, args) {
  const isWin = process.platform === 'win32'
  if (isWin && cmd === 'npm') {
    const commandStr = ['npm.cmd', ...args].join(' ')
    return spawnSync(commandStr, {
      encoding: 'utf8',
      shell: true,
      maxBuffer: 10 * 1024 * 1024,
    })
  }
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    shell: false,
    maxBuffer: 10 * 1024 * 1024,
  })
}

console.log('\n══════════════════════════════════════════════════════')
console.log('  FINANCE TRACKER — COMMIT / PUSH VERIFICATION GATE')
console.log('══════════════════════════════════════════════════════\n')

const results = []
let hasFailure = false
let totalWarnings = 0
const totalStart = Date.now()

for (let i = 0; i < STEPS.length; i += 1) {
  const step = STEPS[i]
  const bar = renderBar(i, STEPS.length)
  process.stdout.write(`${bar}  Running: ${step.name}...`)
  const stepStart = Date.now()
  const res = runCommand(step.cmd, step.args)
  const durationSec = ((Date.now() - stepStart) / 1000).toFixed(1)
  const combinedOut = `${res.stdout || ''}\n${res.stderr || ''}`
  const warnings = detectWarnings(step.name, combinedOut)
  totalWarnings += warnings.length

  const status = res.status !== 0 ? 'FAIL' : warnings.length > 0 ? 'WARN' : 'PASS'
  const badge = status === 'PASS' ? '✅ PASS' : status === 'WARN' ? '⚠️  WARN' : '❌ FAIL'
  process.stdout.write(`\r${renderBar(i + 1, STEPS.length)}  ${badge}  ${step.name} (${durationSec}s)${warnings.length ? ` — ${warnings.join(', ')}` : ''}\n`)

  results.push({ name: step.name, status, durationSec, warnings, output: combinedOut })
  if (res.status !== 0) {
    hasFailure = true
    console.log('\n--- Failure details ---')
    console.log(combinedOut.trim().split('\n').slice(-20).join('\n'))
    console.log('-----------------------\n')
    break
  }
}

const totalSec = ((Date.now() - totalStart) / 1000).toFixed(1)
const overallStatus = hasFailure ? 'FAILED' : totalWarnings > 0 ? 'PASSED WITH WARNINGS' : 'PASSED'

console.log('\n──────────────────────────────────────────────────────')
console.log(`  RESULT: ${overallStatus}  |  Total time: ${totalSec}s  |  Warnings: ${totalWarnings}`)
console.log('──────────────────────────────────────────────────────')

if (hasFailure) {
  console.log('  Push blocked. Fix the failed check above and retry.\n')
  process.exit(1)
}

if (shouldPush) {
  console.log('\n🚀 Pushing to remote (origin main)...')
  const pushRes = runCommand('git', ['push', 'origin', 'main'])
  const pushOut = `${pushRes.stdout || ''}\n${pushRes.stderr || ''}`.trim()
  if (pushRes.status !== 0) {
    console.log('❌ PUSH FAILED:\n', pushOut)
    process.exit(1)
  }
  console.log('✅ Push completed!\n' + pushOut)
  console.log('\n🔎 Checking live Supabase, GitHub Actions & Render status...')
  const watchArgs = ['scripts/watch-deploy.mjs', ...(shouldWatch ? ['--watch'] : [])]
  const watchRes = spawnSync('node', watchArgs, { stdio: 'inherit', shell: false })
  if (watchRes.status !== 0) {
    console.log('⚠️  Push succeeded, but one or more live deployment checks reported a failure.')
    process.exitCode = watchRes.status ?? 1
  }
} else {
  console.log('  All checks passed! Safe to commit and push.\n')
}

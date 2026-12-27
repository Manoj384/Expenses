import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'

const ROOT = process.cwd()
const isWatch = process.argv.includes('--watch')
const POLL_INTERVAL_MS = 10_000
const MAX_WAIT_MS = 5 * 60_000
const REQUEST_TIMEOUT_MS = 10_000

function parseEnvFile(filePath) {
  const vars = {}
  if (!fs.existsSync(filePath)) return vars
  const content = fs.readFileSync(filePath, 'utf8')
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIdx = line.indexOf('=')
    if (eqIdx <= 0) continue
    const key = line.slice(0, eqIdx).trim()
    let val = line.slice(eqIdx + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    if (key) vars[key] = val
  }
  return vars
}

function loadEnv() {
  const fromEnv = parseEnvFile(path.join(ROOT, '.env'))
  const fromLocal = parseEnvFile(path.join(ROOT, '.env.local'))
  return {
    ...fromEnv,
    ...fromLocal,
    ...Object.fromEntries(
      Object.entries(process.env).filter(([, v]) => typeof v === 'string' && v.length > 0),
    ),
  }
}

function renderBar(done, total, width = 20) {
  const safeTotal = Math.max(1, total)
  const clamped = Math.max(0, Math.min(safeTotal, done))
  const filled = Math.round((clamped / safeTotal) * width)
  const pct = Math.round((clamped / safeTotal) * 100)
  return `[${'█'.repeat(filled)}${'░'.repeat(width - filled)}] ${String(pct).padStart(3)}%`
}

function formatElapsed(isoStart, isoEnd) {
  if (!isoStart) return ''
  const start = Date.parse(isoStart)
  const end = isoEnd ? Date.parse(isoEnd) : Date.now()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return ''
  const secs = Math.round((end - start) / 1000)
  if (secs < 60) return `${secs}s`
  const mins = Math.floor(secs / 60)
  const rem = secs % 60
  return `${mins}m ${rem}s`
}

function safeHost(rawUrl) {
  try {
    return new URL(rawUrl).host
  } catch {
    return '(invalid URL)'
  }
}

function getGitRemoteInfo() {
  const remoteRes = spawnSync('git', ['remote', 'get-url', 'origin'], {
    encoding: 'utf8',
    shell: false,
  })
  const remoteUrl = (remoteRes.stdout || '').trim()
  const match = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/i)
  const owner = match?.[1] || 'Manoj384'
  const repo = match?.[2] || 'Expenses'

  const branchRes = spawnSync('git', ['branch', '--show-current'], {
    encoding: 'utf8',
    shell: false,
  })
  const branch = (branchRes.stdout || '').trim() || 'main'

  const shaRes = spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
    encoding: 'utf8',
    shell: false,
  })
  const headSha = (shaRes.stdout || '').trim()

  return { owner, repo, branch, headSha }
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function badgeFor(status) {
  switch (status) {
    case 'PASS':
      return '✅ PASS'
    case 'WARN':
      return '⚠️  WARN'
    case 'FAIL':
      return '❌ FAIL'
    case 'RUN':
      return '⏳ RUN '
    case 'SKIP':
    default:
      return '⏭  SKIP'
  }
}

async function checkSupabase(env) {
  const baseUrl = (env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
  const anonKey = env.VITE_SUPABASE_ANON_KEY || ''

  if (!baseUrl || !anonKey) {
    return {
      service: 'Supabase',
      status: 'SKIP',
      detail: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env / .env.local',
      lines: [],
    }
  }

  const host = safeHost(baseUrl)
  const lines = []
  let healthOk = false
  let healthDetail = ''

  try {
    const t0 = Date.now()
    const res = await fetchWithTimeout(`${baseUrl}/auth/v1/health`, {
      headers: { apikey: anonKey },
    })
    const ms = Date.now() - t0
    if (res.ok) {
      let version = ''
      try {
        const json = await res.json()
        if (json?.version) {
          const v = String(json.version)
          version = ` ${v.startsWith('v') ? v : `v${v}`}`
        }
      } catch {
        // Non-JSON health response is fine
      }
      healthOk = true
      healthDetail = `Auth healthy${version} (${ms}ms) — ${host}`
      lines.push(`   ${badgeFor('PASS')}  Health: ${healthDetail}`)
    } else {
      healthDetail = `Auth HTTP ${res.status} (${ms}ms) — ${host}`
      lines.push(`   ${badgeFor('FAIL')}  Health: ${healthDetail}`)
    }
  } catch (err) {
    const msg = err?.name === 'AbortError' ? 'request timed out' : err?.message || 'network error'
    healthDetail = `Auth unreachable (${msg}) — ${host}`
    lines.push(`   ${badgeFor('FAIL')}  Health: ${healthDetail}`)
    return { service: 'Supabase', status: 'FAIL', detail: healthDetail, lines }
  }

  const probes = [
    { table: 'debt_repayments', label: '014/017 debt_repayments' },
    { table: 'loans', label: '018 loans' },
    { table: 'loan_notes', label: '019 loan_notes' },
    { table: 'vault_notes', label: '020 vault_notes' },
    { table: 'vault_note_files', label: '020 vault_note_files' },
  ]

  let applied = 0
  let pending = 0
  const pendingLabels = []

  for (const probe of probes) {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/rest/v1/${probe.table}?select=id&limit=0`, {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
      })

      if (res.ok) {
        applied += 1
        lines.push(`   ${badgeFor('PASS')}  Schema ${probe.label}: APPLIED`)
      } else if (res.status === 401 || res.status === 403) {
        applied += 1
        lines.push(`   ${badgeFor('PASS')}  Schema ${probe.label}: APPLIED (RLS active)`)
      } else {
        let code = ''
        try {
          const errBody = await res.json()
          code = errBody?.code || ''
        } catch {
          // Ignore non-JSON body
        }
        if (res.status === 404 || code === 'PGRST205' || code === '42P01') {
          pending += 1
          pendingLabels.push(probe.label)
          lines.push(`   ${badgeFor('WARN')}  Schema ${probe.label}: MIGRATION PENDING`)
        } else {
          pending += 1
          pendingLabels.push(`${probe.label} (HTTP ${res.status})`)
          lines.push(`   ${badgeFor('WARN')}  Schema ${probe.label}: HTTP ${res.status}${code ? ` (${code})` : ''}`)
        }
      }
    } catch (err) {
      const msg = err?.name === 'AbortError' ? 'timeout' : err?.message || 'error'
      pending += 1
      pendingLabels.push(`${probe.label} (${msg})`)
      lines.push(`   ${badgeFor('WARN')}  Schema ${probe.label}: probe error (${msg})`)
    }
  }

  const bar = renderBar(applied, probes.length)
  lines.unshift(`   Schema Progress: ${bar}  (${applied}/${probes.length} tables live)`)

  if (!healthOk) {
    return { service: 'Supabase', status: 'FAIL', detail: healthDetail, lines }
  }
  if (pending > 0) {
    lines.push('   → Run pending SQL migration(s) in Supabase Dashboard → SQL Editor.')
    return {
      service: 'Supabase',
      status: 'WARN',
      detail: `${applied}/${probes.length} tables live; pending: ${pendingLabels.join(', ')}`,
      lines,
    }
  }
  return {
    service: 'Supabase',
    status: 'PASS',
    detail: `Healthy (${host}), ${applied}/${probes.length} migration tables live`,
    lines,
  }
}

async function checkGitHub(env, gitInfo) {
  const token = env.GITHUB_TOKEN || env.GH_TOKEN || ''
  const actionsUrl = `https://github.com/${gitInfo.owner}/${gitInfo.repo}/actions`
  const apiUrl = `https://api.github.com/repos/${gitInfo.owner}/${gitInfo.repo}/actions/runs?branch=${encodeURIComponent(gitInfo.branch)}&per_page=1`

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'finance-tracker-deploy-watch',
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  try {
    const res = await fetchWithTimeout(apiUrl, { headers })
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      const reason = token
        ? `GitHub API returned HTTP ${res.status} (check token repo/actions read access)`
        : `HTTP ${res.status} (private repo or rate-limited — add GITHUB_TOKEN to .env.local)`
      return {
        service: 'GitHub Actions',
        status: 'SKIP',
        terminal: true,
        detail: reason,
        lines: [
          `   ${badgeFor('SKIP')}  ${reason}`,
          '   → Setup (optional): add GITHUB_TOKEN=<fine-grained PAT, actions:read> to .env.local',
          `   → Actions UI: ${actionsUrl}`,
        ],
      }
    }

    if (!res.ok) {
      return {
        service: 'GitHub Actions',
        status: 'FAIL',
        terminal: true,
        detail: `GitHub API HTTP ${res.status}`,
        lines: [
          `   ${badgeFor('FAIL')}  GitHub API HTTP ${res.status}`,
          `   → Actions UI: ${actionsUrl}`,
        ],
      }
    }

    const data = await res.json()
    const run = data?.workflow_runs?.[0]
    if (!run) {
      return {
        service: 'GitHub Actions',
        status: 'WARN',
        terminal: true,
        detail: `No workflow runs found on branch '${gitInfo.branch}'`,
        lines: [`   ${badgeFor('WARN')}  No runs yet for ${gitInfo.branch}`, `   → ${actionsUrl}`],
      }
    }

    const runSha = (run.head_sha || '').slice(0, 7)
    const elapsed = formatElapsed(run.run_started_at || run.created_at, run.status === 'completed' ? run.updated_at : null)
    const shaNote = gitInfo.headSha && runSha !== gitInfo.headSha ? ` (local HEAD ${gitInfo.headSha})` : ''
    const lines = [
      `   Workflow: ${run.name || 'CI'}  |  Run #${run.run_number}  |  Commit ${runSha}${shaNote}  |  ${elapsed}`,
    ]

    let jobsDone = 0
    let jobsTotal = 1
    try {
      const jobsRes = await fetchWithTimeout(run.jobs_url, { headers })
      if (jobsRes.ok) {
        const jobsData = await jobsRes.json()
        const jobs = jobsData?.jobs || []
        if (jobs.length > 0) {
          jobsTotal = jobs.length
          jobsDone = jobs.filter((j) => j.status === 'completed').length
          lines.push(`   Jobs Progress: ${renderBar(jobsDone, jobsTotal)}  (${jobsDone}/${jobsTotal} completed)`)
          for (const job of jobs) {
            let jobStatus = 'RUN'
            if (job.status === 'completed') {
              if (job.conclusion === 'success') jobStatus = 'PASS'
              else if (job.conclusion === 'skipped' || job.conclusion === 'neutral') jobStatus = 'SKIP'
              else jobStatus = 'FAIL'
            }
            const jobTime = formatElapsed(job.started_at, job.completed_at)
            const suffix = job.status === 'completed' ? job.conclusion || 'done' : job.status
            lines.push(`   ${badgeFor(jobStatus)}  ${job.name} (${suffix}${jobTime ? `, ${jobTime}` : ''})`)
          }
        }
      }
    } catch {
      // Job breakdown is best-effort
    }

    lines.push(`   → URL: ${run.html_url || actionsUrl}`)

    if (run.status !== 'completed') {
      return {
        service: 'GitHub Actions',
        status: 'RUN',
        terminal: false,
        detail: `Run #${run.run_number} ${run.status} (${jobsDone}/${jobsTotal} jobs done, ${runSha})`,
        lines,
      }
    }

    if (run.conclusion === 'success') {
      return {
        service: 'GitHub Actions',
        status: 'PASS',
        terminal: true,
        detail: `Run #${run.run_number} passed (${runSha}, ${elapsed})`,
        lines,
      }
    }

    if (run.conclusion === 'cancelled' || run.conclusion === 'skipped') {
      return {
        service: 'GitHub Actions',
        status: 'WARN',
        terminal: true,
        detail: `Run #${run.run_number} ${run.conclusion} (${runSha})`,
        lines,
      }
    }

    return {
      service: 'GitHub Actions',
      status: 'FAIL',
      terminal: true,
      detail: `Run #${run.run_number} ${run.conclusion || 'failed'} (${runSha})`,
      lines,
    }
  } catch (err) {
    const msg = err?.name === 'AbortError' ? 'request timed out' : err?.message || 'network error'
    return {
      service: 'GitHub Actions',
      status: 'FAIL',
      terminal: true,
      detail: `GitHub unreachable (${msg})`,
      lines: [`   ${badgeFor('FAIL')}  ${msg}`, `   → ${actionsUrl}`],
    }
  }
}

async function pingAppUrl(appUrl) {
  const host = safeHost(appUrl)
  try {
    const t0 = Date.now()
    let res = await fetchWithTimeout(appUrl, { method: 'HEAD', redirect: 'follow' })
    if (res.status === 405 || res.status === 501) {
      res = await fetchWithTimeout(appUrl, { method: 'GET', redirect: 'follow' })
    }
    const ms = Date.now() - t0
    if (res.ok) {
      return { status: 'PASS', line: `   ${badgeFor('PASS')}  Live URL HTTP ${res.status} (${ms}ms) — ${host}`, detail: `HTTP ${res.status} (${ms}ms)` }
    }
    return { status: 'FAIL', line: `   ${badgeFor('FAIL')}  Live URL HTTP ${res.status} (${ms}ms) — ${host}`, detail: `HTTP ${res.status}` }
  } catch (err) {
    const msg = err?.name === 'AbortError' ? 'timeout' : err?.message || 'network error'
    return { status: 'FAIL', line: `   ${badgeFor('FAIL')}  Live URL unreachable (${msg}) — ${host}`, detail: msg }
  }
}

async function checkRender(env) {
  const apiKey = env.RENDER_API_KEY || ''
  const serviceId = env.RENDER_SERVICE_ID || ''
  const appUrl = env.RENDER_APP_URL || env.VITE_APP_URL || ''
  const lines = []

  let deployResult = null
  if (apiKey && serviceId) {
    try {
      const apiUrl = `https://api.render.com/v1/services/${encodeURIComponent(serviceId)}/deploys?limit=1`
      const res = await fetchWithTimeout(apiUrl, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      })

      if (res.ok) {
        const list = await res.json()
        const entry = Array.isArray(list) ? list[0]?.deploy || list[0] : null
        if (!entry) {
          deployResult = { status: 'WARN', terminal: true, detail: 'No Render deploys found' }
          lines.push(`   ${badgeFor('WARN')}  No deploys found for service ${serviceId}`)
        } else {
          const st = entry.status || 'unknown'
          const sha = (entry.commit?.id || '').slice(0, 7)
          const elapsed = formatElapsed(
            entry.createdAt,
            st === 'live' || st.includes('fail') || st === 'canceled' || st === 'deactivated' ? entry.finishedAt || entry.updatedAt : null,
          )
          const commitMsg = (entry.commit?.message || '').split('\n')[0].slice(0, 60)

          let mapped = 'RUN'
          let terminal = false
          if (st === 'live') {
            mapped = 'PASS'
            terminal = true
          } else if (st === 'canceled' || st === 'deactivated') {
            mapped = 'WARN'
            terminal = true
          } else if (st.includes('failed')) {
            mapped = 'FAIL'
            terminal = true
          }

          deployResult = {
            status: mapped,
            terminal,
            detail: `${st}${sha ? ` (${sha})` : ''}${elapsed ? `, ${elapsed}` : ''}`,
          }
          const bar = renderBar(mapped === 'PASS' ? 1 : mapped === 'RUN' ? 0.5 : 1, 1)
          lines.push(`   Deploy Progress: ${bar}  ${st}${elapsed ? ` (${elapsed})` : ''}`)
          lines.push(`   ${badgeFor(mapped)}  Deploy ${sha || 'n/a'}${commitMsg ? ` — ${commitMsg}` : ''}`)
        }
      } else {
        deployResult = { status: 'FAIL', terminal: true, detail: `Render API HTTP ${res.status}` }
        lines.push(`   ${badgeFor('FAIL')}  Render API HTTP ${res.status} (check RENDER_API_KEY & RENDER_SERVICE_ID)`)
      }
    } catch (err) {
      const msg = err?.name === 'AbortError' ? 'timeout' : err?.message || 'network error'
      deployResult = { status: 'FAIL', terminal: true, detail: `Render API error (${msg})` }
      lines.push(`   ${badgeFor('FAIL')}  Render API error (${msg})`)
    }
  } else {
    lines.push(`   ${badgeFor('SKIP')}  Render API not configured (set RENDER_API_KEY + RENDER_SERVICE_ID in .env.local)`)
  }

  let pingResult = null
  if (appUrl) {
    pingResult = await pingAppUrl(appUrl)
    lines.push(pingResult.line)
  } else if (!apiKey || !serviceId) {
    lines.push('   → Optional: add RENDER_APP_URL=https://<your-app>.onrender.com to .env.local for HTTP ping.')
  }

  if (deployResult) {
    const worst = deployResult.status === 'FAIL' || pingResult?.status === 'FAIL'
      ? 'FAIL'
      : deployResult.status === 'RUN'
        ? 'RUN'
        : deployResult.status === 'WARN' || pingResult?.status === 'WARN'
          ? 'WARN'
          : 'PASS'
    return {
      service: 'Render',
      status: worst,
      terminal: deployResult.terminal,
      detail: pingResult ? `${deployResult.detail} | ${pingResult.detail}` : deployResult.detail,
      lines,
    }
  }

  if (pingResult) {
    return {
      service: 'Render',
      status: pingResult.status,
      terminal: true,
      detail: `URL ping only: ${pingResult.detail} (API creds not set)`,
      lines,
    }
  }

  return {
    service: 'Render',
    status: 'SKIP',
    terminal: true,
    detail: 'Not configured (add RENDER_API_KEY, RENDER_SERVICE_ID, RENDER_APP_URL to .env.local)',
    lines,
  }
}

function printReport(results, pollNum) {
  const headerSuffix = isWatch && pollNum > 0 ? ` (poll #${pollNum + 1})` : ''
  console.log('\n══════════════════════════════════════════════════════')
  console.log(`  LIVE DEPLOY & INFRA STATUS${headerSuffix}`)
  console.log('══════════════════════════════════════════════════════')

  for (const r of results) {
    console.log(`\n▸ ${r.service} — ${badgeFor(r.status)}`)
    for (const line of r.lines) console.log(line)
  }

  const readyCount = results.filter((r) => r.status === 'PASS').length
  const skipCount = results.filter((r) => r.status === 'SKIP').length
  const failedCount = results.filter((r) => r.status === 'FAIL').length
  const warnCount = results.filter((r) => r.status === 'WARN').length
  const parts = [`${readyCount}/${results.length} PASS`]
  if (warnCount > 0) parts.push(`${warnCount} WARN`)
  if (skipCount > 0) parts.push(`${skipCount} SKIP`)
  parts.push(`${failedCount} FAIL`)
  console.log('\n──────────────────────────────────────────────────────')
  console.log('  SUMMARY')
  console.log('──────────────────────────────────────────────────────')
  for (const r of results) {
    console.log(`  ${r.service.padEnd(16)} ${badgeFor(r.status)}  ${r.detail}`)
  }
  console.log('──────────────────────────────────────────────────────')
  console.log(`  Overall: ${renderBar(readyCount, results.length)}  (${parts.join(', ')})\n`)
}

async function main() {
  const env = loadEnv()
  const gitInfo = getGitRemoteInfo()
  const startMs = Date.now()
  let pollNum = 0

  while (true) {
    const [supabaseRes, githubRes, renderRes] = await Promise.all([
      checkSupabase(env),
      checkGitHub(env, gitInfo),
      checkRender(env),
    ])
    const results = [supabaseRes, githubRes, renderRes]
    printReport(results, pollNum)

    const stillRunning = results.some((r) => r.status === 'RUN' && !r.terminal)
    if (!isWatch || !stillRunning) {
      if (results.some((r) => r.status === 'FAIL')) {
        process.exitCode = 1
      }
      break
    }

    if (Date.now() - startMs >= MAX_WAIT_MS) {
      console.log('⏱  Watch timeout reached (5 min). Re-run `npm run check:live -- --watch` to continue monitoring.\n')
      break
    }

    console.log(`⏳ Waiting ${POLL_INTERVAL_MS / 1000}s for running CI/deploy step(s) to update...`)
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
    pollNum += 1
  }
}

main().catch((err) => {
  console.error('❌ Live monitor failed:', err?.message || err)
  process.exit(1)
})

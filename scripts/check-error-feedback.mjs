import fs from 'fs'
import path from 'path'

const ROOT = process.cwd()
const REGISTRY_PATH = path.join(ROOT, 'scripts', 'error-feedback-checks.json')

function walkFiles(dir, exts = ['.js', '.jsx', '.sql', '.yml']) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.git')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkFiles(full, exts))
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full)
  }
  return out
}

const checks = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'))
const failures = []
const warnings = []

for (const rule of checks) {
  if (rule.status === 'OPEN') {
    warnings.push(`[${rule.id}] OPEN feedback: ${rule.title}`)
    continue
  }

  if (rule.type === 'forbid_regex') {
    const rx = new RegExp(rule.pattern, 'im')
    for (const rel of rule.files || []) {
      const full = path.join(ROOT, rel)
      if (!fs.existsSync(full)) continue
      const content = fs.readFileSync(full, 'utf8')
      if (rx.test(content)) {
        failures.push(`[${rule.id}] ${rule.title} (matched in ${rel})`)
      }
    }
  } else if (rule.type === 'forbid_regex_dir') {
    const rx = new RegExp(rule.pattern, 'im')
    const files = walkFiles(path.join(ROOT, rule.dir), [rule.ext])
    for (const full of files) {
      const content = fs.readFileSync(full, 'utf8')
      if (rx.test(content)) {
        const rel = path.relative(ROOT, full).replace(/\\/g, '/')
        failures.push(`[${rule.id}] ${rule.title} (matched in ${rel})`)
      }
    }
  } else if (rule.type === 'require_regex') {
    const full = path.join(ROOT, rule.file)
    if (!fs.existsSync(full)) {
      failures.push(`[${rule.id}] Missing file: ${rule.file}`)
      continue
    }
    const rx = new RegExp(rule.pattern, 'i')
    const content = fs.readFileSync(full, 'utf8')
    if (!rx.test(content)) {
      failures.push(`[${rule.id}] ${rule.title} (missing expected pattern in ${rule.file})`)
    }
  } else if (rule.type === 'forbid_paths') {
    for (const rel of rule.paths || []) {
      if (fs.existsSync(path.join(ROOT, rel))) {
        failures.push(`[${rule.id}] ${rule.title} (found forbidden path: ${rel})`)
      }
    }
  } else if (rule.type === 'custom_confirm_dialog') {
    const srcFiles = walkFiles(path.join(ROOT, 'src'), ['.js', '.jsx'])
    for (const full of srcFiles) {
      const content = fs.readFileSync(full, 'utf8')
      if (!content.includes('<ConfirmDialog')) continue
      const blocks = content.match(/<ConfirmDialog[\s\S]*?\/>/g) || []
      for (const block of blocks) {
        if (/\bonClose=/.test(block) || /\bconfirmLabel=/.test(block) || /\bdanger(?:\s|\/|>|=)/.test(block)) {
          const rel = path.relative(ROOT, full).replace(/\\/g, '/')
          failures.push(`[${rule.id}] ${rule.title} (bad prop in ${rel})`)
        }
      }
    }
  }
}

for (const w of warnings) console.warn(`WARNING: ${w}`)
if (failures.length > 0) {
  console.error('Error feedback regressions detected:')
  for (const f of failures) console.error(`  - ${f}`)
  process.exit(1)
}

console.log(`Error feedback registry OK: ${checks.length} rules verified (${warnings.length} open warning(s)).`)

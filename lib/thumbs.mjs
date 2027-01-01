/**
 * lib/thumbs.mjs —— 缩略图（看图墙别拉原图）
 * ============================================================================
 * 生成后端：优先 **Pillow**（python + Pillow，一次进程处理一批，快且轻）；
 * 没有 Pillow 就退回 Windows 自带的 System.Drawing（PowerShell）。
 *
 * 批量预热（warmThumbsBatch）去重：正在跑时新加的只进队列，不重复开进程。
 * ============================================================================
 */
import { existsSync, mkdirSync, statSync, writeFileSync, unlinkSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { execFile, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const THUMB_DIR = '_thumbs'
const HERE = dirname(fileURLToPath(import.meta.url))
const PY_SCRIPT = join(HERE, 'thumbs_py.py')

/** 缩略图相对原图的键 */
export function thumbName(rel) {
  return `${createHash('sha1').update(String(rel)).digest('hex').slice(0, 16)}.jpg`
}

export function thumbAbs(root, rel, edge = 480) {
  const e = Number(edge) || 480
  if (e === 480) return join(root, THUMB_DIR, thumbName(rel))
  const base = createHash('sha1').update(String(rel)).digest('hex').slice(0, 16)
  return join(root, THUMB_DIR, `${base}_${e}.jpg`)
}

// ── 后端探测（只探一次）──
let pyState = null
function pythonAvailable() {
  if (pyState !== null) return pyState
  try {
    execFileSync('python', ['-c', 'import PIL'], { timeout: 8000, windowsHide: true, encoding: 'utf8' })
    pyState = 'python'
  } catch { pyState = false }
  return pyState
}

/** 用 Pillow 跑一批缩略图（一个 python 进程处理整批） */
function runPythonBatch(jobs, timeoutMs = 180000) {
  return new Promise((resolve) => {
    if (!jobs.length) return resolve(0)
    // 统一字段名：python 脚本读 dst；warmThumbsBatch 里存的是 out
    jobs = jobs.map((j) => ({ src: j.src, dst: j.dst || j.out, maxEdge: j.maxEdge || 480 }))
    const file = join(tmpdir(), `dsh-gallery-thumbs-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
    try { writeFileSync(file, JSON.stringify(jobs), 'utf8') } catch { return resolve(0) }
    execFile('python', [PY_SCRIPT, file], { windowsHide: true, timeout: timeoutMs }, (err, out) => {
      try { unlinkSync(file) } catch { /* 忽略 */ }
      let ok = 0
      try {
        const m = String(out || '').match(/ok (\d+) \/ (\d+)/)
        if (m) ok = Number(m[1])
      } catch { /* 忽略 */ }
      resolve(ok)
    })
  })
}

/** PowerShell 兜底（一张一张来） */
let queue = Promise.resolve()
function runPs(script) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 20000 }, (err, _out, stderr) => {
        if (err) reject(new Error(String(stderr || err.message).slice(0, 200)))
        else resolve()
      })
  })
}

function makePs(srcAbs, out, maxEdge) {
  return [
    'Add-Type -AssemblyName System.Drawing',
    `$src='${String(srcAbs).replace(/'/g, "''")}'`,
    `$dst='${String(out).replace(/'/g, "''")}'`,
    '$img=[System.Drawing.Image]::FromFile($src)',
    'try {',
    `  $r=${maxEdge} / [Math]::Max($img.Width,$img.Height)`,
    '  if ($r -gt 1) { $r = 1 }',
    '  $w=[Math]::Max(1,[int]($img.Width*$r)); $h=[Math]::Max(1,[int]($img.Height*$r))',
    '  $bmp=New-Object System.Drawing.Bitmap($w,$h)',
    '  $g=[System.Drawing.Graphics]::FromImage($bmp)',
    '  $g.InterpolationMode=[System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '  $g.DrawImage($img,0,0,$w,$h)',
    '  $enc=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }',
    '  $p=New-Object System.Drawing.Imaging.EncoderParameters(1)',
    '  $p.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality,[long]80)',
    '  $bmp.Save($dst,$enc,$p)',
    '  $g.Dispose(); $bmp.Dispose()',
    '} finally { $img.Dispose() }',
  ].join('\n')
}

async function missingOfAsync(root, rel) {
  if (!rel || String(rel).replace(/\\/g, '/').startsWith('_thumbs/')) return null
  const src = join(root, rel)
  const out = thumbAbs(root, rel)
  try {
    const [stSrc, stOut] = await Promise.all([stat(src), stat(out).catch(() => null)])
    if (!stSrc.isFile()) return null
    if (stOut && stOut.mtimeMs >= stSrc.mtimeMs) return null
    return { src, out }
  } catch { return null }
}

function missingOf(root, rel) {
  if (!rel || String(rel).replace(/\\/g, '/').startsWith('_thumbs/')) return null
  const src = join(root, rel)
  const out = thumbAbs(root, rel)
  try {
    if (existsSync(out) && statSync(out).mtimeMs >= statSync(src).mtimeMs) return null
    if (!existsSync(src)) return null
    return { src, out }
  } catch { return null }
}

/** 确保缩略图存在（按需单张用） */
export function ensureThumb(root, rel, srcAbs, { maxEdge = 480 } = {}) {
  const out = thumbAbs(root, rel, maxEdge)
  try {
    if (existsSync(out) && statSync(out).mtimeMs >= statSync(srcAbs).mtimeMs) return Promise.resolve(out)
  } catch { /* 继续 */ }

  const task = queue.then(async () => {
    try {
      if (existsSync(out) && statSync(out).mtimeMs >= statSync(srcAbs).mtimeMs) return out
      mkdirSync(join(root, THUMB_DIR), { recursive: true })
      if (pythonAvailable()) await runPythonBatch([{ src: srcAbs, dst: out, maxEdge }], 60000)
      else await runPs(makePs(srcAbs, out, maxEdge))
      return existsSync(out) ? out : null
    } catch { return null }
  })
  queue = task.catch(() => {})
  return task
}

// ── 批量预热：去重 + 串行 + Pillow 整批 ──
let batchRunning = Promise.resolve()
const pendingMap = new Map()
let pumping = false

export async function warmThumbsBatch(root, rels, { maxEdge = 480, chunk = 200, log = () => {} } = {}) {
  const found = await Promise.all((rels || []).map((rel) => missingOfAsync(root, rel)))
  for (const m of found) {
    if (m) pendingMap.set(m.src, { ...m, maxEdge })
  }
  if (!pendingMap.size) return 0
  if (pumping) return -1

  pumping = true
  let done = 0
  try { mkdirSync(join(root, THUMB_DIR), { recursive: true }) } catch { /* 忽略 */ }
  while (pendingMap.size) {
    const part = [...pendingMap.values()].slice(0, chunk)
    for (const p of part) pendingMap.delete(p.src)
    let ok = 0
    if (pythonAvailable()) {
      ok = await runPythonBatch(part, 180000)
    } else {
      for (const p of part) {
        try { await runPs(makePs(p.src, p.out, p.maxEdge)); ok++ } catch { /* 单张失败 */ }
      }
    }
    done += ok
    log(`缩略图批量预热：${done} 张（剩余 ${pendingMap.size}）`)
    if (pendingMap.size) await new Promise((r) => setTimeout(r, 400))
  }
  pumping = false
  return done
}

// مهمة فيديو على GitHub Actions: تجيب الدعوة من الموقع بالرمز، تصوّرها، وترفع الـMP4 مكانه.
// الـrepo واللوج عامين: مايتطبعش هنا أي رابط ولا اسم ولا رمز، ولا نص خطأ خام (فيه الرابط).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { capture } from './capture.mjs'
import { encode } from './encode.mjs'

const SITE = process.env.VIDEO_SITE || 'https://www.bahja-invitations.com'
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const token = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).inputs?.token
if (!token) throw new Error('no token')
console.log(`::add-mask::${token}`)

const headers = { 'X-Video-Token': token, 'User-Agent': UA, Referer: `${SITE}/`, Accept: 'application/json' }
async function call(where, init = {}, tries = 4) {
  for (let i = 1; ; i++) {
    const res = await fetch(`${SITE}/api/v1/video-job/${where}`, { ...init, headers: { ...headers, ...init.headers } }).catch(() => null)
    if (res?.ok) return res.json()
    if (i >= tries || (res && res.status < 500)) throw new Error(`site ${res?.status ?? 'unreachable'}`)
    await new Promise((done) => setTimeout(done, 5000 * i))
  }
}
const report = (body) => call('', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })

let stage = 'open', progress = 5
const ticker = setInterval(() => {
  progress += (88 - progress) * 0.07
  report({ progress: Math.round(progress) }).catch(() => {})
}, 20_000)
const frames = fs.mkdtempSync(path.join(os.tmpdir(), 'video-'))
try {
  const { url } = await call('')
  console.log(`::add-mask::${url}`)
  stage = 'capture'
  const shot = await capture({ url, out: frames, slow: Number(process.env.VIDEO_SLOW) || undefined })
  stage = 'music'
  let music = null
  if (shot.music) {
    const res = await fetch(shot.music.url, { headers: { 'User-Agent': UA, Referer: `${SITE}/` } })
    if (!res.ok) throw new Error(`music ${res.status}`)
    music = { ...shot.music, file: path.join(frames, 'music') }
    fs.writeFileSync(music.file, Buffer.from(await res.arrayBuffer()))
  }
  stage = 'encode'
  const out = path.join(frames, 'video.mp4')
  const result = encode({ frames, stamps: shot.stamps, end: shot.end, slow: shot.slow, music, out, ffmpeg: process.env.FFMPEG })
  stage = 'upload'
  const form = new FormData()
  form.set('file', new Blob([fs.readFileSync(out)], { type: 'video/mp4' }), 'video.mp4')
  form.set('duration', result.seconds.toFixed(1))
  await call('upload/', { method: 'POST', body: form })
  console.log(`done: ${result.seconds.toFixed(1)}s, ${(result.bytes / 1e6).toFixed(1)} MB, ${result.captured} frames, worst gap ${result.worst.toFixed(3)}s`)
} catch (error) {
  console.log(`failed at ${stage}: ${error?.name ?? 'Error'}${/^(site|music|page) [\w ]+$/.test(error?.message) ? ` (${error.message})` : ''}`)
  await report({ error: stage }).catch(() => {})
  process.exitCode = 1
} finally {
  clearInterval(ticker)
}

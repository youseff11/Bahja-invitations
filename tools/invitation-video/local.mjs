// تجربة على الجهاز: node local.mjs <الرابط> <الناتج.mp4> [التبطيء] [ffmpeg]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { capture } from './capture.mjs'
import { encode } from './encode.mjs'

const [url, out, slow = '4', ffmpeg = 'ffmpeg'] = process.argv.slice(2)
const frames = fs.mkdtempSync(path.join(os.tmpdir(), 'bahja-video-'))
const t0 = Date.now()
const shot = await capture({ url, out: frames, slow: Number(slow) })
const t1 = Date.now()
if (process.env.KEEP) fs.writeFileSync(path.join(frames, 'shot.json'), JSON.stringify(shot))
let music = null
if (shot.music) {
  const res = await fetch(shot.music.url, { headers: { Referer: url, Cookie: 'bjv=1', 'User-Agent': 'Mozilla/5.0 Chrome/140 Mobile' } })
  if (res.ok) {
    music = { ...shot.music, file: path.join(frames, 'music') }
    fs.writeFileSync(music.file, Buffer.from(await res.arrayBuffer()))
  } else console.log('music', res.status)
}
const result = encode({ frames, stamps: shot.stamps, end: shot.end, slow: shot.slow, music, out, ffmpeg })
if (!process.env.KEEP) fs.rmSync(frames, { recursive: true, force: true })
console.log(JSON.stringify({ ...result, captureSec: (t1 - t0) / 1000, encodeSec: (Date.now() - t1) / 1000, music: Boolean(music), frames: process.env.KEEP ? frames : undefined }))

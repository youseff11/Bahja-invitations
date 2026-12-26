// الفريمات المتبطّأة → MP4 بسرعته الأصلية (30 فريم) + أغنية الدعوة.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const FPS = 30, MAX_BYTES = 15.4e6 // واتساب بيقبل الفيديو لحد 16 ميجا من غير ما يحوّله ملف

export function encode({ frames, stamps, end, slow, music, out, ffmpeg = 'ffmpeg' }) {
  // الفريمات بتوصل أحيانًا بترتيب مختلف عن وقتها
  const order = stamps.map((_, i) => i).sort((a, b) => stamps[a] - stamps[b])
  const at = order.map((i) => (stamps[i] - stamps[order[0]]) / slow)
  // آخر ثانيتين واقفين: كروم مابيبعتش فريم جديد، فالنهاية من وقت الجولة نفسه
  const count = Math.floor(Math.max(at.at(-1), (end - stamps[order[0]]) / slow) * FPS)
  const list = ['ffconcat version 1.0']
  let k = 0, worst = 0
  for (let i = 0; i < count; i++) {
    const t = i / FPS
    while (k + 1 < at.length && Math.abs(at[k + 1] - t) <= Math.abs(at[k] - t)) k++
    if (t > 1.5) worst = Math.max(worst, Math.abs(at[k] - t))
    list.push(`file 'f${String(order[k]).padStart(6, '0')}.jpg'`, `duration ${(1 / FPS).toFixed(6)}`)
  }
  const listFile = path.join(frames, 'list.txt')
  fs.writeFileSync(listFile, list.join('\n'))
  const seconds = count / FPS
  const rate = Math.min(5000, Math.floor((MAX_BYTES * 8) / seconds / 1000) - 170)
  const audio = music
    ? ['-ss', String(music.start || 0), '-i', music.file, '-map', '0:v', '-map', '1:a', '-af', `afade=t=in:d=0.3,afade=t=out:st=${(seconds - 2).toFixed(2)}:d=2`, '-c:a', 'aac', '-b:a', '160k']
    : []
  execFileSync(ffmpeg, [
    '-y', '-v', 'error', '-r', String(FPS), '-f', 'concat', '-safe', '0', '-i', listFile, ...audio, '-t', seconds.toFixed(3),
    '-vf', 'scale=1080:1920:out_color_matrix=bt709:out_range=tv,format=yuv420p', '-r', String(FPS),
    '-c:v', 'libx264', '-profile:v', 'high', '-crf', '21', '-preset', 'medium', '-maxrate', `${rate}k`, '-bufsize', `${rate * 2}k`,
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out,
  ], { stdio: ['ignore', 'inherit', 'inherit'] })
  return { seconds, bytes: fs.statSync(out).size, worst, still: seconds - at.at(-1), captured: stamps.length }
}

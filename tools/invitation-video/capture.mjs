// تصوير دعوة حية من أول الافتتاحية لآخر قسم في لقطة واحدة 1080×1920.
// وقت الصفحة كله متبطّأ K مرات (ساعة الجافاسكربت + حركات CSS + الفيديوهات) عشان كل فريم يلحق
// يتصوّر حتى على سيرفر من غير كارت شاشة، و encode.mjs بيرجّعه لسرعته الأصلية.
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const W = 432, H = 768, SCALE = 2.5 // = 1080×1920
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'

export async function capture({ url, out, slow = 5, limit = 80, onProgress = () => {} }) {
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({
    channel: 'chrome', // كروم الحقيقي: ‎Chromium‎ بتاع Playwright مابيشغّلش H.264
    args: [`--force-device-scale-factor=${SCALE}`, '--window-size=700,1000', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  })
  try {
    const context = await browser.newContext({ viewport: null, userAgent: UA, locale: 'ar' })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    // ‎deviceScaleFactor: 0‎ = مقاس الجهاز الحقيقي؛ لو اتكتب رقم اللقطات بتطلع 432×768
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 0, mobile: true })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    await cdp.send('Animation.enable')
    await page.route(/facebook\.(com|net)|googletagmanager|google-analytics/, (r) => r.abort())
    await page.exposeFunction('__tap', (x, y) => page.mouse.click(x, y))
    await page.addInitScript(slowClock, slow)
    const response = await page.goto(url, { waitUntil: 'load', timeout: 90_000 })
    if (!response || response.status() >= 400) throw new Error(`page ${response?.status() ?? 'failed'}`)
    await page.waitForSelector('section[data-block]', { state: 'attached', timeout: 60_000 })
    const info = await page.evaluate(prepare)
    await page.waitForTimeout(4000) // الصور والخطوط
    await page.evaluate(() => window.__video.slowOn())
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / slow })

    const stamps = [], writes = []
    cdp.on('Page.screencastFrame', (frame) => {
      const file = path.join(out, `f${String(stamps.length).padStart(6, '0')}.jpg`)
      stamps.push(frame.metadata.timestamp)
      writes.push(fs.promises.writeFile(file, Buffer.from(frame.data, 'base64')))
      cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {})
    })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92 })
    const wait = (ms) => page.waitForTimeout(ms * slow)

    if (info.intro) {
      await wait(1300)
      await openIntro(page, wait)
    }
    onProgress(25)
    await page.evaluate(tour, { limit })
    const end = Date.now() / 1000
    await cdp.send('Page.stopScreencast')
    await page.waitForTimeout(500)
    await Promise.all(writes)
    return { slow, stamps, end, music: info.music }
  } finally {
    await browser.close()
  }
}

/** ضغطة زي الضيف، وبعدها نستنى الافتتاحية تخلص بحركتها الكاملة. اللي محتاجة أكتر من ضغطة بتاخد غيرها. */
async function openIntro(page, wait) {
  const isOpen = () => page.evaluate(() => !document.querySelector('.lb-intro') || Boolean(window.__lbIntroState?.().isOpen))
  for (let step = 0; step < 56; step++) {
    if (await isOpen()) return
    if (step % 14 === 0) {
      const [x, y] = await page.evaluate(() => window.__video.introTarget())
      await page.mouse.click(x, y)
    }
    await wait(500)
  }
  await page.evaluate(() => window.__lbIntro?.open())
}

// ---------------------------------------------------------------- جوه الصفحة
function slowClock(K) {
  const now = performance.now.bind(performance), date = Date.now.bind(Date)
  const raf = window.requestAnimationFrame.bind(window), timeout = window.setTimeout.bind(window), interval = window.setInterval.bind(window)
  let on = false, p0 = 0, d0 = 0
  const clock = () => (on ? p0 + (now() - p0) / K : now())
  performance.now = clock
  Date.now = () => (on ? Math.round(d0 + (date() - d0) / K) : date())
  window.requestAnimationFrame = (fn) => raf(() => fn(clock()))
  window.setTimeout = (fn, ms = 0, ...a) => timeout(fn, on ? ms * K : ms, ...a)
  window.setInterval = (fn, ms = 0, ...a) => interval(fn, on ? ms * K : ms, ...a)
  const slowDown = (m) => { m.defaultPlaybackRate = 1 / K; m.playbackRate = 1 / K }
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function (...a) { if (on) slowDown(this); return play.apply(this, a) }
  window.__video = {
    slowOn() { p0 = now(); d0 = date(); on = true; document.querySelectorAll('video').forEach(slowDown) },
  }
}

/** تجهيز الدعوة للفيديو: يشيل اللي مالوش معنى في فيديو (أزرار، خريطة، تأكيد حضور، عدّاد). */
function prepare() {
  const style = document.createElement('style')
  style.textContent = `.lb-autoscroll,.lb-music,.lb-lang,.lb-back,.lb-share-fab,.lb-cta,.lb-map,section iframe,section .lb-btn,.v-off,
    section[data-block-type="rsvp"],section[data-block-type="wishes"],section[data-block-type="qr"],section[data-block-type="buttons"]{display:none!important}
    .v-hush{opacity:0!important;transition:none!important;animation:none!important}
    html{scroll-behavior:auto!important;scrollbar-width:none} ::-webkit-scrollbar{display:none}`
  document.head.append(style)
  const text = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()

  // «اضغط» و«اسحب»: تعليمات للي ماسك التلفون. بتختفي بس بتفضل بتستقبل الضغطة
  const HINT = /^(اضغط|المس|دوس|انقر|اسحب|حرّك|حرك|افتح|لمسة|tap|touch|click|press|swipe|slide|scroll|open|add to|أضف|أضيف|إضافة)(?=$|[\s:!.])/i
  for (const el of document.querySelectorAll('.lb-intro *, section *')) {
    if (el.closest('style,script,svg') || el.classList.contains('v-hush')) continue
    const s = text(el)
    if (!s || s.length > 60 || !HINT.test(s.replace(/^[^\p{L}]+/u, ''))) continue
    // زرار صغير بيختفي كله؛ أما ظرف أو وردة جوّاها الجملة فالجملة بس
    const button = el.closest('button,a,[role="button"]')
    if (button && button.offsetHeight < 80) button.classList.add('v-hush')
    else if (el !== button) el.classList.add('v-hush')
    else if (!el.children.length) el.style.color = 'transparent'
  }

  // العدّاد: أصغر صندوق فيه تلات وحدات وقت على الأقل، أيًا كان شكله في القالب
  const UNITS = [/يوم|أيام|days?/i, /ساعة|ساعات|hours?|hrs/i, /دقيقة|دقائق|دقايق|min(ute)?s?/i, /ثانية|ثواني|ثوان|sec(ond)?s?/i]
  const units = (el) => { const s = text(el); return s.length < 160 ? UNITS.filter((re) => re.test(s)).length : 0 }
  for (const section of document.querySelectorAll('section[data-block]')) {
    let box = [...section.querySelectorAll('*')].filter((el) => !el.closest('style,script') && units(el) >= 3).pop()
    if (!box) continue
    while (box.parentElement && box.parentElement !== section && text(box.parentElement) === text(box)) box = box.parentElement
    box.classList.add('v-off')
    // من غير العدّاد: لو مفيش تاريخ في القسم يبقى مالوش لازمة، ولو فيه العنوان بيتغيّر
    const rest = [...section.querySelectorAll('*')].filter((el) => !el.closest('style,script,.v-off') && !el.children.length)
    if (!/[\d٠-٩]/.test(rest.map(text).join(' '))) section.classList.add('v-off')
    for (const el of rest) {
      if (/باقي|باقى|متبقي|العد التنازلي|العدّ التنازلي/.test(text(el))) el.textContent = 'موعد فرحتنا'
      else if (/count\s?down|counting|until/i.test(text(el))) el.textContent = 'Save the Date'
    }
  }
  for (const img of document.images) img.loading = 'eager'

  window.__video.introTarget = () => {
    const button = [...document.querySelectorAll('.lb-intro button, .lb-intro [role="button"]')].find((b) => {
      const r = b.getBoundingClientRect()
      return r.width > 20 && r.height > 20 && r.top >= 0 && r.bottom <= innerHeight && !/sound|mute|صوت/i.test(b.className + b.getAttribute('aria-label'))
    })
    const r = button?.getBoundingClientRect()
    return r ? [r.left + r.width / 2, r.top + r.height / 2] : [innerWidth / 2, innerHeight / 2]
  }
  const boot = JSON.parse(document.getElementById('invite-data')?.textContent || '{}')
  const find = (o, depth = 0) => {
    if (!o || typeof o !== 'object' || depth > 3) return null
    if (o.music && typeof o.music === 'object' && o.music.url) return o.music
    for (const v of Object.values(o)) { const m = Array.isArray(v) ? null : find(v, depth + 1); if (m) return m }
    return null
  }
  const music = find(boot)
  return {
    intro: Boolean(document.querySelector('.lb-intro')),
    music: music && { url: new URL(music.url, location.href).href, start: music.start || 0, end: music.end || 0 },
  }
}

/** جولة هادية على الأقسام: القسم القصير بيقف قدامه على قد كلامه، والطويل بيعدّي عليه بتمرير متصل. */
async function tour({ limit }) {
  // التمرير التلقائي بتاع الدعوة بيتخانق مع الجولة. الحدث من body: المستمع بيتأكد إن الهدف عنصر
  const stopAutoScroll = () => document.body.dispatchEvent(new Event('wheel', { bubbles: true }))
  window.scrollBy = () => {}
  stopAutoScroll()
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const top = (el) => el.getBoundingClientRect().top + scrollY
  const end = () => document.documentElement.scrollHeight - innerHeight
  const smooth = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2)
  const steady = (k) => (k < 0.08 ? (k * k) / 0.16 : k > 0.92 ? 0.92 - (1 - k) ** 2 / 0.16 : k - 0.04) / 0.92
  const go = (to, ms, ease) => new Promise((done) => {
    const from = scrollY, goal = Math.max(0, Math.min(to, end())), t0 = performance.now()
    if (Math.abs(goal - from) < 4) return done()
    const step = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms))
      scrollTo(0, from + (goal - from) * ease(k))
      if (k < 1) requestAnimationFrame(step)
      else done()
    }
    requestAnimationFrame(step)
  })
  const visible = (el) => { const b = el.getBoundingClientRect(); return b.width > 10 && b.height > 8 && getComputedStyle(el).visibility !== 'hidden' }
  const digits = (s) => Number(s.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  const label = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim()
  /** القسم اللي بيتفتح أو بيتقلّب بالضغط: كام ضغطة وعلى إيه. */
  const taps = (section) => {
    const strip = [...section.querySelectorAll('*')].find((el) =>
      el.children.length > 1 && el.scrollWidth > el.clientWidth * 1.3 && /auto|scroll/.test(getComputedStyle(el).overflowX))
    if (strip) return { strip, times: Math.min(strip.children.length, 12) - 1, view: strip }
    const buttons = [...section.querySelectorAll('button,[role="button"]')].filter((b) => visible(b) && !b.closest('.lb-btn,a,form'))
    const next = buttons.find((b) => /^(next|التالي|التالى|اللي بعد)/i.test(label(b)))
    const dots = buttons.filter((b) => /^\D{0,12}\s[\d٠-٩]+$/.test(label(b))).length
    const deck = section.querySelector('[class*="deck"]')
    const counter = [...section.querySelectorAll('*')].map((el) => !el.children.length && /^\s*[\d٠-٩]+\s*\/\s*([\d٠-٩]+)\s*$/.exec(el.textContent)).find(Boolean)
    const pages = (counter && digits(counter[1])) || dots || deck?.children.length || (next ? 5 : 0)
    if (pages > 1 && (next || deck)) return { target: next ?? deck, times: Math.min(pages, 12) - 1, view: deck ?? next.closest('[class]').parentElement }
    // حاجة بتتفتح بالضغط: زرار، أو جملة «اضغط» جوّه الكارت نفسه
    const reveal = buttons.find((b) => !/^(prev|السابق|close|إغلاق)|sound|mute|صوت|calendar|تقويم|التقويم/i.test(label(b)))
      ?? [...section.querySelectorAll('.v-hush')].find((el) => visible(el) && !el.closest('a,.lb-btn,form') && !/calendar|تقويم/i.test(label(el)))
    return reveal ? { target: reveal, times: 1, view: reveal, reveal: true } : null
  }
  /** شريط بيتسحب بالجنب: كل عنصر ييجي في النص. */
  const slide = async ({ strip }, pace) => {
    strip.style.scrollSnapType = 'none'
    const middle = (el) => { const b = el.getBoundingClientRect(); return b.left + b.width / 2 }
    for (const item of [...strip.children].slice(1, 12)) {
      const from = strip.scrollLeft, by = middle(item) - middle(strip), t0 = performance.now()
      if (Math.abs(by) < 8) continue
      await new Promise((done) => {
        const step = (t) => {
          const k = Math.min(1, Math.max(0, (t - t0) / 600))
          strip.scrollLeft = from + by * smooth(k)
          if (k < 1) requestAnimationFrame(step)
          else done()
        }
        requestAnimationFrame(step)
      })
      if (Math.abs(strip.scrollLeft - from) < 4) continue
      await wait(1000 * Math.max(0.75, pace))
    }
  }
  const tap = async (section, plan, pace) => {
    const b = plan.view.getBoundingClientRect()
    if (b.top < 0 || b.bottom > innerHeight) await go(scrollY + b.top - (innerHeight - Math.min(b.height, innerHeight)) / 2, 600, smooth)
    if (plan.strip) return slide(plan, pace)
    for (let i = 0; i < plan.times; i++) {
      const at = plan.target.getBoundingClientRect()
      await window.__tap(at.left + at.width / 2, at.top + at.height / 2)
      await wait(plan.times > 1 ? 1500 * Math.max(0.75, pace) : 2300)
    }
    if (plan.reveal) await settle(section)
  }
  /** آخر كلام أو صورة في القسم: اللي بعدها زخرفة أو مكان الخريطة المخفية. */
  const contentEnd = (el) => Math.max(...[...el.querySelectorAll('*')]
    .filter((x) => (x.matches('img,video') || (!x.children.length && x.textContent.trim() && !x.closest('style,script'))) && visible(x))
    .map((x) => x.getBoundingClientRect().bottom + scrollY), top(el))
  /** البرنامج: كتير منه بيتحرّك مع التمرير نفسه، فبنعدّي عليه بدل ما نقف. */
  const isProgramme = (el) => (el.innerText.match(/[\d٠-٩]{1,2}[:٫.][\d٠-٩]{2}/g) ?? []).length >= 3
  /** وقفة بتتحرّك سنة صغيرة، زي حد بيقرا وهو بيمرّر. */
  const drift = async (target, ms) => {
    await go(target - innerHeight * 0.05, 800, smooth)
    await go(target + innerHeight * 0.05, ms, steady)
  }
  const words = (el) => (el.innerText || '').split(/\s+/).filter(Boolean).length
  const hold = (n) => Math.min(4200, 1700 + n * 110)
  // حركة دخول لسه شغالة في القسم (كارت بيطلع من ظرف، كلام بيتكتب): نستناها تخلص وبعدها ثانية للقراية
  const settle = async (el) => {
    const busy = () => el.getAnimations({ subtree: true }).some((a) => {
      const timing = a.effect?.getComputedTiming()
      return a.playState === 'running' && timing && timing.iterations === 1 && timing.endTime < 8000
    })
    let waited = 0
    for (; waited < 3500 && busy(); waited += 250) await wait(250)
    if (waited) await wait(900)
  }
  const sections = [...document.querySelectorAll('section[data-block]')].filter((el) => el.offsetHeight > 40)
  const plans = new Map(sections.map((el) => [el, taps(el)]))
  const total = sections.reduce((sum, el) => sum + 800 + (plans.get(el)?.times ?? 0) * 1500 + (el.offsetHeight > innerHeight * 1.2 ? 1300 + el.offsetHeight * 9 : hold(words(el))), 0)
  const pace = Math.max(0.55, Math.min(1, (limit * 1000 - 14000) / total))

  await wait(2600) // أول قسم لسه بيظهر بعد الافتتاحية
  if (sections[0]) await settle(sections[0])
  for (const [i, el] of sections.entries()) {
    stopAutoScroll()
    const h = el.offsetHeight, y = top(el), plan = plans.get(el)
    if (y + h <= scrollY + innerHeight + 8) { // ظاهر كله أصلاً
      if (i) await wait(500 * pace)
      await settle(el)
      if (plan) await tap(el, plan, pace)
      continue
    }
    if (h > innerHeight * 0.6 && !plan && isProgramme(el)) {
      await go(Math.max(scrollY, y - innerHeight * 0.3), 800, smooth)
      const last = Math.min(end(), y + h - innerHeight * 0.55)
      await go(last, Math.max(3000, (last - scrollY) * 10.5 * pace), steady)
      await wait(600 * pace)
    } else if (h <= innerHeight * 1.2) {
      const target = h < innerHeight ? y - (innerHeight - h) / 2 : y + (h - innerHeight) / 2
      const at = Math.max(target, scrollY)
      if (plan) {
        await go(at, 800, smooth)
        await wait(plan.reveal ? 900 : hold(words(el)) * pace)
        await tap(el, plan, pace)
        if (plan.reveal) await wait(hold(words(el)) * 0.6 * pace)
      } else {
        await drift(Math.min(at, end()), hold(words(el)) * pace)
        await settle(el)
      }
    } else {
      if (y > scrollY + 4) await go(y, 800, smooth)
      await wait(700 * pace)
      if (plan) {
        const deck = scrollY + plan.view.getBoundingClientRect().bottom - innerHeight * 0.8
        if (deck > scrollY) await go(deck, (deck - scrollY) * 10.5 * pace, steady)
        await tap(el, plan, pace)
      }
      const last = Math.max(scrollY, Math.min(end(), y + h - innerHeight * 0.78, contentEnd(el) - innerHeight * 0.7))
      await go(last, Math.max(1500, (last - scrollY) * 10.5 * pace), steady)
      await wait(700 * pace)
    }
  }
  await go(end(), 1200, smooth)
  await wait(2000)
}

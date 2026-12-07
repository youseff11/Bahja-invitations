// توقيع بهجة الافتراضي آخر كل دعوة: سطر صغير + الاسم بخط يد + ٤ أيقونات (واتساب، فيسبوك، إنستجرام، الموقع).
// من غير خلفية ولا خط فوق: بياخد لون خلفية الدعوة نفسها، والدهبي بيتقري على الفاتح والغامق.

const SITE = 'https://www.bahja-invitations.com/'

const LINKS: { href: string; label: string; path: string }[] = [
  {
    href: 'https://wa.me/201001596652',
    label: 'WhatsApp',
    path: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 2.9 2.9 0 0 0-.9 2.2 5 5 0 0 0 1.1 2.7 11.5 11.5 0 0 0 4.4 3.9c1.6.7 2.3.8 3.1.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.6-.3z',
  },
  {
    href: 'https://www.facebook.com/share/1DpvMVa7TA/',
    label: 'Facebook',
    path: 'M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.5 1.6-1.5h1.7V4.4a22 22 0 0 0-2.5-.1c-2.4 0-4.1 1.5-4.1 4.2v2.3H7.5V14h2.7v8z',
  },
  {
    href: 'https://www.instagram.com/bahjainvitations/',
    label: 'Instagram',
    path: 'M12 7.3A4.7 4.7 0 1 0 16.7 12 4.7 4.7 0 0 0 12 7.3zm0 7.8a3.1 3.1 0 1 1 3.1-3.1 3.1 3.1 0 0 1-3.1 3.1zm6-8a1.1 1.1 0 1 1-1.1-1.1A1.1 1.1 0 0 1 18 7.1zM21.9 8.2a5.5 5.5 0 0 0-1.5-3.9 5.5 5.5 0 0 0-3.9-1.5c-1.5-.1-6-.1-7.6 0a5.5 5.5 0 0 0-3.9 1.5 5.5 5.5 0 0 0-1.5 3.9c-.1 1.5-.1 6 0 7.6a5.5 5.5 0 0 0 1.5 3.9 5.5 5.5 0 0 0 3.9 1.5c1.5.1 6 .1 7.6 0a5.5 5.5 0 0 0 3.9-1.5 5.5 5.5 0 0 0 1.5-3.9c.1-1.5.1-6 0-7.6zm-2 9.2a3.1 3.1 0 0 1-1.8 1.8c-1.2.5-4.1.4-5.4.4s-4.2.1-5.4-.4a3.1 3.1 0 0 1-1.8-1.8c-.5-1.2-.4-4.1-.4-5.4s-.1-4.2.4-5.4a3.1 3.1 0 0 1 1.8-1.8c1.2-.5 4.1-.4 5.4-.4s4.2-.1 5.4.4a3.1 3.1 0 0 1 1.8 1.8c.5 1.2.4 4.1.4 5.4s.1 4.2-.4 5.4z',
  },
  {
    href: SITE,
    label: 'Website',
    path: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm6.9 6h-2.9a15.7 15.7 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4a14 14 0 0 1 1.9 4h-3.8A14 14 0 0 1 12 4zM4.3 14a7.9 7.9 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4zm.8 2h2.9a15.7 15.7 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16zM8 8H5.1a8 8 0 0 1 4.3-3.6A15.7 15.7 0 0 0 8 8zm4 12a14 14 0 0 1-1.9-4h3.8A14 14 0 0 1 12 20zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6A15.7 15.7 0 0 0 16 16h2.9a8 8 0 0 1-4.3 3.6zM16.3 14a16.5 16.5 0 0 0 0-4h3.4a7.9 7.9 0 0 1 0 4z',
  },
]

/** قسم دعاية يدوي قديم (custom_html-brad / branding-*) موجود في الدعوة؟ ساعتها التوقيع الافتراضي مايتكررش. */
export function hasOwnBranding(blocks: { id: string }[]): boolean {
  return blocks.some((b) => /(^|-)(brad|branding)(-|$)/.test(b.id))
}

export function BrandFooter({ label, siteUrl }: { label: string; siteUrl?: string }) {
  const site = siteUrl && /^https?:\/\//.test(siteUrl) ? siteUrl : SITE
  return (
    <footer className="lb-footer">
      <p className="lb-footer__k">{label}</p>
      <a className="lb-footer__brand" href={site} target="_blank" rel="noopener">
        Bahja-invitations
      </a>
      <div className="lb-footer__row">
        {LINKS.map((l) => (
          <a key={l.label} className="lb-footer__a" href={l.label === 'Website' ? site : l.href} target="_blank" rel="noopener" aria-label={l.label}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={l.path} />
            </svg>
          </a>
        ))}
      </div>
    </footer>
  )
}

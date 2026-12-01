'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import wordmark from '@/assets/logo_text_white.svg'
import styles from './Header.module.css'

/**
 * 헤더의 상호작용 부분. 라벨은 서버에서 CMS 로 읽어 `Header.tsx` 가 내려 준다 (A2 · F10).
 *
 * 타입을 `@/lib/content` 에서 가져오지 않고 여기에 다시 적는다 — 그 모듈은 `server-only` 라
 * 값이든 타입이든 클라이언트 파일에서 참조하지 않는 편이 번들 경계를 명확히 한다.
 */
export type HeaderNavItem = { readonly href: string; readonly label: string }
const subscribeHydration = () => () => {}
const hydrated = () => true
const serverHydrated = () => false

export default function HeaderNav({ items }: { items: readonly HeaderNavItem[] }) {
  const pathname = usePathname()
  const enhanced = useSyncExternalStore(subscribeHydration, hydrated, serverHydrated)
  // 메뉴는 "열었던 그 경로"에서만 열려 있다. 라우트가 바뀌면 파생적으로 닫히므로
  // 이펙트에서 setState 를 호출할 필요가 없다 (react-hooks/set-state-in-effect).
  // 뒤로가기/앞으로가기에도 그대로 동작한다.
  const [openedAt, setOpenedAt] = useState<string | null>(null)
  const open = openedAt === pathname

  const panelRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  const close = useCallback(() => setOpenedAt(null), [])

  /* 내비가 첫 화면 위에서는 투명하게 떠 있다가, 스크롤이 그 화면을 벗어나면 앉는다.
     사진 밝기를 미리 알 수 없으니 계속 투명하게 두면 흰 글자가 언젠가 밝은 사진 위에 놓인다.
     rAF 로 한 프레임에 한 번만 읽는다 — scroll 이벤트마다 레이아웃을 읽으면 스크롤이 끊긴다. */
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    let queued = false
    const read = () => {
      queued = false
      setScrolled(window.scrollY > window.innerHeight * 0.6)
    }
    const onScroll = () => {
      if (queued) return
      queued = true
      requestAnimationFrame(read)
    }
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // 열려 있는 동안: Esc 로 닫기, 배경 스크롤 잠금, 포커스를 패널 안에 가둔다
  useEffect(() => {
    if (!open) return
    const mobile = window.matchMedia('(max-width: 767px)')
    if (!mobile.matches) return
    const onBreakpoint = () => { if (!mobile.matches) close() }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenedAt(null)
        toggleRef.current?.focus()
        return
      }
      // 브레이크포인트를 넘은 뒤 닫힘이 반영되기 전 프레임에도 데스크톱 Tab 을 가두지 않는다.
      if (e.key !== 'Tab' || !mobile.matches) return

      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled])'
      )
      if (!focusables?.length) return
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    mobile.addEventListener('change', onBreakpoint)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKeyDown)
      mobile.removeEventListener('change', onBreakpoint)
    }
  }, [open, close])

  return (
    <header className={styles.nav} data-enhanced={enhanced ? '' : undefined} data-home={pathname === '/' ? '' : undefined} data-theme="dark" data-scrolled={scrolled ? '' : undefined}>
      <div className={styles.inner}>
        {/* 홈에 있을 때만 aria-current 를 붙인다 — 나머지 경로에서는 속성 자체가 없어야 한다.
            `false` 를 넘기면 `aria-current="false"` 가 실제로 렌더돼 의미가 뒤집힌다. */}
        <Link
          href="/"
          className={styles.brand}
          onClick={close}
          aria-label="ICAROS 홈"
          aria-current={pathname === '/' ? 'page' : undefined}
        >
          <Image src={wordmark} alt="ICAROS" className={styles.wordmark} priority />
        </Link>

        <button
          ref={toggleRef}
          type="button"
          className={styles.toggle}
          aria-label={open ? '메뉴 닫기' : '메뉴 열기'}
          aria-expanded={open}
          aria-controls="nav-menu"
          onClick={() => setOpenedAt((v) => (v === pathname ? null : pathname))}
        >
          <span className={styles.bar} aria-hidden="true" />
          <span className={styles.bar} aria-hidden="true" />
          <span className={styles.bar} aria-hidden="true" />
        </button>

        <div
          ref={panelRef}
          id="nav-menu"
          className={`${styles.menu} ${open ? styles.menuOpen : ''}`}
        >
          <ul className={styles.list}>
            {items.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={styles.link} onClick={close}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </header>
  )
}

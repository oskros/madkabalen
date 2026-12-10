import { useId, type CSSProperties } from 'react'

type Suit = 'beet' | 'broccoli' | 'leaf' | 'berry'

function Glyph({ suit }: { suit: Suit }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg className="glyph" viewBox="-16 -16 32 32" aria-hidden="true">
      {suit === 'beet' && (
        <g transform="translate(0 -1) scale(0.8) translate(0.1 1.4)">
          {[-36, 36, 0].map((r) => (
            <g key={r} transform={`translate(0 -3.45) rotate(${r})`}>
              <path className="logo-accent-stroke" d={r ? 'M0 0V-6.5' : 'M0 0V-7.5'} strokeWidth="2" strokeLinecap="round" />
              <ellipse className="logo-ink-fill" cx="0" cy={r ? -9.4 : -11} rx="3.3" ry={r ? 5.4 : 6} />
              <path className="logo-accent-stroke" d={r ? 'M0 -4V-7.5' : 'M0 -5V-8.5'} strokeWidth="1.3" strokeLinecap="round" />
            </g>
          ))}
          <path className="logo-accent-fill" d="M0 10.45 C-7.92 4.18 -11 0 -11 -4.95 a5.5 5.5 0 0 1 11 0 a5.5 5.5 0 0 1 11 0 C11 0 7.92 4.18 0 10.45z" />
          <path className="logo-accent-stroke" d="M0 8.8 C0.3 12.8 1 14.8 3.5 16.8" fill="none" strokeWidth="1.9" strokeLinecap="round" />
        </g>
      )}
      {suit === 'broccoli' && (
        <g transform="translate(0 -1) scale(1.048)" className="logo-ink-fill">
          <circle cx="0" cy="-7.2" r="4.7" />
          <circle cx="-5.3" cy="-4.3" r="4.3" />
          <circle cx="5.3" cy="-4.3" r="4.3" />
          <circle cx="-8" cy="1" r="4.1" />
          <circle cx="8" cy="1" r="4.1" />
          <circle cx="0" cy="-1" r="6" />
          <path d="M-2.7 3L-3.3 12h6.6L2.7 3z" />
          <path className="logo-ink-stroke" d="M0 9.5L-7.5 3.5M0 9.5L7.5 3.5" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}
      {suit === 'leaf' && (
        <g transform="scale(1.07) translate(0.1 -1.4)">
          <mask id={`${id}l`} maskUnits="userSpaceOnUse" x="-16" y="-16" width="32" height="32">
            <rect x="-16" y="-16" width="32" height="32" fill="#fff" />
            <g fill="none" stroke="#000" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M0 -6.5V8" />
              <path d="M0 3.5L-5.5 -1M0 3.5L5.5 -1M0 -1.5L-3.5 -4.5M0 -1.5L3.5 -4.5" />
            </g>
          </mask>
          <g mask={`url(#${id}l)`}>
            <path className="logo-ink-fill" d="M0 -11C6 -5 10 -1 10 4a5 5 0 0 1 -10 0a5 5 0 0 1 -10 0C-10 -1 -6 -5 0 -11z" />
          </g>
          <path className="logo-ink-stroke" d="M0 6V12.5" strokeWidth="2.8" strokeLinecap="round" />
        </g>
      )}
      {suit === 'berry' && (
        <g transform="translate(0 2) scale(0.965) translate(0 0.9)">
          <mask id={`${id}b`} maskUnits="userSpaceOnUse" x="-16" y="-16" width="32" height="32">
            <rect x="-16" y="-16" width="32" height="32" fill="#fff" />
            <g fill="none" stroke="#000" strokeWidth="1.2" strokeLinecap="round">
              {[[-3.2, -3.4], [3.2, -3.4], [0, -0.2], [-2.6, 3.4], [2.6, 3.4], [0, 6.8]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="0.3" />)}
            </g>
          </mask>
          <g mask={`url(#${id}b)`}>
            <path className="logo-accent-fill logo-accent-stroke" d="M0 -10L7.75 0L0 10L-7.75 0z" transform="translate(0 1.5)" strokeWidth="3" strokeLinejoin="round" />
          </g>
          {[[-64, 3.9], [0, 3], [64, 3.9]].map(([r, ry]) => (
            <ellipse key={r} className="logo-ink-fill" cx="0" cy="-3.3" rx="1.9" ry={ry} transform={`translate(0 -8.3) rotate(${r})`} />
          ))}
        </g>
      )}
    </svg>
  )
}

const SUITS: Suit[] = ['beet', 'broccoli', 'berry', 'leaf']

function Suits({ className }: { className: string }) {
  return (
    <span className={`suits ${className}`} aria-hidden="true">
      {SUITS.map((s, i) => <span key={s} className="suit" style={{ '--i': i } as CSSProperties}><Glyph suit={s} /></span>)}
    </span>
  )
}

export const SuitTile = () => <Suits className="suit-tile" />
export const SuitRow = () => <Suits className="suit-row" />

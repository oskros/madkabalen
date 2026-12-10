import { useId } from 'react'

export function Logo({ className }: { className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg className={`logo${className ? ` ${className}` : ''}`} viewBox="4.6 3.6 56.8 56.8" aria-hidden="true">
      <g transform="translate(19.75 17.5) scale(0.699) translate(0.1 1.4)">
      <g transform="translate(0 -3.45) rotate(-36)">
      <path className="logo-accent-stroke" d="M0 0V-6.5" strokeWidth="2" strokeLinecap="round" />
      <ellipse className="logo-ink-fill" cx="0" cy="-9.4" rx="3.3" ry="5.4" />
      <path className="logo-accent-stroke" d="M0 -4V-7.5" strokeWidth="1.3" strokeLinecap="round" />
      </g>
      <g transform="translate(0 -3.45) rotate(36)">
      <path className="logo-accent-stroke" d="M0 0V-6.5" strokeWidth="2" strokeLinecap="round" />
      <ellipse className="logo-ink-fill" cx="0" cy="-9.4" rx="3.3" ry="5.4" />
      <path className="logo-accent-stroke" d="M0 -4V-7.5" strokeWidth="1.3" strokeLinecap="round" />
      </g>
      <g transform="translate(0 -3.45) rotate(0)">
      <path className="logo-accent-stroke" d="M0 0V-7.5" strokeWidth="2" strokeLinecap="round" />
      <ellipse className="logo-ink-fill" cx="0" cy="-11" rx="3.3" ry="6" />
      <path className="logo-accent-stroke" d="M0 -5V-8.5" strokeWidth="1.3" strokeLinecap="round" />
      </g>
      <path className="logo-accent-fill" d="M0 10.45 C-7.92 4.18 -11 0 -11 -4.95 a5.5 5.5 0 0 1 11 0 a5.5 5.5 0 0 1 11 0 C11 0 7.92 4.18 0 10.45z" />
      <path className="logo-accent-stroke" d="M0 8.8 C0.3 12.8 1 14.8 3.5 16.8" fill="none" strokeWidth="1.9" strokeLinecap="round" />
      </g>
      <g transform="translate(44.25 17.5) scale(1.048) translate(0 0)">
      <g className="logo-ink-fill">
      <circle cx="0" cy="-7.2" r="4.7" />
      <circle cx="-5.3" cy="-4.3" r="4.3" />
      <circle cx="5.3" cy="-4.3" r="4.3" />
      <circle cx="-8" cy="1" r="4.1" />
      <circle cx="8" cy="1" r="4.1" />
      <circle cx="0" cy="-1" r="6" />
      <path d="M-2.7 3L-3.3 12h6.6L2.7 3z" />
      <path className="logo-ink-stroke" d="M0 9.5L-7.5 3.5M0 9.5L7.5 3.5" strokeWidth="2.6" strokeLinecap="round" />
      </g>
      </g>
      <g transform="translate(19.75 46.5) scale(1.07) translate(0.1 -1.4)">
      <mask id={`${id}m29`} maskUnits="userSpaceOnUse" x="-16" y="-16" width="32" height="32">
      <rect x="-16" y="-16" width="32" height="32" fill="#fff" />
      <g fill="none" stroke="#000" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M0 -6.5V8" />
      <path d="M0 3.5L-5.5 -1M0 3.5L5.5 -1M0 -1.5L-3.5 -4.5M0 -1.5L3.5 -4.5" />
      </g>
      </mask>
      <g mask={`url(#${id}m29)`}>
      <path className="logo-ink-fill" d="M0 -11C6 -5 10 -1 10 4a5 5 0 0 1 -10 0a5 5 0 0 1 -10 0C-10 -1 -6 -5 0 -11z" />
      </g>
      <path className="logo-ink-stroke" d="M0 6V12.5" strokeWidth="2.8" strokeLinecap="round" />
      </g>
      <g transform="translate(44.25 46.5) scale(0.965) translate(0 0.9)">
      <mask id={`${id}m30`} maskUnits="userSpaceOnUse" x="-16" y="-16" width="32" height="32">
      <rect x="-16" y="-16" width="32" height="32" fill="#fff" />
      <g fill="none" stroke="#000" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="-3.2" cy="-3.4" r="0.3" />
      <circle cx="3.2" cy="-3.4" r="0.3" />
      <circle cx="0" cy="-0.2" r="0.3" />
      <circle cx="-2.6" cy="3.4" r="0.3" />
      <circle cx="2.6" cy="3.4" r="0.3" />
      <circle cx="0" cy="6.8" r="0.3" />
      </g>
      </mask>
      <g mask={`url(#${id}m30)`}>
      <path className="logo-accent-fill logo-accent-stroke" d="M0 -10L7.75 0L0 10L-7.75 0z" transform="translate(0 1.5)" strokeWidth="3" strokeLinejoin="round" />
      </g>
      <ellipse className="logo-ink-fill" cx="0" cy="-3.3" rx="1.9" ry="3.9" transform="translate(0 -8.3) rotate(-64)" />
      <ellipse className="logo-ink-fill" cx="0" cy="-3.3" rx="1.9" ry="3" transform="translate(0 -8.3) rotate(0)" />
      <ellipse className="logo-ink-fill" cx="0" cy="-3.3" rx="1.9" ry="3.9" transform="translate(0 -8.3) rotate(64)" />
      </g>
    </svg>
  )
}

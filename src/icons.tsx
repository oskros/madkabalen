const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', 'aria-hidden': true } as const

export const Lock = () => (
  <svg {...base}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
)
export const Unlock = () => (
  <svg {...base}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></svg>
)
export const Shuffle = () => (
  <svg {...base}><path d="M3 7h3.5c2 0 3.2 1 4.3 2.7l2.4 4.6c1 1.7 2.3 2.7 4.3 2.7H21" /><path d="M3 17h3.5c1.3 0 2.3-.4 3.1-1.2M14.4 8.2c.8-.8 1.8-1.2 3.1-1.2H21" /><path d="m18 4 3 3-3 3M18 14l3 3-3 3" /></svg>
)
export const Left = () => <svg {...base}><path d="m15 18-6-6 6-6" /></svg>
export const Right = () => <svg {...base}><path d="m9 18 6-6-6-6" /></svg>
export const Spark = () => (
  <svg {...base}><path d="M10 3.5 11.8 8.2 16.5 10 11.8 11.8 10 16.5 8.2 11.8 3.5 10 8.2 8.2Z" /><path d="M18 14.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9Z" /></svg>
)
export const Calendar = () => (
  <svg {...base}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
)
export const Basket = () => (
  <svg {...base}><path d="M4 10h16l-1.5 9a2 2 0 0 1-2 1.7h-9a2 2 0 0 1-2-1.7z" /><path d="m8 10 4-6 4 6" /></svg>
)
export const House = () => (
  <svg {...base}><path d="M4 11 12 4l8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" /></svg>
)
export const Gear = () => (
  <svg {...base}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
)
export const Loader = () => (
  <svg {...base} className="spin"><path d="M12 3a9 9 0 1 0 9 9" /></svg>
)
export const Sliders = () => (
  <svg {...base}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
)
export const Search = () => (
  <svg {...base}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
)
export const Book = () => (
  <svg {...base}><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" /></svg>
)
export const Drumstick = () => (
  <svg {...base}><path d="M15.5 13.5c3-1 5-3.6 4.5-6.7A4.9 4.9 0 0 0 15.2 3c-3.1-.5-5.7 1.5-6.7 4.5-.5 1.4-.4 3 .3 4.3L5.6 15a2.2 2.2 0 1 0-1.3 3.2 2.2 2.2 0 1 0 3.2-1.3l3.2-3.2c1.3.7 2.9.8 4.3.3Z" /></svg>
)
export const Pig = () => (
  <svg {...base}><path d="M19 9.5c.8-.5 1.5-1.4 1.5-2.5-1.3 0-2.2.4-2.8 1A7.6 7.6 0 0 0 12 6c-4.4 0-8 2.7-8 6.5 0 1.8.8 3.4 2 4.6V20h3v-1.6c.9.3 1.9.4 3 .4s2.1-.1 3-.4V20h3v-2.9c.9-.8 1.6-1.8 1.9-2.9H21v-3.5h-1.2c-.2-.4-.5-.8-.8-1.2Z" /><circle cx="15.5" cy="11" r=".6" fill="currentColor" /></svg>
)
export const Steak = () => (
  <svg {...base}><path d="M16.5 4C12 4 10.5 6.5 7.5 8 4.7 9.4 3 11.4 3 14c0 3.6 3.4 6 8 6 6 0 10-4.2 10-10 0-3.5-1.8-6-4.5-6Z" /><circle cx="15" cy="9.5" r="2" /></svg>
)
export const Fish = () => (
  <svg {...base}><path d="M6.5 12c2-3.5 5.2-5.5 8.5-5.5 3.5 0 6 2.8 6.5 5.5-.5 2.7-3 5.5-6.5 5.5-3.3 0-6.5-2-8.5-5.5Z" /><path d="M6.5 12 2.5 8.5v7Z" /><circle cx="17" cy="11" r=".6" fill="currentColor" /></svg>
)
export const Leaf = () => (
  <svg {...base}><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z" /><path d="M2 21c0-3 1.9-5.4 5.1-6 2.4-.5 4.9-2 5.9-4" /></svg>
)
export const Sprout = () => (
  <svg {...base}><path d="M12 21v-9" /><path d="M12 12c0-3.9-3.1-7-7-7 0 3.9 3.1 7 7 7Z" /><path d="M12 14c0-3.3 2.7-6 6-6 0 3.3-2.7 6-6 6Z" /></svg>
)
export const Plate = () => (
  <svg {...base}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /></svg>
)
export const Pin = () => (
  <svg {...base}><path d="M12 17v5" /><path d="M9 10.8V4h6v6.8l2.5 3.2V17h-11v-3Z" /></svg>
)
export const Hourglass = () => <svg {...base}><path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" /></svg>
export const Clock = () => (
  <svg {...base}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
)
export const Info = () => <svg {...base}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.5" /></svg>
export const Check = () => <svg {...base}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
export const Close = () => <svg {...base}><path d="M18 6 6 18M6 6l12 12" /></svg>
export const Plus = () => <svg {...base}><path d="M12 5v14M5 12h14" /></svg>
export const Bell = () => (
  <svg {...base}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>
)
export const External = () => (
  <svg {...base}><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
)
export const LogOut = () => (
  <svg {...base}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></svg>
)
export const Trash = () => (
  <svg {...base}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>
)
export const Send = () => (
  <svg {...base}><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
)
export const Back = () => <svg {...base}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
export const More = () => <svg {...base}><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></svg>
export const Down = () => <svg {...base}><path d="m6 9 6 6 6-6" /></svg>
export const Arrow = () => <svg {...base}><path d="M5 12h14M13 6l6 6-6 6" /></svg>

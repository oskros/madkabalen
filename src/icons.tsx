const BASE = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', 'aria-hidden': true } as const

export const Shuffle = () => (
  <svg {...BASE}><path d="M3 7h3.5c2 0 3.2 1 4.3 2.7l2.4 4.6c1 1.7 2.3 2.7 4.3 2.7H21" /><path d="M3 17h3.5c1.3 0 2.3-.4 3.1-1.2M14.4 8.2c.8-.8 1.8-1.2 3.1-1.2H21" /><path d="m18 4 3 3-3 3M18 14l3 3-3 3" /></svg>
)
export const Left = () => <svg {...BASE}><path d="m15 18-6-6 6-6" /></svg>
export const Right = () => <svg {...BASE}><path d="m9 18 6-6-6-6" /></svg>
export const ChevronsRight = () => <svg {...BASE}><path d="m6 17 5-5-5-5M13 17l5-5-5-5" /></svg>
export const ChefHat = () => (
  <svg {...BASE}>
    <path d="M6.6 14.4V11.8C4.3 11.3 3 9.7 3 7.9A2.9 2.9 0 0 1 8.6 5.6 3.5 3.5 0 0 1 15.4 5.6 2.9 2.9 0 0 1 21 7.9C21 9.7 19.7 11.3 17.4 11.8V14.6L9.7 14.3M9.7 11.9Q13 11.4 15.3 12" />
    <path fill="currentColor" stroke="none" d="M12 18.3C10.8 17.1 8.5 17.2 7.6 18.6 6.9 19.6 5.8 19.9 4.8 19.2 5.4 21.1 7.8 21.9 9.8 21 10.9 20.5 11.6 20 12 19.5 12.4 20 13.1 20.5 14.2 21 16.2 21.9 18.6 21.1 19.2 19.2 18.2 19.9 17.1 19.6 16.4 18.6 15.5 17.2 13.2 17.1 12 18.3Z" />
  </svg>
)
export const Calendar = () => (
  <svg {...BASE}><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
)
export const Checklist = () => (
  <svg {...BASE}><path d="M8 3H17.5A2.5 2.5 0 0 1 20 5.5V18.5A2.5 2.5 0 0 1 17.5 21H6.5A2.5 2.5 0 0 1 4 18.5V7Z" /><path d="M8 3V5.5A1.5 1.5 0 0 1 6.5 7H4" /><path d="M7 10l1 1 2-2.25M12.5 10h4.5M7 13.75l1 1 2-2.25M12.5 13.75h4.5M7 17.5l1 1 2-2.25M12.5 17.5h4.5" /></svg>
)
export const Gear = () => (
  <svg {...BASE}><path d="M10.21 5.34L10.67 3.10L13.33 3.10L13.79 5.34A6.9 6.9 0 0 1 15.45 6.02L17.35 4.77L19.23 6.65L17.98 8.55A6.9 6.9 0 0 1 18.66 10.21L20.90 10.67L20.90 13.33L18.66 13.79A6.9 6.9 0 0 1 17.98 15.45L19.23 17.35L17.35 19.23L15.45 17.98A6.9 6.9 0 0 1 13.79 18.66L13.33 20.90L10.67 20.90L10.21 18.66A6.9 6.9 0 0 1 8.55 17.98L6.65 19.23L4.77 17.35L6.02 15.45A6.9 6.9 0 0 1 5.34 13.79L3.10 13.33L3.10 10.67L5.34 10.21A6.9 6.9 0 0 1 6.02 8.55L4.77 6.65L6.65 4.77L8.55 6.02A6.9 6.9 0 0 1 10.21 5.34Z" /><circle cx="12" cy="12" r="3" /></svg>
)
export const Loader = () => (
  <svg {...BASE} className="spin"><path d="M12 3a9 9 0 1 0 9 9" /></svg>
)
export const Sliders = () => (
  <svg {...BASE}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
)
export const Search = () => (
  <svg {...BASE}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
)
export const Book = () => (
  <svg {...BASE}><path d="M3 5.5h5a4 4 0 0 1 4 4V21a3 3 0 0 0-3-3H3zM21 5.5h-5a4 4 0 0 0-4 4V21a3 3 0 0 1 3-3h6z" /></svg>
)
export const Drumstick = () => (
  <svg {...BASE}><path d="M15.5 13.5c3-1 5-3.6 4.5-6.7A4.9 4.9 0 0 0 15.2 3c-3.1-.5-5.7 1.5-6.7 4.5-.5 1.4-.4 3 .3 4.3L5.6 15a2.2 2.2 0 1 0-1.3 3.2 2.2 2.2 0 1 0 3.2-1.3l3.2-3.2c1.3.7 2.9.8 4.3.3Z" /></svg>
)
export const Pig = () => (
  <svg {...BASE}><path d="M19 9.5c.8-.5 1.5-1.4 1.5-2.5-1.3 0-2.2.4-2.8 1A7.6 7.6 0 0 0 12 6c-4.4 0-8 2.7-8 6.5 0 1.8.8 3.4 2 4.6V20h3v-1.6c.9.3 1.9.4 3 .4s2.1-.1 3-.4V20h3v-2.9c.9-.8 1.6-1.8 1.9-2.9H21v-3.5h-1.2c-.2-.4-.5-.8-.8-1.2Z" /><circle cx="15.5" cy="11" r=".6" fill="currentColor" /></svg>
)
export const Steak = () => (
  <svg {...BASE}><path d="M16.5 4C12 4 10.5 6.5 7.5 8 4.7 9.4 3 11.4 3 14c0 3.6 3.4 6 8 6 6 0 10-4.2 10-10 0-3.5-1.8-6-4.5-6Z" /><circle cx="15" cy="9.5" r="2" /></svg>
)
export const Fish = () => (
  <svg {...BASE}><path d="M6.5 12c2-3.5 5.2-5.5 8.5-5.5 3.5 0 6 2.8 6.5 5.5-.5 2.7-3 5.5-6.5 5.5-3.3 0-6.5-2-8.5-5.5Z" /><path d="M6.5 12 2.5 8.5v7Z" /><circle cx="17" cy="11" r=".6" fill="currentColor" /></svg>
)
export const Leaf = () => (
  <svg {...BASE}><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z" /><path d="M2 21c0-3 1.9-5.4 5.1-6 2.4-.5 4.9-2 5.9-4" /></svg>
)
export const Sprout = () => (
  <svg {...BASE}><path d="M12 21v-9" /><path d="M12 12c0-3.9-3.1-7-7-7 0 3.9 3.1 7 7 7Z" /><path d="M12 14c0-3.3 2.7-6 6-6 0 3.3-2.7 6-6 6Z" /></svg>
)
export const Apple = () => (
  <svg {...BASE}><path d="M12 7.5c-1.6-1.2-4.6-1.5-6.3.6C3.4 11 5 16.6 7.6 19.2c1.3 1.3 2.7 1.3 4.4.6 1.7.7 3.1.7 4.4-.6 2.6-2.6 4.2-8.2 1.9-11.1-1.7-2.1-4.7-1.8-6.3-.6Z" /><path d="M12 7.5c0-2 .8-3.5 2.5-4.5" /></svg>
)
export const Cheese = () => (
  <svg {...BASE}><path d="M3 19h18V5.5Z" fill="currentColor" fillOpacity=".22" /><circle cx="16" cy="15" r="2" /><circle cx="18.6" cy="10.4" r="1" /><circle cx="10.5" cy="16.8" r="1" /></svg>
)
export const Cupcake = () => (
  <svg {...BASE}><path d="M6 13.5h12l-1.5 7h-9Z" /><path d="M5.2 13.5C4 11 5.8 8.5 8.3 8.7 9 6.8 10.4 6 12 6s3 .8 3.7 2.7c2.5-.2 4.3 2.3 3.1 4.8Z" /><circle cx="12" cy="3.5" r="1.2" /></svg>
)
export const Plate = () => (
  <svg {...BASE}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /></svg>
)
export const Pin = () => (
  <svg {...BASE}><path d="M12 17v5" /><path d="M9 10.8V4h6v6.8l2.5 3.2V17h-11v-3Z" /></svg>
)
export const Hourglass = () => <svg {...BASE}><path d="M6 3h12M6 21h12M8 3v3c0 2.5 4 4 4 6s-4 3.5-4 6v3M16 3v3c0 2.5-4 4-4 6s4 3.5 4 6v3" /><path d="M9.5 20.5h5c0-1.6-1.6-2.8-2.5-3.3-.9.5-2.5 1.7-2.5 3.3zM10 7h4c-.6 1-1.4 1.6-2 2-.6-.4-1.4-1-2-2z" fill="currentColor" stroke="none" /></svg>
export const Flame = () => (
  <svg {...BASE}><path d="M12 3c.8 3.4 5 5.6 5 10.2a5 5 0 0 1-10 0c0-2.3 1.1-3.9 2.4-5 .2 1.6.9 2.7 1.9 3.2C11.5 8.8 11.2 6 12 3Z" /></svg>
)
export const Clock = () => (
  <svg {...BASE}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
)
export const Phone = () => <svg {...BASE}><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M11 18h2" /></svg>
export const Warning = () => <svg {...BASE}><path d="M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z" /><path d="M12 10v4M12 17.5v.5" /></svg>
export const Info = () => <svg {...BASE}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.5" /></svg>
export const Bulb = () => <svg {...BASE}><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" /><path d="M9 18h6M10 22h4" /></svg>
export const Heart = ({ on = false }: { on?: boolean }) => (
  <svg {...BASE} fill={on ? 'currentColor' : 'none'}><path d="M12 20s-7.5-4.6-9.1-9.3C1.8 7.4 4 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.7 1.1-1.6 2.7-2.7 4.7-2.7 3.3 0 5.5 2.9 4.4 6.2C19.5 15.4 12 20 12 20Z" /></svg>
)
export const Check = () => <svg {...BASE}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
export const Close = () => <svg {...BASE}><path d="M18 6 6 18M6 6l12 12" /></svg>
export const Plus = () => <svg {...BASE}><path d="M12 5v14M5 12h14" /></svg>
export const Minus = () => <svg {...BASE}><path d="M5 12h14" /></svg>
export const Bell = () => (
  <svg {...BASE}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>
)
export const External = () => (
  <svg {...BASE}><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
)
export const LogOut = () => (
  <svg {...BASE}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></svg>
)
export const Trash = () => (
  <svg {...BASE}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>
)
export const Pencil = () => <svg {...BASE}><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></svg>
export const Camera = () => (
  <svg {...BASE}><path d="M4.5 7.5h2.8l1.8-2.5h5.8l1.8 2.5h2.8a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V9a1.5 1.5 0 0 1 1.5-1.5Z" /><circle cx="12" cy="13.5" r="3.5" /></svg>
)
export const Picture = () => (
  <svg {...BASE}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="9.5" r="1.5" /><path d="m21 15.5-4.5-4.5L6 20" /></svg>
)
export const Send = () => (
  <svg {...BASE}><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
)
export const NewChat = () => (
  <svg {...BASE}><path d="M20 12.5a7.5 7.5 0 0 1-11 6.6L4 20l1-4.4A7.5 7.5 0 1 1 20 12.5z" /><path d="M12.5 9.5v6M9.5 12.5h6" /></svg>
)
export const Mic = () => (
  <svg {...BASE}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>
)
export const Stop = () => <svg {...BASE}><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg>
export const Dots = () => <svg {...BASE}><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg>
export const Grip = () => (
  <svg {...BASE}><circle cx="9" cy="6" r="1" /><circle cx="15" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="9" cy="18" r="1" /><circle cx="15" cy="18" r="1" /></svg>
)
export const More = () => <svg {...BASE}><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></svg>
export const Shield = () => <svg {...BASE}><path d="M12 3 5 6v5c0 4.4 3 8.4 7 10 4-1.6 7-5.6 7-10V6Z" /></svg>
export const Lock = () => <svg {...BASE}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
export const Down = () => <svg {...BASE}><path d="m6 9 6 6 6-6" /></svg>
export const Up = () => <svg {...BASE}><path d="m6 15 6-6 6 6" /></svg>
export const Arrow = () => <svg {...BASE}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
export const Cart = () => (
  <svg {...BASE}><path d="M3 4h2.2l2.3 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.1" /><circle cx="9.5" cy="20" r="1" /><circle cx="17.5" cy="20" r="1" /></svg>
)
export const Bag = () => (
  <svg {...BASE}><path d="M5 8h14l-1 11.2a2 2 0 0 1-2 1.8H8a2 2 0 0 1-2-1.8Z" /><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" /></svg>
)
export const Gift = () => (
  <svg {...BASE}><rect x="3.5" y="8" width="17" height="4" rx="1" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M12 8v13" /><path d="M12 8c-1-3.5-6-4-6-1.5C6 8 9 8 12 8Zm0 0c1-3.5 6-4 6-1.5C18 8 15 8 12 8Z" /></svg>
)
export const Pill = () => (
  <svg {...BASE}><rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-45 12 12)" /><path d="m9.2 9.2 5.6 5.6" /></svg>
)
export const Wrench = () => (
  <svg {...BASE}><path d="M12.2 14.2 6.4 20A1.7 1.7 0 0 1 4 17.6l5.8-5.8a5.6 5.6 0 0 1 7.4-7.7l-3.3 3.3 2.7 2.7 3.3-3.3a5.6 5.6 0 0 1-7.7 7.4Z" /></svg>
)
export const Shirt = () => (
  <svg {...BASE}><path d="M9 3.5 3.5 6l1.8 4.2L7.5 9.5V20.5h9V9.5l2.2.7L20.5 6 15 3.5c-.4 1.5-1.6 2.5-3 2.5S9.4 5 9 3.5Z" /></svg>
)
export const Party = () => (
  <svg {...BASE}><path d="M3.5 20.5 8 8.5l7.5 7.5Z" /><path d="M14 10c1.5-1.5 3.3-1.8 5-1M14 10c1-2.2.8-4.2-.2-6" /><path d="M17 4h.01M20.5 12.5h.01M10.5 3.5h.01M20 4.5h.01" /></svg>
)
export const Suitcase = () => (
  <svg {...BASE}><rect x="3.5" y="7" width="17" height="13" rx="2.5" /><path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M8 7v13M16 7v13" /></svg>
)
export const House = () => (
  <svg {...BASE}><path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19Z" /><path d="M10 20.5V15h4v5.5" /></svg>
)
export const Garden = () => (
  <svg {...BASE}><path d="M4 20.5h16M12 20.5V11" /><path d="M12 11C12 7.7 9.3 5 6 5c0 3.3 2.7 6 6 6Z" /><path d="M12 13.5c0-2.8 2.2-5 5-5 0 2.8-2.2 5-5 5Z" /></svg>
)
export const Burger = () => <svg {...BASE}><path d="M4 6h16M4 12h16M4 18h16" /></svg>
export const ListLines = () => (
  <svg {...BASE}><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></svg>
)
export const Snowflake = () => (
  <svg {...BASE}><path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10" /><path d="m9.5 3.5 2.5 2 2.5-2M9.5 20.5l2.5-2 2.5 2M3.4 10.3l3.1-.6-1-3M20.6 13.7l-3.1.6 1 3M3.4 13.7l3.1.6-1 3M20.6 10.3l-3.1-.6 1-3" /></svg>
)
export const Jar = () => (
  <svg {...BASE}><path d="M8 3h8v3H8z" /><path d="M7.5 6h9c1.4 1.2 2.5 2.6 2.5 4.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-8.5C5 8.6 6.1 7.2 7.5 6Z" /><path d="M5 12.5h14" /></svg>
)

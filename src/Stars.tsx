import './stars.css'

const effect: Record<number, string> = {
  1: 'Planlægges ikke igen',
  2: 'Planlægges 0,5× så ofte',
  3: 'Planlægges 1× så ofte',
  4: 'Planlægges 1,3× så ofte',
  5: 'Planlægges 1,6× så ofte',
}

export const ratingEffect = (n: number | null | undefined) => (n ? effect[n] ?? '' : '')

const Star = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
  </svg>
)

export function StarRating({ value, onChange, label }: { value: number | null | undefined; onChange: (n: number | null) => void; label: string }) {
  return (
    <div className="star-rating">
      <div className="stars" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} ${n === 1 ? 'stjerne' : 'stjerner'}: ${effect[n]}`}
            className={`star${value != null && n <= value ? ' on' : ''}`}
            onClick={() => onChange(value === n ? null : n)}
          >
            <Star on={value != null && n <= value} />
          </button>
        ))}
      </div>
      <span className="star-effect">{value ? `${effect[value]}. Tryk igen for at fjerne.` : 'Tryk på en stjerne'}</span>
    </div>
  )
}

export function StarsShown({ value }: { value: number }) {
  return (
    <span className="stars-shown" role="img" aria-label={`${value} af 5 stjerner`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} on={n <= value} />)}
    </span>
  )
}

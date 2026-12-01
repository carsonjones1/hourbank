type YearPickerProps = {
  year: number
  years: number[]
  onChange: (year: number) => void
}

export function YearPicker({ year, years, onChange }: YearPickerProps) {
  const min = Math.min(...years, year)
  const max = Math.max(...years, year)
  return (
    <div className="year-picker" aria-label="Year">
      <button
        type="button"
        className="btn btn-ghost year-step"
        aria-label="Previous year"
        disabled={year <= min}
        onClick={() => onChange(year - 1)}
      >
        ‹
      </button>
      <span className="year-label">{year}</span>
      <button
        type="button"
        className="btn btn-ghost year-step"
        aria-label="Next year"
        disabled={year >= max}
        onClick={() => onChange(year + 1)}
      >
        ›
      </button>
    </div>
  )
}

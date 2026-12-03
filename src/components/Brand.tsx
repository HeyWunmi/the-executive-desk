import { Link } from 'react-router-dom'
export function Brand() {
  return (
    <Link
      className="brand"
      to="/"
      aria-label="The Executive Desk home — a NovaSync Solutions product"
    >
      <img
        className="brand-logo"
        src="/novasync-official-logo-cropped.png"
        alt="NovaSync Solutions"
        width="705"
        height="520"
      />
      <span className="brand-copy">
        <span className="brand-name">The Executive Desk</span>
        <span className="brand-parent">A NovaSync Solutions product</span>
      </span>
    </Link>
  )
}

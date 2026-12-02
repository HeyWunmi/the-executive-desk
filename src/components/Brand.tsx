import { Link } from 'react-router-dom'
import { PanelsTopLeft } from 'lucide-react'
export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="The Executive Desk home">
      <span className="brand-icon">
        <PanelsTopLeft size={22} />
      </span>
      <span>
        THE EXECUTIVE
        <span className="brand-bottom">
          DESK<span className="brand-dot">.</span>
        </span>
      </span>
    </Link>
  )
}

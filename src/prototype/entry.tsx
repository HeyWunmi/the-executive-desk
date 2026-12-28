import { createRoot } from 'react-dom/client'
import { Desk } from './Desk'
import './desk.css'
document.title = 'The Executive Desk · Workplace prototype'
createRoot(document.getElementById('root')!).render(<Desk />)

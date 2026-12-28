import { createRoot } from 'react-dom/client'
import { Desk } from './Desk'
import './desk.css'
document.title = 'The Busy Inbox · The Executive Desk prototype'
createRoot(document.getElementById('root')!).render(<Desk />)

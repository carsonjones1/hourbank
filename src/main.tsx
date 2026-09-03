import { StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from './App'
import './styles.css'

const el = document.getElementById('root')!

const root: Root = import.meta.hot?.data.root ?? createRoot(el)
if (import.meta.hot) {
  import.meta.hot.data.root = root
}

root.render(
  <StrictMode>
    <App />
  </StrictMode>,
)

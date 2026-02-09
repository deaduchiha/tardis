import { createHashRouter } from 'react-router'
import Home from './routes/route'

export const router = createHashRouter([
  {
    path: '/',
    Component: Home,
    // loader: LoginPage.loader,
  },
])

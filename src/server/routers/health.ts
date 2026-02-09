import { os } from '@orpc/server'
import { z } from 'zod'

export const ping = os.input(z.void()).handler(async () => ({
  message: 'pong',
  timestamp: Date.now(),
}))

export const healthRouter = {
  ping,
}

import { os } from '@orpc/server'
import { z } from 'zod'

export const ping = os.input(z.void()).handler(async () => ({
  message: 'pong',
  timestamp: Date.now(),
}))

export const greet = os
  .input(
    z.object({
      name: z.string().min(1).max(100),
    }),
  )
  .output(
    z.object({
      message: z.string(),
    }),
  )
  .handler(async ({ input }) => ({
    message: `Hello, ${input.name}!`,
  }))

export const appRouter = {
  ping,
  greet,
}

export type AppRouter = typeof appRouter

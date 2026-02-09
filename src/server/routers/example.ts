import { os } from '@orpc/server'
import { z } from 'zod'
import { authedProcedure } from '../middleware'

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

export const me = authedProcedure
  .input(z.void())
  .handler(async ({ context }) => ({
    user: context.user,
    session: context.session,
  }))

export const exampleRouter = {
  greet,
  me,
}

import type { InferRouterInputs, InferRouterOutputs } from '@orpc/server'
import { authRouter } from './auth'
import { exampleRouter } from './example'
import { healthRouter } from './health'

export const appRouter = {
  ...healthRouter,
  ...exampleRouter,
  auth: authRouter,
}

export type AppRouter = typeof appRouter
export type RouterInputs = InferRouterInputs<AppRouter>
export type RouterOutputs = InferRouterOutputs<AppRouter>

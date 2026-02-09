import type { InferRouterInputs, InferRouterOutputs } from '@orpc/server'
import type { auth } from './auth'
import type { AppRouter } from './routers'

/**
 * Auth session type (user + session from better-auth)
 */
export type Session = typeof auth.$Infer.Session

/**
 * User type from better-auth
 */
export type User = Session['user']

/**
 * oRPC procedure input types
 */
export type RouterInputs = InferRouterInputs<AppRouter>

/**
 * oRPC procedure output types
 */
export type RouterOutputs = InferRouterOutputs<AppRouter>

import type { InferRouterInputs, InferRouterOutputs } from '@orpc/server'
import type { AuthSession, SessionUser } from './auth'
import type { AppRouter } from './routers'

/**
 * Auth session type (user + session)
 */
export type Session = AuthSession

/**
 * User type from auth session
 */
export type User = SessionUser

/**
 * oRPC procedure input types
 */
export type RouterInputs = InferRouterInputs<AppRouter>

/**
 * oRPC procedure output types
 */
export type RouterOutputs = InferRouterOutputs<AppRouter>

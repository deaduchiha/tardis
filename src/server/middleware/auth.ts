import { ORPCError, os } from '@orpc/server'
import { auth } from '../auth'

const base = os.$context<{ headers: Headers }>()

export const authMiddleware = base
  .middleware(async ({ context, next }) => {
    const session = await auth.api.getSession({
      headers: context.headers,
    })

    if (!session) {
      throw new ORPCError('UNAUTHORIZED')
    }

    return next({
      context: {
        session: session.session,
        user: session.user,
      },
    })
  })

export const authedProcedure = base.use(authMiddleware)

import { ORPCError, os } from '@orpc/server'
import { getSession } from '../auth'

const base = os.$context<{ headers: Headers }>()

export const authMiddleware = base
  .middleware(async ({ context, next }) => {
    const session = await getSession(context.headers)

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

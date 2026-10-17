import type { RequestHeadersPluginContext } from '@orpc/server/plugins';
import { os } from '@orpc/server';
import z from 'zod';

z.config({
  customError: (issue) => {
    if (
      issue.code === 'too_small' ||
      issue.code === 'invalid_type' ||
      issue.code === 'invalid_value'
    ) {
      return {
        message: 'این فیلد اجباری است',
      };
    }
    return undefined;
  },
});

export interface ORPCContext extends RequestHeadersPluginContext {}

const base = os.$context<ORPCContext>();

export const server = base.errors({
  INPUT_VALIDATION_FAILED: {
    status: 422,
    data: z.object({
      formErrors: z.array(z.string()).optional(),
      fieldErrors: z.record(z.string(), z.array(z.string()).optional()).optional(),
      message: z.string().optional(),
    }),
  },
});

import { z } from 'zod';

export const TagsResponseSchema = z.object({
  models: z.array(
    z.object({
      name: z.string(),
      capabilities: z.array(z.string()).optional(),
      details: z.object({ context_length: z.number().optional() }).optional(),
    }),
  ),
});

export const ShowResponseSchema = z.object({
  capabilities: z.array(z.string()).optional(),
  model_info: z.record(z.string(), z.unknown()).optional(),
});

export const PsResponseSchema = z.object({
  models: z.array(z.object({ name: z.string(), context_length: z.number().optional() })),
});

export type TagsResponse = z.infer<typeof TagsResponseSchema>;
export type ShowResponse = z.infer<typeof ShowResponseSchema>;

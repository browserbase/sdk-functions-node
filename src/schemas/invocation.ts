import z from "zod";

// Allow in additional fields without needing to update the SDK version
export const FunctionInvocationContextSessionDetails = z.looseObject({
  id: z.string(),
  connectUrl: z.string(),
});

export type FunctionInvocationContextSessionDetails = z.infer<
  typeof FunctionInvocationContextSessionDetails
>;

// Allow in additional fields without needing to update the SDK version
export const FunctionInvocationContext = z.looseObject({
  session: FunctionInvocationContextSessionDetails,
  secrets: z.record(z.string().min(1), z.string()).default({}),
});

export type FunctionInvocationContext = z.infer<
  typeof FunctionInvocationContext
>;

export const FunctionInvocationLogs = z.object({
  region: z.string().min(1),
  group: z.string().min(1),
  stream: z.string().min(1),
  credentials: z.object({
    accessKeyId: z.string().min(1),
    secretAccessKey: z.string().min(1),
    sessionToken: z.string().min(1),
    expiration: z.string().min(1),
  }),
});

export type FunctionInvocationLogs = z.infer<typeof FunctionInvocationLogs>;

export const RuntimeInvocationContext = FunctionInvocationContext.extend({
  logs: FunctionInvocationLogs.optional().catch(undefined),
});

export type RuntimeInvocationContext = z.infer<typeof RuntimeInvocationContext>;

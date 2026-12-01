import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().min(1),
  MONGODB_DNS_SERVERS: z.string().optional().transform((value) =>
    value?.split(",").map((server) => server.trim()).filter(Boolean)),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().regex(/^[1-9]\d{0,4}[smhd]$/).default("7d"),
  CLOUDINARY_CLOUD_NAME: z.string().min(1),
  CLOUDINARY_API_KEY: z.string().min(1),
  CLOUDINARY_API_SECRET: z.string().min(1),
  CLIENT_URL: z.url().transform((value) => new URL(value).origin),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  STORAGE_LIMIT_MB: z.coerce.number().int().positive().max(1_000_000).default(1024),
  MAX_FILE_MB: z.coerce.number().int().positive().max(100).default(10),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

export type Config = z.output<typeof schema>;

export function loadConfig(): Config {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    throw new Error("Check backend environment variables: " + result.error.issues.map((issue) => issue.path.join(".")).join(", "));
  }
  return result.data;
}

import { setServers } from "node:dns";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { models } from "./models/index.js";
import { cloudAssets } from "./services/assets.js";

async function main() {
  const config = loadConfig();
  if (config.MONGODB_DNS_SERVERS?.length) {
    setServers(config.MONGODB_DNS_SERVERS);
  }
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  await Promise.all(models.map((model) => model.init()));
  const server = createApp(config, cloudAssets(config)).listen(config.PORT, () => {
    console.log(`Smart File API listening on port ${config.PORT}`);
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => server.close(() => { void mongoose.disconnect(); }));
  }
}

main().catch(async (error: unknown) => {
  const configurationError = error instanceof Error && error.message.startsWith("Check backend environment variables:")
    ? error.message : undefined;
  const message = configurationError ?? "Could not initialize the Smart File API. Check MongoDB connectivity and server configuration.";
  console.error(message);
  if (configurationError === undefined && process.env.NODE_ENV !== "production" && error instanceof Error) {
    const details = error.message.replace(/mongodb(?:\+srv)?:\/\/[^@\s]+@/gi, "mongodb://[redacted]@");
    console.error(`Startup details (${error.name}): ${details}`);
  }
  await mongoose.disconnect();
  process.exitCode = 1;
});

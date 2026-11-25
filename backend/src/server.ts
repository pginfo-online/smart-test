import mongoose from "mongoose";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { models } from "./models/index.js";
import { cloudAssets } from "./services/assets.js";

async function main() {
  const config = loadConfig();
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
  const message = error instanceof Error && error.message.startsWith("Check backend environment variables:")
    ? error.message : "Could not initialize the Smart File API. Check MongoDB connectivity and server configuration.";
  console.error(message);
  await mongoose.disconnect();
  process.exitCode = 1;
});

#!/usr/bin/env node
import { runCli } from "../dist/src/cli.js";

runCli(process.argv.slice(2)).catch((err) => {
  console.error("[paperpress] Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});

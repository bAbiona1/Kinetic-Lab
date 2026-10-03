const { spawn } = require("node:child_process");
const fs = require("node:fs");
const dotenv = require("dotenv");

const mobileDirectory = __dirname;
const mobileEnvPath = `${mobileDirectory}/.env`;
let parsed;

try {
  parsed = dotenv.parse(fs.readFileSync(mobileEnvPath));
} catch {
  console.error("Could not load mobile/.env.");
  process.exit(1);
}

const supabaseUrl = parsed.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = parsed.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    "mobile/.env must define EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.",
  );
  process.exit(1);
}

const expoCli = require.resolve("expo/bin/cli", { paths: [mobileDirectory] });
const expoProcess = spawn(
  process.execPath,
  [expoCli, "start", ...process.argv.slice(2)],
  {
    cwd: mobileDirectory,
    env: {
      ...process.env,
      EXPO_PUBLIC_SUPABASE_URL: supabaseUrl,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: supabaseAnonKey,
    },
    stdio: "inherit",
  },
);

expoProcess.on("error", (spawnError) => {
  console.error("Could not start Expo:", spawnError.message);
  process.exitCode = 1;
});

expoProcess.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exitCode = code ?? 1;
  }
});

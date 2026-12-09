const Module = require("module");
const path = require("path");
const { execSync, spawn } = require("child_process");
const fs = require("fs");

const rootDir = process.cwd();
const outDir = path.join(rootDir, ".tmp-test");

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

async function run() {
  // Clean previous build output
  fs.rmSync(outDir, { recursive: true, force: true });

  console.log("[1/3] Compiling Paystack test modules...");
  execSync("node --stack-size=8192 ./node_modules/typescript/bin/tsc -p tsconfig.test.json", {
    stdio: "inherit",
    cwd: rootDir,
  });

  // Patch Node module resolution so "@/..." resolves into ".tmp-test/src/..."
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, isMain, options) {
    if (request.startsWith("@/")) {
      const mapped = path.join(outDir, "src", request.slice(2));
      return origResolve.call(this, mapped, parent, isMain, options);
    }
    return origResolve.call(this, request, parent, isMain, options);
  };

  console.log("[2/3] Launching Next.js production server on port 3199 for HTTP & DB integration probes...");
  const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", "3199"], {
    cwd: rootDir,
    env: { ...process.env, PORT: "3199" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  server.stdout.on("data", (d) => process.stdout.write(`[next] ${d}`));
  server.stderr.on("data", (d) => process.stderr.write(`[next-err] ${d}`));

  try {
    await waitForServer("http://127.0.0.1:3199/api/payments/config");
    console.log("[3/3] Executing Unit + DB + Live HTTP security & Paystack state tests...\n");
    const { runAllTests } = require(path.join(outDir, "scripts", "test-paystack.js"));
    await runAllTests("all");
  } finally {
    if (!server.killed) {
      server.kill("SIGTERM");
    }
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  fs.rmSync(outDir, { recursive: true, force: true });
  process.exit(1);
});

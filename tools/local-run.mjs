/**
 * `pnpm demo` / `run.bat`: portable one-command local launcher for any PC.
 *
 * Ensures `.env` exists (using local guest mode and local disk object storage when no cloud keys
 * are configured), ensures PostgreSQL is running (reusing an existing server, starting Docker
 * `voluma-pg`, using an installed/portable PostgreSQL, or downloading Windows portable PostgreSQL
 * into `.dev/pgsql`), runs migrations, seeds the 3-sample Mouse OA demo study if missing, starts
 * the API + Vite web app, and opens the browser.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { basename, isAbsolute, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv } from "node:util";
import postgres from "postgres";

const PORTABLE_PG_URL =
  "https://get.enterprisedb.com/postgresql/postgresql-16.16-1-windows-x64-binaries.zip";
const DEMO_STUDY_ID = "study-demo-mouse-oa";
const DEMO_RUN_DIR = "runs/demo-run-oa6-1rk";
const DEFAULT_PORT = 54432;
const DEFAULT_API_PORT = 3000;
const DEFAULT_WEB_PORT = 5173;

const root = resolve(import.meta.dirname, "..");
const args = new Set(process.argv.slice(2));
const noOpen = args.has("--no-open");
const forceReseed = args.has("--reseed") || args.has("--reset");
const smokeMode = args.has("--smoke-test");

const win32 = process.platform === "win32";
const exe = (name) => (win32 ? `${name}.exe` : name);
const fwd = (p) => p.replaceAll("\\", "/");
const log = (msg) => console.log(`[voluma] ${msg}`);

function ensureEnvFile() {
  const envPath = resolve(root, ".env");
  if (existsSync(envPath)) {
    return parseEnv(readFileSync(envPath, "utf8"));
  }
  const objectDir = resolve(root, ".dev/objects");
  mkdirSync(objectDir, { recursive: true });
  const contents = [
    "# Auto-generated for local standalone demo mode (no cloud keys required).",
    `DATABASE_SERVER_URL=postgres://voluma:voluma@localhost:${DEFAULT_PORT}/postgres`,
    `DATABASE_URL=postgres://voluma:voluma@localhost:${DEFAULT_PORT}/voluma_hack`,
    `OBJECT_STORE_DIRECTORY=${fwd(objectDir)}`,
    "WORKOS_CLIENT_ID=client_local_dev_placeholder",
    "WORKOS_API_KEY=sk_test_local_dev_placeholder",
    `WORKOS_COOKIE_PASSWORD=${randomBytes(32).toString("base64")}`,
    "WORKOS_LAB_ORGANIZATION_ID=org_local_lab",
    "GUEST_ORGANIZATION_ID=org_local_demo",
    `RUN_KEY_SECRET=${randomBytes(32).toString("base64")}`,
    `VOLUMA_API_TOKEN=${randomBytes(24).toString("hex")}`,
    `APP_URL=http://localhost:${DEFAULT_WEB_PORT}`,
    `PORT=${DEFAULT_API_PORT}`,
    "HOST=127.0.0.1",
    "",
  ].join("\n");
  writeFileSync(envPath, contents, "utf8");
  log(`created ${envPath} for local guest/demo mode`);
  return parseEnv(contents);
}

function resolveObjectStoreDir(rawDir) {
  if (!rawDir) return null;
  const dir = isAbsolute(rawDir) ? resolve(rawDir) : resolve(root, "apps/api", rawDir);
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function canConnect(urlString) {
  const sql = postgres(urlString, { max: 1, connect_timeout: 2, onnotice: () => {} });
  try {
    await sql`SELECT 1`;
    return true;
  } catch {
    return false;
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}

function hasCommand(cmd) {
  const probe = win32 ? "where" : "which";
  return spawnSync(probe, [cmd], { stdio: "ignore" }).status === 0;
}

function findLocalPgBin() {
  const candidates = [resolve(root, ".dev/pgsql/bin"), resolve(root, "../pgsql/bin")];
  if (win32) {
    for (const base of ["C:\\Program Files\\PostgreSQL", "C:\\Program Files (x86)\\PostgreSQL"]) {
      if (!existsSync(base)) continue;
      const versions = readdirSync(base).sort((a, b) =>
        b.localeCompare(a, undefined, { numeric: true }),
      );
      for (const v of versions) candidates.push(resolve(base, v, "bin"));
    }
  } else if (process.platform === "darwin") {
    candidates.push(
      "/opt/homebrew/opt/postgresql@16/bin",
      "/opt/homebrew/opt/postgresql@17/bin",
      "/usr/local/opt/postgresql@16/bin",
      "/Applications/Postgres.app/Contents/Versions/latest/bin",
    );
  } else {
    const pgBase = "/usr/lib/postgresql";
    if (existsSync(pgBase)) {
      const versions = readdirSync(pgBase).sort((a, b) =>
        b.localeCompare(a, undefined, { numeric: true }),
      );
      for (const v of versions) candidates.push(resolve(pgBase, v, "bin"));
    }
  }
  for (const dir of candidates) {
    if (existsSync(resolve(dir, exe("pg_ctl"))) && existsSync(resolve(dir, exe("initdb")))) {
      return dir;
    }
  }
  if (hasCommand("pg_ctl") && hasCommand("initdb")) {
    return "";
  }
  return null;
}

function pgBin(binDir, tool) {
  return binDir ? resolve(binDir, exe(tool)) : exe(tool);
}

function findPgsqlRoot(dir) {
  if (existsSync(resolve(dir, "bin", exe("pg_ctl")))) return dir;
  if (!existsSync(dir)) return null;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const found = findPgsqlRoot(resolve(dir, entry.name));
    if (found) return found;
  }
  return null;
}

async function downloadWindowsPortablePg() {
  const devDir = resolve(root, ".dev");
  const targetDir = resolve(devDir, "pgsql");
  const zipPath = resolve(devDir, "pgsql-download.zip");
  const extractDir = resolve(devDir, "pgsql-extract");
  mkdirSync(devDir, { recursive: true });
  rmSync(zipPath, { force: true });
  rmSync(extractDir, { recursive: true, force: true });

  log("PostgreSQL not found locally; downloading portable PostgreSQL 16 (first-time setup)...");
  const res = await fetch(PORTABLE_PG_URL);
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download portable PostgreSQL: HTTP ${res.status}`);
  }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(zipPath));

  log("extracting portable PostgreSQL...");
  mkdirSync(extractDir, { recursive: true });
  const sysTar = "C:\\Windows\\System32\\tar.exe";
  if (existsSync(sysTar)) {
    const resTar = spawnSync(sysTar, ["-xf", zipPath, "-C", extractDir], { stdio: "inherit" });
    if (resTar.status !== 0) {
      throw new Error(`Failed to extract ${zipPath} with tar.exe`);
    }
  } else {
    const resPs = spawnSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `Expand-Archive -LiteralPath '${zipPath.replaceAll("'", "''")}' -DestinationPath '${extractDir.replaceAll("'", "''")}' -Force`,
      ],
      { stdio: "inherit" },
    );
    if (resPs.status !== 0) {
      throw new Error(`Failed to extract ${zipPath} with Expand-Archive`);
    }
  }

  const found = findPgsqlRoot(extractDir);
  if (!found) {
    throw new Error("Downloaded PostgreSQL archive did not contain bin/pg_ctl.exe");
  }
  rmSync(targetDir, { recursive: true, force: true });
  renameSync(found, targetDir);
  rmSync(extractDir, { recursive: true, force: true });
  rmSync(zipPath, { force: true });
  return resolve(targetDir, "bin");
}

function dockerRunning() {
  if (!hasCommand("docker")) return false;
  return spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
}

async function waitForPostgres(urlString, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await canConnect(urlString)) return true;
    await delay(400);
  }
  return false;
}

async function ensurePostgresRunning(serverUrl) {
  if (await canConnect(serverUrl.href)) {
    return null;
  }

  const port = Number(serverUrl.port || DEFAULT_PORT);
  if (!(await isPortFree(port))) {
    throw new Error(
      `Port ${port} is already in use, but PostgreSQL rejected connection to ${serverUrl.href}. Stop the process on port ${port} or update DATABASE_SERVER_URL in .env.`,
    );
  }
  const pgUser = decodeURIComponent(serverUrl.username || "voluma");
  const pgPass = decodeURIComponent(serverUrl.password || "voluma");
  let binDir = findLocalPgBin();

  if (binDir === null && dockerRunning() && port === DEFAULT_PORT) {
    log("starting Docker Postgres container (voluma-pg)...");
    const startExisting = spawnSync("docker", ["start", "voluma-pg"], { stdio: "ignore" });
    if (startExisting.status !== 0) {
      const createRes = spawnSync(
        "docker",
        [
          "run",
          "-d",
          "--name",
          "voluma-pg",
          "-p",
          `127.0.0.1:${DEFAULT_PORT}:5432`,
          "-e",
          `POSTGRES_USER=${pgUser}`,
          "-e",
          `POSTGRES_PASSWORD=${pgPass}`,
          "-v",
          "voluma-pg-data:/var/lib/postgresql/data",
          "postgres:16-alpine",
        ],
        { stdio: "inherit" },
      );
      if (createRes.status !== 0) {
        throw new Error("Failed to start Docker Postgres container voluma-pg");
      }
    }
    if (await waitForPostgres(serverUrl.href)) return null;
    throw new Error(`Docker Postgres started, but ${serverUrl.host} is still unreachable`);
  }

  if (binDir === null) {
    if (win32 && process.arch === "x64") {
      binDir = await downloadWindowsPortablePg();
    } else {
      throw new Error(
        `Cannot reach Postgres at ${serverUrl.host}. Install PostgreSQL or Docker and try again.`,
      );
    }
  }

  const siblingPgsql = resolve(root, "../pgsql/bin");
  const siblingData = resolve(root, "../pgdata");
  const dataDir =
    binDir === siblingPgsql && existsSync(resolve(siblingData, "PG_VERSION"))
      ? siblingData
      : resolve(root, ".dev/pgdata");

  if (!existsSync(resolve(dataDir, "PG_VERSION"))) {
    mkdirSync(dataDir, { recursive: true });
    log(`initializing local PostgreSQL cluster in ${dataDir}...`);
    const init = spawnSync(
      pgBin(binDir, "initdb"),
      ["-D", dataDir, "-U", pgUser, "--auth=trust", "-E", "UTF8"],
      { stdio: "inherit" },
    );
    if (init.status !== 0) {
      throw new Error(
        `initdb failed in ${dataDir}. If running as Administrator on Windows, use a normal user terminal.`,
      );
    }
  }

  const pgLog = resolve(root, ".dev/pg.log");
  mkdirSync(resolve(root, ".dev"), { recursive: true });
  log(`starting local PostgreSQL on port ${port}...`);
  // Use stdio: "ignore" because pg_ctl on Windows can leave pipe handles open with background postgres.exe.
  const startRes = spawnSync(
    pgBin(binDir, "pg_ctl"),
    ["-D", dataDir, "-l", pgLog, "-o", `-p ${port}`, "-w", "start"],
    { stdio: "ignore" },
  );
  if (startRes.status !== 0 && !(await waitForPostgres(serverUrl.href, 10_000))) {
    throw new Error(`pg_ctl failed to start PostgreSQL; check ${pgLog}`);
  }
  if (!(await waitForPostgres(serverUrl.href, 20_000))) {
    throw new Error(`PostgreSQL did not become ready at ${serverUrl.host}; check ${pgLog}`);
  }
  return { binDir, dataDir };
}

async function ensureDatabaseExists(serverUrl, dbName) {
  const admin = postgres(serverUrl.href, { max: 1, onnotice: () => {} });
  try {
    const found = await admin`SELECT 1 FROM pg_database WHERE datname = ${dbName}`;
    if (found.length === 0) {
      await admin.unsafe(`CREATE DATABASE "${dbName}"`);
      log(`created database ${dbName}`);
    }
  } finally {
    await admin.end();
  }
}

async function isDemoSeeded(dbUrl, objectDir) {
  if (objectDir && !existsSync(resolve(objectDir, DEMO_RUN_DIR))) {
    return false;
  }
  const sql = postgres(dbUrl, { max: 1, onnotice: () => {} });
  try {
    const [study] = await sql`SELECT 1 FROM studies WHERE id = ${DEMO_STUDY_ID}`;
    if (!study) return false;
    const [countRow] =
      await sql`SELECT count(*)::int AS count FROM runs WHERE study_id = ${DEMO_STUDY_ID}`;
    return Number(countRow?.count ?? 0) >= 3;
  } catch {
    return false;
  } finally {
    await sql.end().catch(() => {});
  }
}

function canBind(port, host) {
  return new Promise((done) => {
    const server = createServer();
    server.unref();
    server.once("error", (err) => {
      if (err.code === "EAFNOSUPPORT" || err.code === "EADDRNOTAVAIL") done(true);
      else done(false);
    });
    server.listen(port, host, () => {
      server.close(() => done(true));
    });
  });
}

async function isPortFree(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  return (await canBind(port, "127.0.0.1")) && (await canBind(port, "::1"));
}

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer()
      .unref()
      .listen(0, "127.0.0.1", () => {
        const addr = server.address();
        const port = typeof addr === "object" && addr ? addr.port : 0;
        server.close(() => done(port));
      })
      .on("error", fail);
  });
}

async function pickPort(preferred) {
  if (await isPortFree(preferred)) return preferred;
  return freePort();
}

async function waitForHttp(url, children, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const child of children) {
      if (child.exitCode !== null) {
        throw new Error(`Process exited early with code ${child.exitCode}`);
      }
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await delay(300);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function openBrowser(url) {
  if (noOpen || smokeMode) return;
  try {
    if (win32) {
      spawn("cmd.exe", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {}
}

function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (win32) {
    try {
      execFileSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" });
    } catch {}
    return;
  }
  try {
    child.kill("SIGTERM");
  } catch {}
}

async function main() {
  const dotenv = ensureEnvFile();
  const runtimeEnv = { ...dotenv, ...process.env };

  const hasCloudR2 = Boolean(
    runtimeEnv.R2_ACCOUNT_ID &&
      runtimeEnv.R2_BUCKET &&
      runtimeEnv.R2_ACCESS_KEY_ID &&
      runtimeEnv.R2_SECRET_ACCESS_KEY,
  );
  const smokeObjectDir = smokeMode ? resolve(root, ".dev/smoke-objects") : null;
  if (smokeObjectDir) rmSync(smokeObjectDir, { recursive: true, force: true });
  const objectStoreDir = smokeObjectDir
    ? resolveObjectStoreDir(smokeObjectDir)
    : hasCloudR2
      ? null
      : resolveObjectStoreDir(runtimeEnv.OBJECT_STORE_DIRECTORY || resolve(root, ".dev/objects"));

  const serverUrl = new URL(
    runtimeEnv.DATABASE_SERVER_URL || `postgres://voluma:voluma@localhost:${DEFAULT_PORT}/postgres`,
  );
  const rawDbName = runtimeEnv.DATABASE_URL
    ? basename(new URL(runtimeEnv.DATABASE_URL).pathname)
    : "voluma_hack";
  const dbName = smokeMode ? "voluma_local_smoke_test" : rawDbName.replace(/[^a-zA-Z0-9_]/g, "_");
  const databaseUrl = new URL(serverUrl);
  databaseUrl.pathname = `/${dbName}`;

  const startedPg = await ensurePostgresRunning(serverUrl);
  await ensureDatabaseExists(serverUrl, dbName);

  const apiPort = await pickPort(Number(runtimeEnv.PORT || DEFAULT_API_PORT));
  const preferredWebPort = runtimeEnv.APP_URL
    ? Number(new URL(runtimeEnv.APP_URL).port || DEFAULT_WEB_PORT)
    : DEFAULT_WEB_PORT;
  const webPort = await pickPort(preferredWebPort);
  const appUrl = `http://localhost:${webPort}`;
  const apiUrl = `http://127.0.0.1:${apiPort}`;
  const apiToken = runtimeEnv.VOLUMA_API_TOKEN || randomBytes(24).toString("hex");
  const runKeySecret =
    runtimeEnv.RUN_KEY_SECRET && runtimeEnv.RUN_KEY_SECRET.length >= 32
      ? runtimeEnv.RUN_KEY_SECRET
      : randomBytes(32).toString("base64");

  const apiEnv = {
    ...process.env,
    ...dotenv,
    DATABASE_SERVER_URL: serverUrl.href,
    DATABASE_URL: databaseUrl.href,
    ...(objectStoreDir && { OBJECT_STORE_DIRECTORY: fwd(objectStoreDir) }),
    WORKOS_CLIENT_ID: runtimeEnv.WORKOS_CLIENT_ID || "client_local_dev_placeholder",
    WORKOS_API_KEY: runtimeEnv.WORKOS_API_KEY || "sk_test_local_dev_placeholder",
    WORKOS_COOKIE_PASSWORD: runtimeEnv.WORKOS_COOKIE_PASSWORD || randomBytes(32).toString("base64"),
    WORKOS_LAB_ORGANIZATION_ID: runtimeEnv.WORKOS_LAB_ORGANIZATION_ID || "org_local_lab",
    GUEST_ORGANIZATION_ID: runtimeEnv.GUEST_ORGANIZATION_ID || "org_local_demo",
    RUN_KEY_SECRET: runKeySecret,
    VOLUMA_API_TOKEN: apiToken,
    APP_URL: appUrl,
    PORT: String(apiPort),
    HOST: "127.0.0.1",
  };

  const envPath = resolve(root, ".dev/env.json");
  const previousDevEnv = existsSync(envPath) ? readFileSync(envPath, "utf8") : null;
  if (smokeMode) {
    // Keep smoke tests isolated from any running `pnpm dev` database in `.dev/env.json`.
    rmSync(envPath, { force: true });
  } else {
    mkdirSync(resolve(root, ".dev"), { recursive: true });
    const next = `${envPath}.${process.pid}.tmp`;
    writeFileSync(
      next,
      `${JSON.stringify({ apiUrl: `http://localhost:${apiPort}`, apiToken, appUrl, databaseUrl: databaseUrl.href }, null, 2)}\n`,
    );
    renameSync(next, envPath);
  }

  const tsxCli = createRequire(resolve(root, "apps/api/package.json")).resolve("tsx/cli");
  const viteCli = resolve(root, "apps/web/node_modules/vite/bin/vite.js");

  log(`applying database migrations on ${dbName}...`);
  const migrate = spawnSync(process.execPath, [tsxCli, "src/migrate.ts"], {
    cwd: resolve(root, "apps/api"),
    stdio: "inherit",
    env: apiEnv,
  });
  if (migrate.status !== 0) {
    throw new Error("Database migration failed");
  }

  if (forceReseed || !(await isDemoSeeded(databaseUrl.href, objectStoreDir))) {
    log("seeding Mouse OA demo cohort (3 runs, 3D volumes, bone meshes, 29 measurements)...");
    const seed = spawnSync(process.execPath, [tsxCli, "src/ops/seed-demo.ts"], {
      cwd: resolve(root, "apps/api"),
      stdio: "inherit",
      // Ensure seed-demo writes only to the target database when smoke-testing.
      env: smokeMode ? { ...apiEnv } : apiEnv,
    });
    if (seed.status !== 0) {
      throw new Error("Demo seeding failed");
    }
  } else {
    log("Mouse OA demo cohort already present; skipping re-seed (pass --reseed to refresh)");
  }

  const apiChild = spawn(process.execPath, [tsxCli, "src/index.ts"], {
    cwd: resolve(root, "apps/api"),
    stdio: ["ignore", "inherit", "inherit"],
    env: apiEnv,
  });
  const webChild = spawn(process.execPath, [viteCli, "--port", String(webPort), "--strictPort"], {
    cwd: resolve(root, "apps/web"),
    stdio: ["ignore", "inherit", "inherit"],
    env: {
      ...process.env,
      VOLUMA_API_URL: apiUrl,
      __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: "localhost",
    },
  });
  const children = [apiChild, webChild];

  let stopping = false;
  const shutdown = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    for (const child of children) stopChild(child);
    if (smokeMode) {
      if (previousDevEnv !== null) writeFileSync(envPath, previousDevEnv, "utf8");
      if (smokeObjectDir) rmSync(smokeObjectDir, { recursive: true, force: true });
      const admin = postgres(serverUrl.href, { max: 1, onnotice: () => {} });
      await admin.unsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`).catch(() => {});
      await admin.end().catch(() => {});
    } else {
      rmSync(envPath, { force: true });
    }
    if (startedPg) {
      spawnSync(
        pgBin(startedPg.binDir, "pg_ctl"),
        ["-D", startedPg.dataDir, "stop", "-m", "fast"],
        {
          stdio: "ignore",
        },
      );
    }
    process.exit(code);
  };

  process.on("SIGINT", () => void shutdown(0));
  process.on("SIGTERM", () => void shutdown(0));
  for (const child of children) {
    child.on("exit", (code) => {
      if (!stopping) void shutdown(code ?? 1);
    });
  }

  try {
    await waitForHttp(`${apiUrl}/health`, children);
    await waitForHttp(`${appUrl}/`, children);

    console.log("");
    console.log("Voluma is ready!");
    console.log(`  Web:      ${appUrl}`);
    console.log(`  API:      ${apiUrl}`);
    console.log(`  Database: ${dbName} (port ${serverUrl.port || DEFAULT_PORT})`);
    if (objectStoreDir) console.log(`  Objects:  ${objectStoreDir}`);
    console.log("  Press Ctrl+C to stop.");
    console.log("");

    if (smokeMode) {
      const guestRes = await fetch(`${appUrl}/api/auth/guest`, {
        method: "POST",
        headers: { Origin: appUrl, "Content-Type": "application/json" },
        body: "{}",
      });
      if (!guestRes.ok) throw new Error(`Smoke test guest auth failed: ${guestRes.status}`);
      const cookie = guestRes.headers.get("set-cookie")?.split(";")[0] ?? "";
      const studiesRes = await fetch(`${appUrl}/api/run/studies`, {
        headers: { Cookie: cookie },
      });
      if (!studiesRes.ok)
        throw new Error(`Smoke test /api/run/studies failed: ${studiesRes.status}`);
      const data = await studiesRes.json();
      const firstStudy = data.studies?.[0];
      if (!firstStudy || Number(firstStudy.inputCount) < 3) {
        throw new Error(`Expected seeded demo study with 3 inputs, got: ${JSON.stringify(data)}`);
      }
      const runId = firstStudy.newestRuns?.[0]?.runId;
      const runRes = await fetch(`${appUrl}/api/run/runs/${runId}`, {
        headers: { Cookie: cookie },
      });
      if (!runRes.ok) throw new Error(`Smoke test /api/run/runs/${runId} failed: ${runRes.status}`);
      const runData = await runRes.json();
      const firstSha = runData?.assets?.[0]?.sourceSha256;
      if (firstSha) {
        const zarrRes = await fetch(
          `${appUrl}/api/review/runs/${runId}/assets/${firstSha}/image.zarr/.zattrs`,
          { headers: { Cookie: cookie } },
        );
        if (!zarrRes.ok) throw new Error(`Smoke test review asset failed: ${zarrRes.status}`);
      }
      log(
        `smoke test passed: ${data.studies.length} study, ${firstStudy.inputCount} inputs, run ${runId} OK`,
      );
      await shutdown(0);
      return;
    }

    openBrowser(appUrl);
  } catch (err) {
    console.error(`\n[voluma] Error: ${err instanceof Error ? err.message : String(err)}`);
    await shutdown(1);
  }
}

main().catch((err) => {
  console.error(`\n[voluma] Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

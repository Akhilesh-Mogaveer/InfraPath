// Cross-platform launcher for the API (works without make on Windows).
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const api = join(root, "api");
const py = [join(api, ".venv", "Scripts", "python.exe"), join(api, ".venv", "bin", "python")].find(existsSync) ?? "python";
const args = process.argv[2] === "test"
  ? ["-m", "pytest", "-q"]
  : ["-m", "uvicorn", "app.main:app", "--port", "8000", "--reload", "--reload-dir", "app"];
const p = spawn(py, args, { cwd: api, stdio: "inherit", env: { ...process.env, PYTHONUTF8: "1" } });
p.on("exit", (code) => process.exit(code ?? 0));

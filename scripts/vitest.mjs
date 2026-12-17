// Starts Vitest with a consistently spelled working folder.
//
// On Windows, VS Code and Git Bash start processes in "c:\..." (lowercase drive).
// Vitest then loads itself twice — once as c:\ and once as C:\ — and every test
// file fails with "Cannot read properties of undefined (reading 'config')" or
// "Vitest failed to find the runner". Upper-casing the drive letter fixes it.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const cwd = process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase());
process.chdir(cwd);
const cli = join(cwd, "node_modules", "vitest", "vitest.mjs");
const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(result.status ?? 1);

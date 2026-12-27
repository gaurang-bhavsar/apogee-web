// Only bootstrap a fresh checkout. Never replace an existing dependency tree.
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

if (!existsSync("site/node_modules")) {
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, "ci", "--ignore-scripts"],
    {
      cwd: "site",
      stdio: "inherit",
    },
  );
}

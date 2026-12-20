import {spawnSync} from "node:child_process";
const command = process.platform === "win32" ? "python" : "python3";
const result = spawnSync(command, ["scripts/prepare-caption-model.py"], {stdio: "inherit"});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

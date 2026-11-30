// Builds the VM tools bundle (vmTools in apps/server/src/vm/runtime.ts) for T3's latest stable release, into the folder
// given (dist/vm-tools by default): the archive and its SHA-256 file. It installs at a VM's own paths, so it needs x64
// Linux with /workspace writable and no /workspace/.vmbridge yet, as in .github/workflows/vm-tools.yml.
import { $ } from "bun";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { resolveT3Version, root, vmTools } from "../apps/server/src/vm/runtime.ts";

if (process.platform !== "linux" || process.arch !== "x64") throw new Error("Build the bundle on x64 Linux, where the VMs that use it run.");
if (existsSync(root)) throw new Error(`${root} already exists. Build the bundle on a machine without one.`);
const out = resolve(process.argv[2] ?? "dist/vm-tools");

// npm's `latest` tag: T3's stable release, never a nightly or preview.
const version = await resolveT3Version(null);
await $`npm install -g --prefix ${root}/npm --no-audit --no-fund --loglevel=error t3@${version} @openai/codex @anthropic-ai/claude-code`;
// The launcher downloads T3's runtime on first use, into T3CODE_HOME, as setup has it do on a VM.
await $`${root}/npm/bin/t3 --version`.env({ ...process.env, T3CODE_HOME: `${root}/t3-home` });

const parts = Object.values(vmTools.parts).flatMap((paths) => paths.map((path) => path.replace("$version", version)));
const lacking = parts.filter((part) => !existsSync(`${root}/${part}`));
if (lacking.length > 0) throw new Error(`The bundle lacks ${lacking.join(", ")}: npm's layout no longer matches vmTools.parts.`);

mkdirSync(out, { recursive: true });
const file = vmTools.asset(version);
await $`tar -czf ${out}/${file} -C ${root} ${parts}`;
await $`sha256sum ${file} > ${file}.sha256`.cwd(out);

// What a VM gets is the archive alone: unpack it where npm installed, and run each tool from it. T3's runtime must be
// complete, or its launcher would download it again on the VM.
await $`rm -rf ${root} && mkdir -p ${root} && tar -xzf ${out}/${file} -C ${root}`;
if ((await Bun.file(`${root}/t3-home/runtime/versions/${version}/.install-complete`).text()).trim() !== version) throw new Error("T3's runtime is incomplete.");
const versions = await Promise.all(["t3", "codex", "claude"].map((tool) => $`${root}/npm/bin/${tool} --version`.env({ ...process.env, T3CODE_HOME: `${root}/t3-home` }).text()));
const { size } = Bun.file(`${out}/${file}`);
console.log(`Built ${file} (${(size / 2 ** 20).toFixed(0)} MB): t3, codex and claude answer ${versions.map((text) => text.trim()).join(", ")}.`);

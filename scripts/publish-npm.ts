// Publish the tarballs that `scripts/pack-npm.ts` made. A version that npm has is left alone, so a
// run that stopped halfway can start again.
//
//   bun scripts/publish-npm.ts <folder> [--dry-run]
import { join } from "node:path";
import { $ } from "bun";

const [folder, ...flags] = process.argv.slice(2);
if (!folder) throw new Error("usage: bun scripts/publish-npm.ts <folder> [--dry-run]");

for (const file of [...new Bun.Glob("*.tgz").scanSync(folder)].sort()) {
  const path = join(process.cwd(), folder, file);
  const { name, version } = await $`tar -xzOf ${path} package/package.json`.json();
  const known = await fetch(`https://registry.npmjs.org/${name}/${version}`);
  if (known.ok) {
    console.log(`${name}@${version} is on npm`);
    continue;
  }
  if (known.status !== 404) throw new Error(`npm answered ${known.status} for ${name}`);
  // npm asks for the second factor only when it has the terminal, and `$` does not give it.
  const done = Bun.spawnSync(["npm", "publish", path, "--access", "public", ...flags], {
    stdio: ["inherit", "inherit", "inherit"],
  });
  if (!done.success) process.exit(done.exitCode ?? 1);
}

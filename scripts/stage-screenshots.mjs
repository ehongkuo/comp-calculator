import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { screenshotPath, selectedScenes } from "./pr-screenshots.mjs";

// A shard can have zero, one or both viewports. Preserve the directory structure
// used by the comparison script, transferring only the approved review scenes.
const root = process.argv[2];
if (!["screenshots", "before-screenshots"].includes(root)) throw new Error("Unknown screenshot source");
for (const scene of selectedScenes()) {
  for (const [device, width] of [["phone", 375], ["desktop", 1280]]) {
    const file = screenshotPath(scene, device, width);
    const source = root + "/" + file;
    if (!existsSync(source)) continue;
    const target = "review-inputs/" + source;
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
}

// The plugins on their own, for tests that load them: the build refuses Pi Roam's contracts from a `node_modules` inside
// the plugins' folder, where this repository's tests have it and an installed plugin never does.
import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The development packages: Pi Roam itself, and the big ones no plugin loads. */
const NOT_COPIED = /node_modules\/(@earendil-works|@biomejs|@typescript|typescript|jsdom)$/;

/** Copies the plugins to a new folder, the caller's to remove. */
export async function pluginsCopy(): Promise<string> {
	const copy = await mkdtemp(join(tmpdir(), "pi-goals-"));
	for (const part of ["package.json", "push", "goals", "sessions", "node_modules"])
		await cp(join(ROOT, part), join(copy, part), { recursive: true, filter: (path) => !NOT_COPIED.test(path) });
	return copy;
}

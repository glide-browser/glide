import { execa } from "execa";
import fs from "node:fs/promises";
import Path from "node:path";

/**
 * Helpers for tests that run against a scratch git repository in `dir`, all paths are relative to it.
 */
export function scratch_repo(dir: string) {
  async function git(...args: string[]): Promise<string> {
    const result = await execa("git", [
      "-c",
      "user.name=glide",
      "-c",
      "user.email=glide@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ], { cwd: dir });
    return result.stdout;
  }

  /**
   * Write the given files and commit everything that changed.
   */
  async function commit(files: Record<string, string> = {}) {
    for (const [file, contents] of Object.entries(files)) {
      await write(file, contents);
    }
    await git("add", "--all");
    await git("commit", "--quiet", "--message", "test");
  }

  async function read(file: string): Promise<string> {
    return await fs.readFile(Path.join(dir, file), "utf8");
  }

  async function write(file: string, contents: string) {
    const path = Path.join(dir, file);
    await fs.mkdir(Path.dirname(path), { recursive: true });
    await fs.writeFile(path, contents);
  }

  return { git, commit, read, write };
}

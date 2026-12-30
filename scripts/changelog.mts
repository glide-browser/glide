import Markdoc, { type Node } from "@markdoc/markdoc";
import { execa } from "execa";
import fs from "fs/promises";
import Path from "path";
import { fileURLToPath } from "url";
import config from "../firefox.json" with { type: "json" };
import { DOCS_DIR, ROOT_DIR } from "./canonical-paths.mts";

const CHANGES_DIR = Path.join(ROOT_DIR, ".changelog");
const CHANGELOG_PATH = Path.join(DOCS_DIR, "changelog.md");

const FILENAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*\.md$/;
const VERSION_HEADING_RE = /^# \d+\.\d+\.\d+/;

/**
 * Move every change into the changelog section for `version`, returns the names of the files.
 */
export async function combine(version: string): Promise<string[]> {
  const files = await list_files();
  await fs.writeFile(CHANGELOG_PATH, await build_changelog(version));
  await Promise.all(files.map((file) => fs.rm(Path.join(CHANGES_DIR, file))));
  return files;
}

/**
 * Returns the changelog section for `version` as it would be after combining.
 */
export async function preview(version: string): Promise<string> {
  const lines = (await build_changelog(version)).split("\n");
  const section = find_section(lines, version);
  return section ? lines.slice(section.start, section.end).join("\n") + "\n" : "";
}

/**
 * Returns what's wrong with the files in `.changelog/`, if anything.
 */
export async function check(): Promise<string[]> {
  const problems: string[] = [];
  for (const file of await list_files()) {
    // this also catches files that aren't markdown and directories, which would otherwise be left out
    const problem = FILENAME_RE.test(file)
      ? check_change(await read_change(file))
      : "must be named after the change, like `short-kebab-case.md`";
    if (problem) {
      problems.push(`.changelog/${file} ${problem}`);
    }
  }
  return problems;
}

function check_change(change: string): string | null {
  if (!change) {
    return "is empty";
  }

  if (headings(change).some((heading) => heading.attributes["level"] === 1)) {
    return "has a `# ` heading, those are only for versions, use `## ` instead";
  }
  return null;
}

async function build_changelog(version: string): Promise<string> {
  const changes = await Promise.all((await list_files()).map(read_change));
  return add_changes(await fs.readFile(CHANGELOG_PATH, "utf8"), version, changes);
}

function add_changes(changelog: string, version: string, changes: string[]): string {
  if (!changes.length) {
    return changelog;
  }

  const lines = changelog.split("\n");
  if (!find_section(lines, version)) {
    const latest = lines.findIndex((line) => VERSION_HEADING_RE.test(line));
    lines.splice(latest, 0, `# ${version}`, "");
  }
  const { start, end } = find_section(lines, version)!;

  // features are described under their own headings, the list of changes comes last
  const list_id = `{% id="${version}-changes" %}`;
  const list_start = lines.findIndex((line, i) => i > start && i < end && /^#+ /.test(line) && line.includes(list_id));
  const features_end = list_start === -1 ? end : list_start;

  const features = changes.filter((change) => headings(change).length);
  const others = changes.filter((change) => !features.includes(change));
  const is_bump = (change: string) => change.startsWith("- Bumped Firefox from ");
  const list = [
    ...others.filter(is_bump),
    lines.slice(features_end + 1, end).join("\n").trim(),
    ...others.filter((change) => !is_bump(change)),
  ].filter(Boolean);

  const section = join_blocks([
    lines.slice(start, features_end).join("\n").trim(),
    ...features,
    ...(list.length ? [lines[list_start] ?? `## Changes ${list_id}`, ...list] : []),
  ]);
  lines.splice(start, end - start, section);
  return lines.join("\n");
}

/**
 * Bullets that follow each other become a single list, everything else is separated by a blank line.
 */
function join_blocks(blocks: string[]): string {
  const is_bullets = (node: Node | undefined) => node?.type === "list" && !node.attributes["ordered"];

  return blocks.reduce((previous, block) => {
    const same_list = is_bullets(Markdoc.parse(previous).children.at(-1))
      && is_bullets(Markdoc.parse(block).children[0]);
    return previous + (same_list ? "\n" : "\n\n") + block;
  });
}

function headings(change: string): Node[] {
  return [...Markdoc.parse(change).walk()].filter((node) => node.type === "heading");
}

/**
 * The lines from the `# version` heading up to, but not including, the blank lines before the next one.
 */
function find_section(lines: string[], version: string): { start: number; end: number } | null {
  const start = lines.indexOf(`# ${version}`);
  if (start === -1) {
    return null;
  }

  const next = lines.findIndex((line, i) => i > start && VERSION_HEADING_RE.test(line));
  let end = next === -1 ? lines.length : next;
  while (!lines[end - 1]!.trim()) {
    end--;
  }
  return { start, end };
}

/**
 * The files that describe a change, in the order that they were added to the branch.
 */
async function list_files(): Promise<string[]> {
  const files = (await fs.readdir(CHANGES_DIR)).filter((file) => file !== "README.md" && !file.startsWith("."));

  const { stdout } = await execa("git", [
    "log",
    "--reverse",
    "--first-parent",
    "--diff-filter=A",
    "--no-renames",
    "--name-only",
    "--format=",
    "--",
    ".",
  ], { cwd: CHANGES_DIR });
  const added = stdout.split("\n").map((path) => Path.basename(path));

  // the last time it was added, as names can be reused after a release. uncommitted files go last, by name.
  const position = (file: string) => added.includes(file) ? added.lastIndexOf(file) : added.length;
  return files.sort().sort((a, b) => position(a) - position(b));
}

async function read_change(file: string): Promise<string> {
  return (await fs.readFile(Path.join(CHANGES_DIR, file), "utf8")).trim();
}

async function main() {
  const version = config.brands.glide.release.display_version;

  const problems = await check();
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }

  const command = process.argv[2];
  switch (command) {
    case "check": {
      break;
    }
    case "preview": {
      process.stdout.write(await preview(version));
      break;
    }
    case "combine": {
      const files = await combine(version);
      console.log(files.length ? `Moved into ${version}: ${files.join(", ")}` : "There are no changes to combine");
      break;
    }
    default:
      throw new Error(`Expected check, preview or combine, got ${command}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}

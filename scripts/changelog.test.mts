import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import Path from "node:path";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { ROOT_DIR } from "./canonical-paths.mts";
import { check, combine, preview } from "./changelog.mts";
import { scratch_repo } from "./test-utils.mts";

// run against a scratch repository instead of the real checkout
vi.mock(import("./canonical-paths.mts"), async (import_original) => {
  const root = await fs.mkdtemp(Path.join(tmpdir(), "glide-changelog-test-"));
  return { ...(await import_original()), ROOT_DIR: root, DOCS_DIR: Path.join(root, "docs") };
});
if (!ROOT_DIR.startsWith(tmpdir() + Path.sep)) {
  throw new Error(`refusing to run the changelog tests against ${ROOT_DIR}`);
}

const { git, commit, read, write } = scratch_repo(ROOT_DIR);

const CHANGELOG = `# Changelog

# 0.2.0a

## Changes {% id="0.2.0a-changes" %}

- Fixed one
- Fixed two

# 0.1.0a

- Fixed zero
`;

beforeEach(async () => {
  await fs.rm(ROOT_DIR, { recursive: true, force: true });
  await fs.mkdir(ROOT_DIR, { recursive: true });
  await git("init", "--quiet");

  await write(".changelog/README.md", "# Changelog entries\n");
  await write("docs/changelog.md", CHANGELOG);
  await commit();
});

afterAll(async () => {
  await fs.rm(ROOT_DIR, { recursive: true, force: true });
});

test("adds changes to the end of the version's section, in the order they were committed", async () => {
  await commit({ ".changelog/b.md": "- Fixed three\n" });
  await commit({
    ".changelog/c.md": "- Fixed four\n  - Thanks to [@glide](https://github.com/glide)!\n- Added five\n",
  });
  await commit({ ".changelog/a.md": "- Fixed six\n" });

  expect(await combine("0.2.0a")).toEqual(["b.md", "c.md", "a.md"]);
  expect(await read("docs/changelog.md")).toMatchInlineSnapshot(`
    "# Changelog

    # 0.2.0a

    ## Changes {% id="0.2.0a-changes" %}

    - Fixed one
    - Fixed two
    - Fixed three
    - Fixed four
      - Thanks to [@glide](https://github.com/glide)!
    - Added five
    - Fixed six

    # 0.1.0a

    - Fixed zero
    "
  `);
  expect(await fs.readdir(Path.join(ROOT_DIR, ".changelog"))).toEqual(["README.md"]);
});

test("combining again doesn't change anything", async () => {
  await commit({ ".changelog/a.md": "- Fixed three\n" });
  await combine("0.2.0a");
  const combined = await read("docs/changelog.md");

  expect(await combine("0.2.0a")).toEqual([]);
  expect(await read("docs/changelog.md")).toBe(combined);
});

test("puts Firefox bumps first", async () => {
  await commit({ ".changelog/a.md": "- Fixed three\n" });
  await commit({ ".changelog/b.md": "- Bumped Firefox from 1.0b1 to 1.0b2\n" });

  await combine("0.2.0a");
  expect(await read("docs/changelog.md")).toMatchInlineSnapshot(`
    "# Changelog

    # 0.2.0a

    ## Changes {% id="0.2.0a-changes" %}

    - Bumped Firefox from 1.0b1 to 1.0b2
    - Fixed one
    - Fixed two
    - Fixed three

    # 0.1.0a

    - Fixed zero
    "
  `);
});

test("creates the version's section if there isn't one", async () => {
  await commit({ ".changelog/a.md": "- Fixed three\n" });
  await commit({ ".changelog/b.md": "- Bumped Firefox from 1.0b1 to 1.0b2\n" });

  await combine("0.3.0a");
  expect(await read("docs/changelog.md")).toMatchInlineSnapshot(`
    "# Changelog

    # 0.3.0a

    ## Changes {% id="0.3.0a-changes" %}

    - Bumped Firefox from 1.0b1 to 1.0b2
    - Fixed three

    # 0.2.0a

    ## Changes {% id="0.2.0a-changes" %}

    - Fixed one
    - Fixed two

    # 0.1.0a

    - Fixed zero
    "
  `);
});

test("adds to the list of changes when the section also describes features", async () => {
  await commit({
    "docs/changelog.md": `# Changelog

# 0.2.0a

## Feature {% id="0.2.0a-feature" %}

- a bullet

\`\`\`bash
# a comment
\`\`\`

## Changes {% id="0.2.0a-changes" %}

- Fixed one
`,
  });
  await commit({ ".changelog/a.md": "- Bumped Firefox from 1.0b1 to 1.0b2\n" });

  await combine("0.2.0a");
  expect(await read("docs/changelog.md")).toMatchInlineSnapshot(`
    "# Changelog

    # 0.2.0a

    ## Feature {% id="0.2.0a-feature" %}

    - a bullet

    \`\`\`bash
    # a comment
    \`\`\`

    ## Changes {% id="0.2.0a-changes" %}

    - Bumped Firefox from 1.0b1 to 1.0b2
    - Fixed one
    "
  `);
});

test("puts changes with a heading before the list of changes", async () => {
  await commit({ ".changelog/a.md": "- Fixed three\n" });
  await commit({ ".changelog/b.md": "## Feature {% id=\"0.2.0a-feature\" %}\n\nSome text\n\n- a bullet\n" });
  await commit({ ".changelog/c.md": "## Another feature\n\n```bash\n# a comment\n```\n" });

  await combine("0.2.0a");
  expect(await read("docs/changelog.md")).toMatchInlineSnapshot(`
    "# Changelog

    # 0.2.0a

    ## Feature {% id="0.2.0a-feature" %}

    Some text

    - a bullet

    ## Another feature

    \`\`\`bash
    # a comment
    \`\`\`

    ## Changes {% id="0.2.0a-changes" %}

    - Fixed one
    - Fixed two
    - Fixed three

    # 0.1.0a

    - Fixed zero
    "
  `);
});

test("only adds a list of changes to a new section if there are any", async () => {
  await commit({ ".changelog/a.md": "## Feature\n\nSome text\n" });
  await combine("0.3.0a");
  expect(await preview("0.3.0a")).toMatchInlineSnapshot(`
    "# 0.3.0a

    ## Feature

    Some text
    "
  `);

  await commit({ ".changelog/b.md": "- Fixed three\n" });
  await combine("0.3.0a");
  expect(await preview("0.3.0a")).toMatchInlineSnapshot(`
    "# 0.3.0a

    ## Feature

    Some text

    ## Changes {% id="0.3.0a-changes" %}

    - Fixed three
    "
  `);
});

test("separates changes that aren't bullets with blank lines", async () => {
  await commit({ ".changelog/a.md": "Some text\n\n> [!NOTE]\n> A note\n" });
  await commit({ ".changelog/b.md": "- Fixed three\n" });
  await commit({ ".changelog/c.md": "- Fixed four\n" });

  await combine("0.2.0a");
  expect(await preview("0.2.0a")).toMatchInlineSnapshot(`
    "# 0.2.0a

    ## Changes {% id="0.2.0a-changes" %}

    - Fixed one
    - Fixed two

    Some text

    > [!NOTE]
    > A note

    - Fixed three
    - Fixed four
    "
  `);
});

test("orders a reused name by when it was last added", async () => {
  await commit({ ".changelog/a.md": "- Fixed three\n" });
  await combine("0.2.0a");
  await commit();
  await commit({ ".changelog/b.md": "- Fixed four\n" });
  await commit({ ".changelog/a.md": "- Fixed five\n" });

  expect(await combine("0.2.0a")).toEqual(["b.md", "a.md"]);
});

test("orders files by name when they were added together or aren't committed", async () => {
  await commit({ ".changelog/d.md": "- Fixed three\n", ".changelog/c.md": "- Fixed four\n" });
  await write(".changelog/b.md", "- Fixed five\n");
  await write(".changelog/a.md", "- Fixed six\n");

  expect(await combine("0.2.0a")).toEqual(["c.md", "d.md", "a.md", "b.md"]);
});

test("previews the version's section without changing anything", async () => {
  expect(await preview("0.3.0a")).toBe("");

  await commit({ ".changelog/a.md": "- Fixed three\n" });
  expect(await preview("0.2.0a")).toMatchInlineSnapshot(`
    "# 0.2.0a

    ## Changes {% id="0.2.0a-changes" %}

    - Fixed one
    - Fixed two
    - Fixed three
    "
  `);
  expect(await git("status", "--porcelain")).toBe("");
});

test("checks that the files are well-formed", async () => {
  await write(".changelog/good.md", "- Fixed three\n  - Nested\n\n  ```bash\n  # a comment\n  ```\n- Fixed four\n");
  await write(".changelog/feature.md", "## Feature\n\nSome text\n\n1. Numbered\n\n```bash\n# a comment\n```\n");
  await write(".changelog/empty.md", "\n");
  await write(".changelog/heading.md", "# Feature\n\n- Fixed three\n");
  await write(".changelog/Bad_name.md", "- Fixed three\n");
  await write(".changelog/fixed.txt", "- Fixed three\n");
  await write(".changelog/directory/fixed.md", "- Fixed three\n");

  expect(await check()).toMatchInlineSnapshot(`
    [
      ".changelog/Bad_name.md must be named after the change, like \`short-kebab-case.md\`",
      ".changelog/directory must be named after the change, like \`short-kebab-case.md\`",
      ".changelog/empty.md is empty",
      ".changelog/fixed.txt must be named after the change, like \`short-kebab-case.md\`",
      ".changelog/heading.md has a \`# \` heading, those are only for versions, use \`## \` instead",
    ]
  `);
});

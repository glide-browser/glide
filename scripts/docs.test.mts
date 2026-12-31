import "./polyfill-chromeutils.cjs";
import fs from "node:fs/promises";
import Path from "node:path";
import { expect, test } from "vitest";
import { DOCS_DIR } from "./canonical-paths.mts";

const shiki = ChromeUtils.importESModule("chrome://glide/content/bundled/shiki.mjs");
const { markdown_to_html } = ChromeUtils.importESModule("chrome://glide/content/docs.mjs");

const highlighter = await shiki.createHighlighter({
  langs: ["typescript", "html"],
  themes: [
    "tokyo-night",
    JSON.parse(await fs.readFile(Path.join(DOCS_DIR, "themes", "tokyonight-light.json"), "utf8")) as any,
  ],
});

async function render(source: string): Promise<string> {
  return await markdown_to_html(source, highlighter, { nested_count: 1, relative_dist_path: "api.html" });
}

/** The type links in the given HTML, as `[href, text]`. */
function type_links(html: string): [string, string][] {
  return [...html.matchAll(/<a href="([^"]*)" class="go-to-def">(.*?)<\/a>/g)]
    .map(([_, href, text]) => [href!, text!.replaceAll(/<[^>]*>/g, "")]);
}

function api_heading(code: string): string {
  return `{% api-heading id="glide.foo" %}\n${code}\n{% /api-heading %}\n`;
}

const FOO = "\n## `glide.Foo` {% id=\"glide.Foo\" %}\n";

test.each([
  "glide.foo(): glide.Foo",
  "glide.foo(): glide.Foo | null",
  "glide.foo(): glide.Foo | undefined",
  "glide.foo(): glide.Foo<F>",
  "glide.foo(): glide.Foo[]",
  "glide.foo(): Promise<glide.Foo>",
  "glide.foo(): Promise<glide.Foo | null>",
  "glide.foo(): Pick<glide.Foo, \"buffer\">",
])("%s links to the section for the type", async (code) => {
  expect(type_links(await render(api_heading(code) + FOO))).toEqual([["#glide.Foo", "glide.Foo"]]);
});

test("types in headings and code blocks link to their section", async () => {
  const html = await render(
    "## `glide.foo: glide.Foo | null` {% id=\"glide.foo\" %}\n\n```typescript\nPick<glide.Foo, \"buffer\">;\n```\n"
      + FOO,
  );
  expect(type_links(html)).toEqual([["#glide.Foo", "glide.Foo"], ["#glide.Foo", "glide.Foo"]]);
});

test("types without a section are not links", async () => {
  expect(type_links(await render(api_heading("glide.foo(): glide.Bar | null") + FOO))).toEqual([]);
});

test("every link to a section in the API reference goes somewhere", async () => {
  const html = await render(await fs.readFile(Path.join(DOCS_DIR, "api.md"), "utf8"));
  const ids = new Set([...html.matchAll(/ id="([^"]*)"/g)].map((match) => match[1]!));
  const targets = [...html.matchAll(/<a [^>]*?href="#([^"]*)"/g)].map((match) => match[1]!);

  expect(targets).toContain("glide.ModeConfig");
  expect(targets.filter((target) => !ids.has(target))).toEqual([]);
});

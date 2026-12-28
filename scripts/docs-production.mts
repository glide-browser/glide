import { execa } from "execa";
import fs from "fs/promises";
import { HTMLRewriter } from "html-rewriter-wasm";
import Path from "path";
import { DOCS_DIR, DOCS_DIST_DIR, GLIDE_BROWSER_CONTENT_DIR, ROOT_DIR, TUTOR_DIR } from "./canonical-paths.mts";

interface Page {
  html_file: string;
  canonical_url: string | null;
  noindex: boolean;
}

async function main() {
  const pages: Page[] = [];

  for await (const html_file of fs.glob("**/*.html", { cwd: DOCS_DIST_DIR })) {
    console.log(html_file);

    const page: Page = { html_file, canonical_url: null, noindex: false };
    pages.push(page);

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    let output = "";
    const rewriter = new HTMLRewriter((outputChunk) => {
      output += decoder.decode(outputChunk);
    });

    rewriter.on("a", {
      element(element) {
        const href = element.getAttribute("href");
        if (!href || !href.includes(".html")) {
          return;
        }

        if (URL.canParse(href)) {
          // if the href is a fully formed URL, then it is an absolute URL, so we should leave it as-is
          return;
        }

        const anchor_index = href.indexOf("#");
        const base = anchor_index === -1 ? href : href.slice(0, anchor_index);
        const anchor = anchor_index === -1 ? "" : href.slice(anchor_index);

        if (!base.endsWith(".html")) {
          return;
        }

        // prettify links, to match what cloudflare does
        let new_base = base.slice(0, -5);

        if (new_base === "./index") {
          new_base = "/";
        } else if (new_base.endsWith("/index")) {
          new_base = new_base.slice(0, -5);
        }

        element.setAttribute("href", new_base + anchor);
      },
    });

    rewriter.on("link[rel=\"canonical\"]", {
      element(element) {
        page.canonical_url = element.getAttribute("href");
      },
    });

    rewriter.on("meta[name=\"robots\"]", {
      element(element) {
        page.noindex = element.getAttribute("content")?.includes("noindex") ?? false;
      },
    });

    if (html_file === "404.html") {
      // cloudflare serves this page for any unknown path, so relative URLs would
      // resolve to the wrong directory for nested paths, e.g. `/foo/bar`
      for (const attribute of ["href", "src"]) {
        rewriter.on(`[${attribute}]`, {
          element(element) {
            const value = element.getAttribute(attribute)!;
            if (!value.startsWith("#") && !URL.canParse(value)) {
              element.setAttribute(attribute, Path.posix.join("/", value));
            }
          },
        });
      }
    }

    const absolute_path = Path.join(DOCS_DIST_DIR, html_file);

    try {
      await rewriter.write(encoder.encode(await fs.readFile(absolute_path, "utf8")));
      await rewriter.end();
      await fs.writeFile(absolute_path, output);
    } finally {
      rewriter.free();
    }
  }

  await write_sitemap(pages);
}

async function write_sitemap(pages: Page[]) {
  // every file in a shallow clone looks like it was changed in the latest commit
  const { stdout: is_shallow } = await execa("git", ["rev-parse", "--is-shallow-repository"], { cwd: ROOT_DIR });
  if (is_shallow === "true") {
    throw new Error("The sitemap needs the full git history, run `git fetch --unshallow` first");
  }

  const urls = await Promise.all(
    pages
      .filter((page) => page.canonical_url && !page.noindex)
      .map(async (page) => {
        const lastmod = await last_modified(page.html_file);
        return `  <url><loc>${page.canonical_url}</loc><lastmod>${lastmod}</lastmod></url>`;
      }),
  );

  await fs.writeFile(
    Path.join(DOCS_DIST_DIR, "sitemap.xml"),
    [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
      ...urls.sort(),
      `</urlset>`,
      "",
    ].join("\n"),
  );
}

/** The file that a page's content comes from, for pages that aren't just `$page.md`. */
const PAGE_SOURCES: Record<string, string> = {
  "excmds.html": Path.join(GLIDE_BROWSER_CONTENT_DIR, "browser-excmds-registry.mts"),
  "tutor/index.html": Path.join(TUTOR_DIR, "index.html"),
};

async function last_modified(html_file: string): Promise<string> {
  const source = PAGE_SOURCES[html_file] ?? Path.join(DOCS_DIR, html_file.replace(/\.html$/, ".md"));
  const { stdout } = await execa("git", ["log", "-1", "--format=%cs", "--", source], { cwd: ROOT_DIR });
  if (!stdout) {
    throw new Error(`No commits found for ${source}, does ${html_file} need an entry in \`PAGE_SOURCES\`?`);
  }
  return stdout;
}

await main();

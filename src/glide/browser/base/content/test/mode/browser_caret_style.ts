// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

declare var content: TestContent;
declare var PlacesCommandHook: { showPlacesOrganizer(item: string): void };
declare var SimpleTest: { promiseFocus(win: Window): Promise<void> };

const { CARET_STYLE } = ChromeUtils.importESModule("chrome://glide/content/browser-constants.mjs");

const FILE = "http://mochi.test:8888/browser/glide/browser/base/content/test/mode/input_test.html";

add_setup(async function setup() {
  await reload_config(function _() {});
});

/**
 * Waits for the caret at the end of `"foo"` in the focused input to render in the given style.
 *
 * A block caret is as wide as the `o` before it, a line caret is ~1px.
 */
async function wait_for_caret(browser: BrowsingContext | MozBrowser, style: "line" | "block") {
  await SpecialPowers.spawn(browser, [style], async style => {
    const utils = content.window.windowUtils;
    await ContentTaskUtils.waitForCondition(() => {
      const caret = utils.sendQueryContentEvent(utils.QUERY_CARET_RECT!, 3, 0, 0, 0);
      return caret.succeeded && (style === "line" ? caret.width <= 2 : caret.width > 2);
    }, `Waiting for a ${style} caret`);
  });
  ok(true, `the caret should be a ${style}`);
}

add_task(async function test_content_input_uses_mode_caret() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await SpecialPowers.spawn(browser, [], async () => {
      const input = content.document.getElementById("input-1") as HTMLInputElement;
      input.value = "foo";
      input.focus();
      input.setSelectionRange(3, 3);
    });
    await wait_for_mode("insert");
    await wait_for_caret(browser, "line");

    await glide.excmds.execute("mode_change normal");
    await wait_for_caret(browser, "block");
  });
});

add_task(async function test_parent_process_tab_uses_mode_caret() {
  // `about:preferences` is rendered in the parent process, like the Library, but inside a browser window
  await BrowserTestUtils.withNewTab("about:preferences", async browser => {
    await SpecialPowers.spawn(browser, [], async () => {
      const search = content.document.getElementById("searchInput") as any;
      await search.updateComplete;
      const input = search.inputEl as HTMLInputElement;
      input.focus();
      input.value = "foo";
      input.setSelectionRange(3, 3);
    });

    await glide.excmds.execute("mode_change normal");
    await wait_for_caret(browser, "block");
  });
});

add_task(async function test_library_window_uses_line_caret() {
  await glide.excmds.execute("mode_change normal");

  await using library = await GlideTestUtils.open_non_browser_window(
    "Places:Organizer",
    () => PlacesCommandHook.showPlacesOrganizer("History"),
  );
  await SimpleTest.promiseFocus(library);

  const search = library.document!.getElementById("searchFilter") as any;
  await search.updateComplete;
  const input = search.inputEl as HTMLInputElement;
  input.focus();
  input.value = "foo";
  input.setSelectionRange(3, 3);
  is(library.document!.activeElement, search, "the library search field should be focused");

  is(
    Services.prefs.getIntPref("glide.caret.style"),
    CARET_STYLE.block,
    "the browser window should still be using a block caret",
  );

  const utils = library.windowUtils;
  const caret = utils.sendQueryContentEvent(utils.QUERY_CARET_RECT!, 3, 0, 0, 0);
  ok(caret.succeeded, "the caret rect query should succeed");
  Assert.lessOrEqual(caret.width, 2, "the library should render a line caret");
});

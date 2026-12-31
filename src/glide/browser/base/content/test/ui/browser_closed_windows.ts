// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that nothing is left behind when a window is closed.
 */

"use strict";

requestLongerTimeout(2);

type GlideWindow = Window & typeof globalThis;

async function open_window(): Promise<GlideWindow> {
  const win = (await BrowserTestUtils.openNewBrowserWindow()) as GlideWindow;
  await new Promise<void>((resolve) => win.GlideBrowser.on_startup(resolve));
  // the config is loaded asynchronously, and registers these listeners in the same way as any other config would
  await until(() => win.GlideBrowser.api.g.test_checked, "the config should be loaded in the new window");
  return win;
}

add_setup(async function setup() {
  await reload_config(function _() {
    glide.autocmds.create("ConfigLoaded", () => {
      browser.tabs.onUpdated.addListener(() => {});
      glide.g.test_checked = true;
    });
  });
  await until(() => glide.g.test_checked);
});

add_task(async function test_windows_do_not_accumulate_extension_state() {
  const context = GlideBrowser.extension.backgroundContext as any as { onClose: Set<unknown> };
  await BrowserTestUtils.closeWindow(await open_window());

  const before = context.onClose.size;
  await BrowserTestUtils.closeWindow(await open_window());
  is(context.onClose.size, before, "closed windows should not leave anything registered with the extension");
});

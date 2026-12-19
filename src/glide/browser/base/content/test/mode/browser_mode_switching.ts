// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

declare var content: TestContent;

const FILE = "http://mochi.test:8888/browser/glide/browser/base/content/test/mode/input_test.html";
// different origin so that it's loaded in a different process
const OTHER_FILE = "http://example.com/browser/glide/browser/base/content/test/mode/input_test.html";
const VIDEO_FILE = "http://mochi.test:8888/browser/glide/browser/base/content/test/mode/video_test.html";
const AUTO_FOCUS_FILE = "http://mochi.test:8888/browser/glide/browser/base/content/test/mode/auto_focus.html";

add_task(async function test_auto_disabled__input_focus() {
  await reload_config(function _() {
    glide.o.switch_mode_on_focus = false;
  });

  is(glide.ctx.mode, "normal");

  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await SpecialPowers.spawn(browser, [], async () => {
      const element = content.document.getElementById("input-1") as HTMLInputElement;
      element.focus();
    });

    await sleep_frames(10);
    is(glide.ctx.mode, "normal", "we should still be in normal mode after focusing an input element");
  });
});

add_task(async function test_auto_disabled__video_fullscreen() {
  await reload_config(function _() {
    glide.o.switch_mode_on_focus = false;
  });

  await BrowserTestUtils.withNewTab(VIDEO_FILE, async browser => {
    await wait_for_mode("normal");

    await SpecialPowers.spawn(browser, [], async () => {
      const video = content.document.getElementById("testVideo") as HTMLVideoElement;
      await video.requestFullscreen();
      await ContentTaskUtils.waitForCondition(
        () => !!content.document.fullscreenElement,
        "Waiting for fullscreen to be active",
      );
    });

    is(glide.ctx.mode, "normal", "Mode should stay as `normal` after entering fullscreen");

    await SpecialPowers.spawn(browser, [], async () => {
      await content.document.exitFullscreen();
      await ContentTaskUtils.waitForCondition(() => !content.document.fullscreenElement, "Waiting to exit fullscreen");
    });

    is(glide.ctx.mode, "normal", "Mode should stay as `normal` when exiting fullscreen");
  });
});

add_task(async function test_auto_disabled__commandline_mode_switching() {
  await reload_config(function _() {
    glide.o.switch_mode_on_focus = false;
  });

  is(glide.ctx.mode, "normal");

  await BrowserTestUtils.withNewTab(FILE, async () => {
    await keys(":");
    await wait_for_mode("command");

    await keys("<esc>");
    await wait_for_mode("normal");
  });
});

add_task(async function test_auto_disabled__hints() {
  await reload_config(function _() {
    glide.o.switch_mode_on_focus = false;
  });

  is(glide.ctx.mode, "normal");

  await BrowserTestUtils.withNewTab(FILE, async _ => {
    await keys("f");
    await wait_for_mode("hint");

    await keys("<esc>");
    await wait_for_mode("normal");
  });
});

add_task(async function test_page_auto_focusing_elements() {
  await reload_config(function _() {});

  await BrowserTestUtils.withNewTab(AUTO_FOCUS_FILE, async browser => {
    await wait_for_mode("insert", "textarea should be focused automatically");

    await keys("<esc>:");

    await SpecialPowers.spawn(browser, [], async () => {
      await ContentTaskUtils.waitForCondition(
        () => parseInt(content.document.getElementById("p-1")!.textContent!) >= 5,
        "the page should be focusing and unfocusing elements multiple times",
      );
    });

    is(
      glide.ctx.mode,
      "command",
      "we should still be in command mode because the mode is determined from the focused element in the browser UI",
    );
  });
});

/**
 * Moves focus out of the given tab while its page is too busy to notice, so the page's `blur` event is
 * only fired once the newly focused element has already updated the mode.
 */
async function move_focus_with_late_blur(tab: BrowserTab, move_focus: () => void) {
  await focus_input(tab);
  await wait_for_mode("insert");

  // block the page from a timer so that this resolves *before* the page is blocked
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    content.window.setTimeout(() => {
      const end = Date.now() + 300;
      while (Date.now() < end) {}
    }, 0);
  });
  await sleep_frames(2);
  move_focus();

  // messages from a page are received in order, so the `blur` must've been handled once it replies to this
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {});
  await sleep_frames(2);
}

async function focus_input(tab: BrowserTab) {
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    (content.document.getElementById("input-1") as HTMLInputElement).focus();
  });
}

add_task(async function test_late_blur__address_bar() {
  await reload_config(function _() {});

  using tab = await GlideTestUtils.new_tab(FILE);

  await move_focus_with_late_blur(tab, () => gURLBar.focus());
  is(glide.ctx.mode, "insert", "a late blur from the page should not exit insert mode in the address bar");
});

add_task(async function test_late_blur__other_tab() {
  await reload_config(function _() {});

  using other_tab = await GlideTestUtils.new_tab(OTHER_FILE);
  await focus_input(other_tab);
  using tab = await GlideTestUtils.new_tab(FILE);

  await move_focus_with_late_blur(tab, () => (gBrowser.selectedTab = other_tab));
  is(glide.ctx.mode, "insert", "a late blur from the previous tab should not exit insert mode in the current one");
});

add_task(async function test_late_blur__split_view() {
  await reload_config(function _() {});

  using other_tab = await GlideTestUtils.new_tab(OTHER_FILE);
  await focus_input(other_tab);
  using tab = await GlideTestUtils.new_tab(FILE);
  gBrowser.addTabSplitView([other_tab, tab]);

  await move_focus_with_late_blur(tab, () => other_tab.linkedBrowser.focus());
  is(glide.ctx.mode, "insert", "a late blur from one side of a split view should not exit insert mode in the other");
});

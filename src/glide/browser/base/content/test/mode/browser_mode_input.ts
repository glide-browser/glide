// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

declare var content: TestContent;
declare var document: Document;

const FILE = "http://mochi.test:8888/browser/glide/browser/base/content/test/mode/input_test.html";

add_task(async function test_focus_input_element_activates_insert_mode() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await SpecialPowers.spawn(browser, [], async () => {
      content.document.getElementById<HTMLInputElement>("input-1")!.focus();
    });

    await wait_for_mode("insert");

    await keys("abcr");

    const inputContent = await SpecialPowers.spawn(
      browser,
      [],
      async () => content.document.getElementById<HTMLInputElement>("input-1")!.value,
    );

    is(inputContent, "abcr", "key presses should be entered into the input element");
  });
});

add_task(async function test_focus_input_element_while_in_insert_mode() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await SpecialPowers.spawn(browser, [], async () => {
      content.document.getElementById<HTMLInputElement>("input-1")!.focus();
      content.document.getElementById("input-2")!.focus();
    });

    await wait_for_mode("insert");

    await keys("abcr");

    const inputContent = await SpecialPowers.spawn(browser, [], async () => {
      await new Promise(r => content.window.requestAnimationFrame(r));
      return content.document.getElementById<HTMLInputElement>("input-2")!
        .value;
    });

    is(inputContent, "abcr", "key presses should be entered into the input-2 element");
  });
});

add_task(async function test_about_settings_search() {
  await BrowserTestUtils.withNewTab("about:settings", async browser => {
    // search should be focused by default
    await wait_for_mode("insert");

    await keys("rabc");

    const inputContent = await SpecialPowers.spawn(
      browser,
      [],
      async () => content.document.getElementById<HTMLInputElement>("searchInput")!.value,
    );

    is(inputContent, "rabc", "key presses should be entered into the search element");
  });
});

add_task(async function test_shadow_dom() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await SpecialPowers.spawn(browser, [], async () =>
      (
        content.document
          .getElementById("shadow-host")!
          .shadowRoot!.getElementById("shadow-input")! as HTMLElement
      ).focus());

    // search should be focused after clicking on an input in a shadow dom
    await wait_for_mode("insert");

    await keys("rabc");

    const inputContent = await SpecialPowers.spawn(browser, [], async () => {
      await new Promise(r => content.window.requestAnimationFrame(r));
      return (
        content.document
          .getElementById("shadow-host")!
          .shadowRoot!.getElementById("shadow-input")! as HTMLInputElement
      ).value;
    });

    is(inputContent, "rabc", "key presses should be entered into the search element");
  });
});

add_task(async function test_direct_click_nested_shadow_dom() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await SpecialPowers.spawn(browser, [], async () =>
      (
        content.document
          .getElementById("shadow-host")!
          .shadowRoot!.getElementById("shadow-host-2")!
          .shadowRoot!.getElementById("shadow-input-2")! as HTMLElement
      ).focus());

    // search should be focused after clicking on an input in a shadow dom
    await wait_for_mode("insert");

    await keys("rabc");

    const inputContent = await SpecialPowers.spawn(browser, [], async () => {
      await new Promise(r => content.window.requestAnimationFrame(r));
      return (
        content.document
          .getElementById("shadow-host")!
          .shadowRoot!.getElementById("shadow-host-2")!
          .shadowRoot!.getElementById("shadow-input-2")! as HTMLInputElement
      ).value;
    });

    is(inputContent, "rabc", "key presses should be entered into the search element");
  });
});

add_task(async function test_date_input_stays_in_insert_mode_between_segments() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await SpecialPowers.spawn(browser, [], async () => {
      content.document.getElementById("date-input")!.focus();
    });
    await wait_for_mode("insert");

    // each segment moves the focus to the next one once it's filled in, the day and the month
    // are the same as their order depends on the locale
    for (const key of "01012003") {
      await keys(key);
      await sleep_frames(5);
      is(GlideBrowser.state.mode, "insert", `should still be in insert mode after typing ${key}`);
    }

    const value = await SpecialPowers.spawn(
      browser,
      [],
      async () => content.document.getElementById<HTMLInputElement>("date-input")!.value,
    );
    is(value, "2003-01-01", "every key press, including zeroes, should be entered into the date input");

    await SpecialPowers.spawn(browser, [], async () => {
      content.document.getElementById("date-input")!.blur();
    });
    await wait_for_mode("normal", "leaving the date input should exit insert mode");
  });
});

add_task(async function test_time_inputs_activate_insert_mode() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    for (const id of ["time-input", "datetime-local-input"]) {
      await SpecialPowers.spawn(browser, [id], async id => {
        content.document.getElementById(id)!.focus();
      });
      await sleep_frames(5);
      is(GlideBrowser.state.mode, "insert", `focusing ${id} should enter insert mode`);

      await keys("0101");
      await sleep_frames(5);
      is(GlideBrowser.state.mode, "insert", `should still be in insert mode after typing in ${id}`);

      await SpecialPowers.spawn(browser, [id], async id => {
        content.document.getElementById(id)!.blur();
      });
      await wait_for_mode("normal");
    }
  });
});

add_task(async function test_focus_contenteditable_div_textbox_role() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await SpecialPowers.spawn(browser, [], async () =>
      content.document
        .getElementById("contenteditable-div-with-role-textbox")!
        .focus());

    await wait_for_mode("insert");

    await keys("rabc");

    const inputContent = await SpecialPowers.spawn(browser, [], async () => {
      await new Promise(r => content.window.requestAnimationFrame(r));
      return content.document
        .getElementById("contenteditable-div-with-role-textbox")!
        .children.item(0)!.textContent!;
    });

    is(inputContent.trim().slice(0, 4), "rabc", "key presses should be entered into the contenteditable div element");
  });
});

add_task(async function test_focus_input_element_in_ignore_mode() {
  await BrowserTestUtils.withNewTab(FILE, async browser => {
    await keys("<S-Esc>");
    is(GlideBrowser.state.mode, "ignore");

    await SpecialPowers.spawn(browser, [], async () => {
      content.document.getElementById("input-1")!.focus();
    });
    await sleep_frames(5);
    is(GlideBrowser.state.mode, "ignore", "mode should still be `ignore` even after focusing an element");
    await keys("<S-Esc>");
  });
});

add_task(async function test_toolbar_removed() {
  // emulate user customised toolbar and removed the element
  const original_button = document!.getElementById("glide-toolbar-mode-button");
  original_button!.remove();

  // test that these don't error
  await keys("<S-Esc>");
  is(GlideBrowser.state.mode, "ignore");
  await keys("<S-Esc>");
  is(GlideBrowser.state.mode, "normal");

  // Restore the button for other tests
  document!.body!.appendChild(original_button!);
});

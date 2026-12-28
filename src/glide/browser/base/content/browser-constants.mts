/* -*- indent-tabs-mode: nil; js-indent-level: 2 -*-
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export const GLIDE_COMMANDLINE_INPUT_ANONID = "glide-commandline-input";

// note: this URI doesn't actually exist but defining it like this
//       means that devtools can resolve stack traces and show the
//       config contents
export const CONFIG_URI = "chrome://glide/config/glide.ts";

// values of the `glide.caret.style` pref
//
// must correspond exactly with `src/glide/cpp/Glide.h::GlideCaretStyle`
export const CARET_STYLE = { block: 0, underline: 1, line: 2 } as const;

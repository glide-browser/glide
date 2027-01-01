// -*- indent-tabs-mode: nil; js-indent-level: 2 -*-
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import type { ContentExcmd, GlideOperator } from "../base/content/browser-excmds-registry.mts";
import type { State, StateChangeListener, StateChangeMeta } from "../base/content/browser.mjs";
import type { GlideFunctionIPC } from "../base/content/utils/ipc.mts";
import type { ChildMessages, ChildQueries } from "./GlideHandlerChild.sys.mjs";

const { assert_never } = ChromeUtils.importESModule("chrome://glide/content/utils/guards.mjs");

export interface ParentMessages {
  "Glide::StateUpdate": {
    state: State;
    meta?: StateChangeMeta;

    /**
     * Whether automatic mode switching is disabled for `state.mode`.
     */
    switch_mode_disabled: boolean;
  };

  /**
   * Trigger manual registration of user gesture activation.
   *
   * This is useful for our key mappings, as we `.preventDefault()`,
   * the normal Firefox code that would notify the document that a user
   * gesture happened is not invoked, so we have to do it ourselves.
   *
   * This affects methods like `navigator.clipboard.writeText()` which
   * can only be called shortly after some user input.
   */
  "Glide::RegisterUserActivation": null;

  "Glide::ExecuteContentCommand": {
    command: ContentExcmd;
    args: string;
    operator: GlideOperator | null;
    sequence: string[];
    count: number;
  };
  "Glide::FindChar": {
    find_type: "f" | "F" | "t" | "T";
    character: string;
    operator: GlideOperator;
    count: number;
  };
  "Glide::KeyMappingExecution": {
    sequence: string[];
    mode: GlideMode;
  };
  "Glide::KeyMappingPartial": {
    mode: GlideMode;
    key: string;
  };
  "Glide::SelectionCollapse": {};
  "Glide::KeyMappingCancel": { mode: GlideMode };
  "Glide::ReplaceChar": { character: string };
  "Glide::BlurActiveElement": null;
  "Glide::ExecuteHint": { id: number };
  "Glide::Hint": {
    location: glide.HintLocation;
    auto_activate: boolean | "always";
    browser_ui_rect: DOMRectReadOnly;
    selector?: string;
    include?: string;
    editable_only?: boolean;
    include_click_listeners?: boolean;
    debug?: boolean;
    action?:
      | "click"
      | "newtab-click"
      | GlideFunctionIPC<(target: HTMLElement) => Promise<void>>
      | null;
  };
  "Glide::Move": { direction: "left" | "right" | "up" | "down" | "endline"; count?: number };
  "Glide::Scroll": { to: "half_page_up" | "half_page_down" | "page_up" | "page_down" | "top" | "bottom" };
  "Glide::Debug": null;
}

export interface ParentQueries {
  "Glide::Query::CopySelection": {
    props: {};
    result: undefined;
  };
  "Glide::Query::IsEditing": {
    props: {};
    result: boolean;
  };
  "Glide::Query::ExecuteHintAction": {
    props: {
      id: number;
      action: GlideFunctionIPC<(target: HTMLElement) => unknown | Promise<unknown>>;
    };
    result: unknown;
  };
  "Glide::Query::InvokeOnAllHints": {
    props: {
      callback: GlideFunctionIPC<(element: HTMLElement, index: number) => unknown | Promise<unknown>>;
    };
    result: unknown[];
  };
}

export class GlideHandlerParent extends JSWindowActorParent<
  ParentMessages,
  ParentQueries
> {
  #log: ConsoleInstance = null as any;
  #state_change_listener: StateChangeListener = null as any;

  actorCreated() {
    this.#log = console.createInstance({ prefix: "Glide[Parent]", maxLogLevelPref: "glide.logging.loglevel" });
    this.#state_change_listener = this.on_state_change.bind(this);

    const glide_browser = this.glide_browser;
    if (glide_browser) {
      glide_browser.add_state_change_listener(this.#state_change_listener);
    }
  }

  // typed alias to `.sendAsyncMessage` as we can't type `.sendAsyncMessage`
  // directly because TS declaration merging means that TS won't report type errors
  // as it'll fallback to the default firefox method signature which is untyped.
  send_async_message: <MessageName extends keyof ParentMessages>(
    messageName: MessageName,
    obj?: ParentMessages[MessageName] | undefined,
    transferables?: any,
  ) => void = this.sendAsyncMessage;
  send_query: <QueryName extends keyof ParentQueries>(
    messageName: QueryName,
    obj?: ParentQueries[QueryName]["props"] | undefined,
  ) => Promise<ParentQueries[QueryName]["result"]> = this.sendQuery;

  didDestroy() {
    const glide_browser = this.glide_browser;
    if (glide_browser) {
      glide_browser.remove_state_change_listener(this.#state_change_listener);
    }
  }

  get gBrowser() {
    return this.browsingContext?.topChromeWindow?.gBrowser;
  }

  get glide_browser() {
    return this.browsingContext?.topChromeWindow?.GlideBrowser;
  }

  /**
   * Whether this actor belongs to a page that isn't focused, which includes tabs that have been closed.
   */
  #is_unfocused_page(): boolean {
    if (!this.browsingContext?.isContent) {
      return false;
    }

    let browser: Element | null | undefined = this.browsingContext.top.embedderElement;
    if (!browser) {
      return true;
    }

    // `<browser>`s can be nested, e.g. extension sidebars, so check each one up to the top-level window
    while (browser) {
      const document: Document = browser.ownerDocument!;
      if (document.activeElement !== browser) {
        return true;
      }
      browser = document.defaultView?.browsingContext?.embedderElement;
    }
    return false;
  }

  get glide_hints() {
    return this.browsingContext?.topChromeWindow?.GlideHints;
  }

  get glide_excmds() {
    return this.browsingContext?.topChromeWindow?.GlideExcmds;
  }

  on_state_change(state: State, _old_state: State, meta?: StateChangeMeta) {
    // sanity check in case this callback is invoked
    // when we no longer have a browser context as attempting
    // to send a message will result in an error.
    //
    // note that this *should* never happen, as we remove our callback
    // in the `didDestroy()` method above.
    if (!this.has_been_destroyed()) {
      this.send_async_message("Glide::StateUpdate", {
        state,
        meta,
        switch_mode_disabled: this.glide_browser?.is_mode_switching_disabled() ?? false,
      });
    }
  }

  has_been_destroyed() {
    try {
      return !this.browsingContext;
    } catch {
      return true;
    }
  }

  async receiveMessage(
    message: ActorReceiveMessage<ChildMessages, ChildQueries>,
  ) {
    this.#log.debug("receiveMessage", message.name);

    switch (message.name) {
      case "Glide::ChangeMode": {
        const glide_browser = this.glide_browser;
        if (!glide_browser) {
          return;
        }

        if (!message.data.force && (glide_browser.is_mode_switching_disabled() || this.#is_unfocused_page())) {
          // the content process can request to switch modes on focus/blur events, which we do not want
          // to *actually* apply if `glide.o.switch_mode_on_focus === false`, so to prevent having to make
          // sure that state in the child is correct, we just allow optional mode change requests.
          //
          // one known case where this can happen is when a tab is first created and some event happens that
          // causes the content process to try to change modes, e.g. focusing an <input>, *before* it's gotten
          // it's own `state` filled in, so it doesn't know that we're in `ignore` mode and thus that the mode
          // shouldn't actually be changed.
          //
          // these requests can also arrive late, e.g. the `blur` from an <input> after focus has already moved to
          // the address bar, which would put us in `normal` mode while typing. so we ignore pages that aren't focused,
          // the browser UI also sees focus entering / leaving a page and changes the mode itself.
          //
          // we also send a state update message back to the content process to make sure its state is up to date.
          this.send_async_message("Glide::StateUpdate", {
            state: glide_browser.state,
            switch_mode_disabled: glide_browser.is_mode_switching_disabled(),
          });
          return;
        }

        if (message.data.mode === "command" && !message.data.force) {
          // `command` mode is owned by the commandline widget, which switches to it itself when
          // it is shown (and it closes itself on `focusout`, so its input can only ever gain focus
          // through `show()`). a non-forced request to enter it can therefore only come from the
          // chrome actor observing that `focusin`, which is redundant at best and harmful when the
          // message is delivered late: after `close()` reset the mode to `normal` (leaving us stuck in
          // `command` mode with no commandline) or after a `mode_change normal` mapping was executed
          // while the commandline was still open (undoing the user's explicit mode change).
          this.#log.debug("ignoring redundant request to enter command mode", message.data);
          return;
        }

        this.#log.debug("changing mode", message.data);
        glide_browser._change_mode(message.data.mode);
        break;
      }

      case "Glide::RecordRepeatableCommand": {
        this.glide_excmds!.add_to_command_history({ type: "content-cmd", props: message.data });
        break;
      }

      case "Glide::ResolvedHints": {
        if (this.glide_browser?.state.mode !== "hint") {
          // if we're no longer in hint mode, then we shouldn't
          // do anything with the hints we resolved.
          //
          // this can happen if you start and exit hint mode frequently.
          return;
        }

        await this.glide_hints!.show_hints(
          message.data.hints,
          message.data.location,
          this.gBrowser?.$hints_action ?? "click",
          this.gBrowser?.$hints_pick,
          message.data.auto_activate,
        );
        break;
      }

      case "Glide::HideHints": {
        this.glide_hints?.hide_hints();
        break;
      }

      default:
        throw assert_never(message);
    }

    return undefined;
  }
}

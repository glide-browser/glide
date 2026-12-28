{% meta title="Web extensions API" description="Call the web extensions browser API directly from your Glide config, and where it differs from the standard API." /%}

# Extensions

Glide lets you access the [web extensions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Browser_support_for_JavaScript_APIs) `browser` API directly in the [config](config.md) file.

For example, you could define a [key mapping](keys.md) to update the UI theme:

```typescript
glide.keymaps.set("normal", "<leader>a", async () => {
  await browser.theme.update({
    colors: { frame: "#50abd3" },
  });
});
```

## Differences

While the `browser` object Glide provides is _mostly_ compatible with the [standard](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Browser_support_for_JavaScript_APIs) API, there
are some differences:

- all method calls return a `ts:Promise<T>`.
- some APIs are not supported, e.g. `browser.runtime.connect()` and any other `Port` API.

## Availability

The `browser` API also works on pages that standard web extensions cannot access, such as `addons.mozilla.org`. However, scripts cannot be injected into internal pages such as `about:config`, e.g. with `browser.scripting.executeScript()`.

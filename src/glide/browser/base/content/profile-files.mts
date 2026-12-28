// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

/**
 * Defines the JSON files that we store under `$profile/.glide/`.
 *
 * note: this must ***not*** be imported with `global: "current"`, so that there is only one instance of each
 *       file for the whole process instead of one for each window. A `JSONFile` registers a shutdown blocker,
 *       so an instance created by a window would never be freed, and neither would the window. Separate
 *       instances would also overwrite each other's changes.
 */

const { JSONFile } = ChromeUtils.importESModule("resource://gre/modules/JSONFile.sys.mjs");

type ResolvedAddonCache = {
  addons: Record<string, { id: string }>;
};

let resolved_addons_cache_file: TypedJSONFile<ResolvedAddonCache> | undefined;

/**
 * Stores a `Record<XPI URL, AddonData>`, so that we can cache XPI URL -> id lookups, and avoid
 * fetching XPI URLs unless we really need to.
 */
export function get_resolved_addons_cache_file(): TypedJSONFile<ResolvedAddonCache> {
  return resolved_addons_cache_file ??= new JSONFile({
    path: PathUtils.join(PathUtils.profileDir, ".glide", "addons.json"),
    dataPostProcessor: (data): ResolvedAddonCache => !data.addons ? { ...data, addons: {} } : data,
  }) as TypedJSONFile<ResolvedAddonCache>;
}

let versions_file: TypedJSONFile<Record<string, boolean>> | undefined;

/**
 * Stores every Glide version that has been used with the current profile.
 */
export function get_versions_file(): TypedJSONFile<Record<string, boolean>> {
  return versions_file ??= new JSONFile({
    path: PathUtils.join(PathUtils.profileDir, ".glide", "versions.json"),
    dataPostProcessor: (data) => data ? data : {},
  }) as TypedJSONFile<Record<string, boolean>>;
}

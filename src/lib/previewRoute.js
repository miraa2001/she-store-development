// Rollback switch: explicit links keep working in either release mode.
export const REDESIGN_DEFAULT = true;

function preference(search) {
  const params = new URLSearchParams(search);
  return ["legacy", "redesign", "workspace"].find(key => params.get(key) === "1");
}

export function previewEnabled(search) {
  const mode = preference(search);
  return mode ? mode === "redesign" : REDESIGN_DEFAULT;
}

export function previewRoute(target, search) {
  const mode = preference(search);
  if (!mode || !/^#?\/(?!\/)/.test(target)) return target;
  const separator = target.indexOf("?");
  if (separator < 0) return target + "?" + mode + "=1";
  const query = new URLSearchParams(target.slice(separator + 1));
  if (preference(query) === mode) return target;
  for (const key of ["legacy", "redesign", "workspace"]) query.delete(key);
  query.set(mode, "1");
  return target.slice(0,separator) + "?" + query;
}

// Canonicalize external Pages links once, before HashRouter reads the route.
export function normalizeInterfaceUrl() {
  const url = new URL(window.location.href);
  if (!preference(url.search)) return;
  const route = url.hash || "#/";
  if (!/^#\/(?!\/)/.test(route)) return;
  if (!preference(hashSearch())) url.hash = previewRoute(route, url.search);
  for (const key of ["legacy", "redesign", "workspace"]) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url);
}

export const hashSearch = () => window.location.hash.split("?").slice(1).join("?");

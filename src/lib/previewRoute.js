export function previewEnabled(search) {
  return new URLSearchParams(search).get("redesign") === "1";
}

export function previewRoute(target, search) {
  if (!previewEnabled(search) || !/^#?\/(?!\/)/.test(target)) return target;
  const separator = target.indexOf("?");
  if (separator < 0) return target + "?redesign=1";
  const query = new URLSearchParams(target.slice(separator + 1));
  if (previewEnabled(query)) return target;
  query.set("redesign", "1");
  return target.slice(0,separator) + "?" + query;
}

export const hashSearch = () => window.location.hash.split("?").slice(1).join("?");

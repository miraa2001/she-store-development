import test from "node:test";
import assert from "node:assert/strict";
import { previewEnabled, previewRoute, normalizeInterfaceUrl } from "../src/lib/previewRoute.js";

test("normal routes use the new UI without rewriting links", () => {
  assert.equal(previewEnabled(""), true);
  assert.equal(previewRoute("#/orders?tab=customers", ""), "#/orders?tab=customers");
  assert.equal(previewEnabled("?legacy=1&redesign=1"), false);
  assert.equal(previewEnabled("?workspace=1"), false);
  assert.equal(previewEnabled("?workspace=1&redesign=1"), true);
});

test("explicit interface survives login next, role redirects and nested navigation", () => {
  for (const flag of ["legacy=1","redesign=1","workspace=1"]) {
    const route = "/finance?view=timeline&" + flag;
    const login = previewRoute("/login?next=" + encodeURIComponent(route), "?" + flag);
    const query = new URLSearchParams(login.split("?")[1]);
    assert.equal(previewRoute(query.get("next"),query),route);
    assert.equal(previewRoute("#/pickuppoint",query),"#/pickuppoint?"+flag);
    assert.equal(previewRoute("#/orders?tab=customers",query),"#/orders?tab=customers&"+flag);
    assert.equal(previewRoute("https://example.com/",query),"https://example.com/");
    assert.equal(previewRoute("//example.com",query),"//example.com");
  }
});

test("Pages pre-hash preference is applied once; route-specific flags take priority", () => {
  const check = (route,expected) => {
    let url = new URL("https://example.test/store/"+route);
    globalThis.window = {location:url,history:{replaceState(_,__,next){url.href=next.href;}}};
    try {
      normalizeInterfaceUrl();
      normalizeInterfaceUrl();
      assert.equal(url.search+url.hash,expected);
    } finally { delete globalThis.window; }
  };
  check("?legacy=1","#/?legacy=1");
  check("?a=2&legacy=1#/orders?tab=instant","?a=2#/orders?tab=instant&legacy=1");
  check("?legacy=1#/login?redesign=1","#/login?redesign=1");
  check("?redesign=1#/login?legacy=1","#/login?legacy=1");
});

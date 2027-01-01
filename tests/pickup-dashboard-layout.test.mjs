import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("Only Rahaf and the new location staff can open the pickup point", async () => {
  const source = await readFile(new URL("../src/pages/PickupPointPage.jsx", import.meta.url), "utf8");
  const start = source.indexOf('  const isRahaf = profile.role === "rahaf";');
  const end = source.indexOf("  const sidebarLinks", start);
  const policy = source.slice(start, end);
  for (const [role, location, access, details] of [
    ["rahaf", "nablus", false, false],
    ["rahaf", "tulkarmgher", true, true],
    ["reem", "nablus", false, false],
    ["reem", "tulkarmgher", false, false],
    ["nablus", "nablus", false, false],
    ["tulkarmgher", "tulkarmgher", true, false],
    ["rawand", "nablus", false, false],
  ]) {
    const result = vm.runInNewContext(`${policy}; ({canAccess, showManagerDetails, isRahaf})`, {
      profile: { role }, locationId:location, pickupLocation: { id: "tulkarmgher", role: "tulkarmgher" }, showAllOrdersMode: false,
    });
    assert.equal(result.canAccess, access, `${role} at ${location}: access`);
    assert.equal(result.showManagerDetails, details, `${role} at ${location}: details`);
    assert.equal(result.isRahaf, role === "rahaf");
  }
  assert.match(source, /\{canAccess \? \(\s*<div className="pickuppoint-global-summary">/);
  assert.equal((source.match(/\{showManagerDetails \? <td>\{formatDateTime\(purchase\.picked_up_at\)\}/g) || []).length, 2);
  assert.match(source, /colSpan=\{isRahaf \? 8 : showManagerDetails \? 6 : 5\}/);
  assert.equal((source.match(/<th className="pickup-receipt-log-cell">مؤكد عبر<\/th>/g) || []).length, 2);
  for (const handler of ["collectPaymentRows", "collectAllOrders", "startEditPaid", "savePaidPrice", "openTransferDialog", "transferPickupLocation"]) {
    assert.match(source, new RegExp(`function ${handler}\\([^)]*\\) \\{\\s*if \\(!isRahaf`));
  }
});

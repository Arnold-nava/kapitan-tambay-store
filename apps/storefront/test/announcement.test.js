import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMessage, safeLink } from "../src/features/storefront/announcement.js";

test("announcement text becomes safe HTML with bold and bullets", () => {
  assert.equal(
    formatMessage("**New** update\n• one\n- **two**\n\n<img src=x onerror=alert(1)>"),
    "<p><strong>New</strong> update</p><ul><li>one</li><li><strong>two</strong></li></ul>" +
      "<p>&lt;img src=x onerror=alert(1)&gt;</p>"
  );
});

test("the button only links to web pages or places in the store", () => {
  assert.equal(safeLink("javascript:alert(1)"), "");
  assert.equal(safeLink("data:text/html,hi"), "");
  assert.equal(safeLink(" #products "), "#products");
  assert.equal(safeLink("/order"), "/order");
  assert.equal(safeLink("https://discord.gg/abc"), "https://discord.gg/abc");
});

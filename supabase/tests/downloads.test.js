import assert from "node:assert/strict";
import test from "node:test";

import { downloadPath } from "../functions/_shared/downloads.ts";

const v1 = {
  id: "1d8e5b25-5e4d-4f67-9047-823dd028b7f8",
  zip_storage_path: "kapitan-stickman-skill-v1-2-0.zip",
};

test("orders made before 2.0 keep the 1.5 file, newer orders get 2.0", () => {
  assert.match(downloadPath("2026-12-24T10:00:00+00:00", v1), /^b47b8f69/);
  assert.equal(downloadPath("2026-12-26T13:52:19+00:00", v1), v1.zip_storage_path);
  assert.equal(downloadPath("2026-12-24T10:00:00+00:00", { ...v1, id: "x" }), v1.zip_storage_path);
  assert.equal(downloadPath("2026-12-24T10:00:00+00:00", null), null);
});

// Skill 2.0 is a paid upgrade: orders made before its release keep the 1.5 file.
const RELEASED_2_0 = Date.parse("2026-12-26T13:52:18Z");

const FILES_1_5: Record<string, string> = {
  "1d8e5b25-5e4d-4f67-9047-823dd028b7f8":
    "b47b8f69-91ab-4138-a2d2-e6f645fbbce1-kapitan-stickman-skill-v1.zip",
  "6e7c0194-8d87-4bd1-97e1-67c8d79cd90f":
    "269a0e0e-f353-4961-85b9-601c707591c5-kapitan-stickman-skill-v2.zip",
};

export function downloadPath(
  createdAt: string,
  product?: { id: string; zip_storage_path: string | null } | null
) {
  if (!product) return null;

  return Date.parse(createdAt) < RELEASED_2_0
    ? FILES_1_5[product.id] ?? product.zip_storage_path
    : product.zip_storage_path;
}

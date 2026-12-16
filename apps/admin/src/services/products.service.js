import { supabase } from "../config/supabase.js";

const PRODUCT_BUCKET = "product-images";
const SAMPLE_BUCKET = "product-samples";

export async function getProducts() {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("display_order", { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function saveProduct(product, id = null) {
  const payload = {
    ...product,
    updated_at: new Date().toISOString(),
  };

  const query = id
    ? supabase.from("products").update(payload).eq("id", id).select().single()
    : supabase.from("products").insert(payload).select().single();

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function deleteProduct(id) {
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) throw error;
}

export async function uploadProductImage(file) {
  return uploadFile(PRODUCT_BUCKET, file);
}

export async function getProductSamples(productId) {
  const { data, error } = await supabase
    .from("product_samples")
    .select("*")
    .eq("product_id", productId)
    .order("display_order", { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function saveProductSample(sample, id = null) {
  const payload = {
    ...sample,
    updated_at: new Date().toISOString(),
  };

  const query = id
    ? supabase.from("product_samples").update(payload).eq("id", id).select().single()
    : supabase.from("product_samples").insert(payload).select().single();

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function deleteProductSample(id) {
  const { error } = await supabase.from("product_samples").delete().eq("id", id);
  if (error) throw error;
}

export async function uploadSampleFile(file) {
  return uploadFile(SAMPLE_BUCKET, file);
}

async function uploadFile(bucket, file) {
  if (!file) throw new Error("Please select a file.");

  const safeName = file.name
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/-+/g, "-");

  const path = `${crypto.randomUUID()}-${safeName}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || undefined,
    });

  if (error) throw error;

  return path;
}

export function getStoragePublicUrl(bucket, path) {
  if (!path) return "";

  const { data } = supabase.storage
    .from(bucket)
    .getPublicUrl(path);

  return data.publicUrl;
}
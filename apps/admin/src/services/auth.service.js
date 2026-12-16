import { supabase } from "../config/supabase.js";

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) throw error;

  if (data.user?.app_metadata?.role !== "admin") {
    await supabase.auth.signOut();
    throw new Error("Access denied. Admin account required.");
  }

  return data.user;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();

  if (error) throw error;
}

export async function getCurrentAdmin() {
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) return null;

  if (data.user.app_metadata?.role !== "admin") {
    await supabase.auth.signOut();
    return null;
  }

  return data.user;
}

export function onAuthChange(callback) {
  return supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
}
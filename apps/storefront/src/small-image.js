/** Vercel's 640px copy of a product picture: the 2 MB originals use up the Supabase bandwidth. */
export const smallImage = url =>
  // The Vite dev server has no image service.
  url && import.meta.env.PROD
    ? `/_vercel/image?url=${encodeURIComponent(url)}&w=640&q=75`
    : url;

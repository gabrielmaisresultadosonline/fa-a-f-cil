/** Only changes the origin of an already signed URL; never changes its private path or capability. */
export function desktopStorageUrl(url:string,base=import.meta.env['VITE_SUPABASE_URL']){
  if(!base)return url;
  const parsed=new URL(url);return base.replace(/\/+$/,"")+parsed.pathname+parsed.search;
}
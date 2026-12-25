/**
 * Browser settings keys and the tiny script that applies them in <head> before the
 * page paints (no white flash in dark mode). Plain module: used by the server layout
 * and by the client hooks. The script reads only our own localStorage keys.
 */
export const APPEARANCE_KEY = "decko:appearance:v1";
export const UI_MOTION_KEY = "decko:ui-motion:v1";

export const SETTINGS_BOOT_SCRIPT =
  `try{var d=document.documentElement,a=localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)});` +
  `if(a==="dark"||(a==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))d.dataset.edTheme="dark";` +
  `if(localStorage.getItem(${JSON.stringify(UI_MOTION_KEY)})==="reduced")d.dataset.uiMotion="reduced"}catch(e){}`;

import { useEffect, useState } from "react";
/**
 * Large screens: the interface is scaled with CSS `zoom` so a 2560 px wide window shows the same layout as a
 * ~1700 px one instead of a small island of content (a 1920 px window is scaled by 1.13). The script sets `--z` before first paint (inline in <head>) and
 * on resize; styles.css applies `zoom: var(--z)` to the app wrapper (.ui-zoom) and to portalled popovers and
 * dialogs (not to <html>, because floating popovers would then be positioned twice). Only fine pointers (desktop)
 * scale; phones, tablets and windows up to 1600 px keep 1. Viewport units ignore `zoom`, so layout heights use
 * `var(--vh)` (= 1vh / zoom); 3D canvases use src/components/ship/zoomSafe.ts.
 */
export const UI_SCALE_MIN_WIDTH = 1600;
export const UI_SCALE_BASE = 1700;
export const UI_SCALE_MAX = 1.6;
export function uiScaleFor(width: number, finePointer: boolean): number {
  if (!finePointer || width <= UI_SCALE_MIN_WIDTH) return 1;
  return Math.round(Math.max(1, Math.min(UI_SCALE_MAX, width / UI_SCALE_BASE)) * 100) / 100;
}
export const UI_SCALE_SCRIPT = `(function(){function f(){try{var w=innerWidth,z=1;if(matchMedia("(pointer:fine)").matches&&w>${UI_SCALE_MIN_WIDTH})z=Math.round(Math.max(1,Math.min(${UI_SCALE_MAX},w/${UI_SCALE_BASE}))*100)/100;document.documentElement.style.setProperty("--z",String(z))}catch(e){}}f();addEventListener("resize",f)})()`;

/** Current interface zoom (the --z set by UI_SCALE_SCRIPT), updated on resize. */
const readZ = () => {
  if (typeof document === "undefined") return 1;
  const z = Number(getComputedStyle(document.documentElement).getPropertyValue("--z"));
  return Number.isFinite(z) && z > 0 ? z : 1;
};
export function useUiZoom(): number {
  const [z, setZ] = useState(1);
  useEffect(() => {
    // The inline script updates --z on the same resize event; read it on the next frame.
    const on = () => requestAnimationFrame(() => setZ(readZ()));
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return z;
}
/** A canvas device-pixel-ratio range scaled by the interface zoom, so zoomed 3D stays sharp (capped at 2.5). */
export const zoomDpr = (range: [number, number], z: number): [number, number] => [Math.min(2.5, range[0] * z), Math.min(2.5, range[1] * z)];

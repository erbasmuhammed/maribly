import { useEffect, useState } from "react";

/** Tracks the `dark` class on <html> (toggled by the app shell). */
export function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement; const f = () => setDark(el.classList.contains("dark")); f();
    const mo = new MutationObserver(f); mo.observe(el, { attributes: true, attributeFilter: ["class"] }); return () => mo.disconnect();
  }, []);
  return dark;
}

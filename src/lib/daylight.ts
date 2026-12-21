// Day/night for the 3D ship scenes, from the viewer's local clock (not the site theme). A simple seasonal
// model for mid-northern latitudes: day length swings ±4 h around 12 h over the year (longest at the June
// solstice), solar noon ≈ 12:30 local, and an hour of twilight blends day into night at each end.
import { useEffect, useState } from "react";

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** 0 = night, 1 = full day, in between = dawn or dusk. */
export function daylightAt(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 1);
  const doy = Math.floor((d.getTime() - start.getTime()) / 86400e3);
  const len = 12 + 4 * Math.cos((2 * Math.PI * (doy - 172)) / 365); // hours of daylight
  const noon = 12.5, rise = noon - len / 2, set = noon + len / 2;
  const h = d.getHours() + d.getMinutes() / 60;
  // dawn: from 30 min before sunrise to 30 min after; dusk mirrored
  return Math.min(smooth((h - (rise - 0.5)) / 1), smooth(((set + 0.5) - h) / 1));
}

/** Current daylight, refreshed every minute. Starts at the real value on the client (scenes are client-only). */
export function useDaylight(): number {
  const [day, setDay] = useState(() => (typeof window === "undefined" ? 1 : daylightAt(new Date())));
  useEffect(() => {
    const tick = () => setDay(daylightAt(new Date()));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  return day;
}

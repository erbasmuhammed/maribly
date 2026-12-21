import { expect,it } from "vitest";
import { systemWords, previousCases, readingMinutes } from "./readerLinks";
it("links mapped names and acronyms without rewriting the text",()=>{
  const text="AIS Interface and GNSS/GPS. AISnet, ECDIS, GPS.";
  const parts=systemWords(text,[{id:"a",name:"AIS Interface"},{id:"b",name:"GNSS / GPS Receiver"}]);
  expect(parts.map(p=>p.text).join("")).toBe(text);
  expect(parts.filter(p=>p.id).map(p=>p.id)).toEqual(["a","b","b","b"]);
});
it("only shows prior incidents in the matching category",()=>{
  const past=previousCases("GNSS interference and GPS spoofing","2026-12-15",false);
  expect(past.length).toBeGreaterThan(0);
  expect(past.every(i=>i.type==="gnss")).toBe(true);
  expect(previousCases("GNSS interference","2010-01-01",false)).toEqual([]);
  expect(previousCases("New product","2026-12-15",false)).toEqual([]);
});
it("estimates only the available text",()=>{
  expect(readingMinutes("one ".repeat(211))).toBe(2);
});

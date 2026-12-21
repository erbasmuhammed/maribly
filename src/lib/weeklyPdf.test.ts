import {it,expect} from "vitest";
import {packagePdf} from "./weeklyPdf";
it("addresses all PDF objects by byte offset, including binary image bytes",()=>{
  const bytes=packagePdf(new Uint8Array([0xff,0xd8,0x0a,0xff,0xd9]),1785,2526);
  const pdf=String.fromCharCode(...new Uint8Array(bytes));
  const offset=Number(pdf.split("startxref\n")[1]!.split("\n")[0]);
  expect(pdf.slice(offset,offset+4)).toBe("xref");
  const entries=pdf.slice(offset).split("\n").slice(3,8);
  entries.forEach((v,i)=>expect(pdf.slice(parseInt(v,10))).toMatch(new RegExp("^"+(i+1)+" 0 obj")));
});
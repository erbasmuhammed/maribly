import {describe, expect, it} from "vitest";
import {svgString} from "./exportChart";

function sample(markup:string) {
  const box=document.createElement("div");
  box.innerHTML='<svg class="dark" viewBox="0 0 720 440">'+markup+'</svg>';
  const svg=box.querySelector("svg")!;
  const before=svg.outerHTML;
  const {xml,width,height}=svgString(svg);
  expect(svg.outerHTML).toBe(before);
  expect([width,height]).toEqual([720,440]);
  expect(xml).not.toMatch(/var\(|oklch\(|style=|class=/);
  const doc=new DOMParser().parseFromString(xml,"image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  expect(doc.querySelector("rect")?.getAttribute("fill")).toBe("#ffffff");
  return doc;
}

describe("standalone chart colours",()=>{
  it("keeps cell state and hatching without inheriting a dark theme",()=>{
    const svg=sample(`<defs><pattern id="cov-hatch"><line stroke="var(--foreground)"/></pattern></defs>
      <rect data-cell="gap" style="fill:var(--warning)" fill-opacity="0.5"/>
      <rect fill="url(#cov-hatch)"/><text style="fill:var(--foreground)" fill-opacity="0.75">T001</text>`);
    expect(svg.querySelector("rect[fill-opacity]")?.getAttribute("fill")).toBe("#ffc67d");
    expect(svg.querySelector("rect[fill='url(#cov-hatch)']")).toBeTruthy();
    expect(svg.querySelector("text")?.getAttribute("fill")).toBe("#112c42");
    expect(svg.querySelector("text")?.getAttribute("fill-opacity")).toBe("1");
  });
  it("separates crowded labels without changing the coordinates of the points",()=>{
    const svg=sample([1,2,3,4,5].map(i=>
      `<g><circle cx="${450+i}" cy="300" r="8" data-layer="Layer 1"/><text x="452" y="289">1.2.${i}</text></g>`
    ).join(""));
    const labels=Array.from(svg.querySelectorAll("text"),t=>[Number(t.getAttribute("x")),Number(t.getAttribute("y"))] as const);
    expect(labels).toHaveLength(5);
    labels.forEach(([x,y],i)=>{
      for(const [a,b] of labels.slice(i+1)) expect(Math.abs(a-x)>=35||Math.abs(b-y)>=14).toBe(true);
    });
    expect(Array.from(svg.querySelectorAll("circle"),c=>Number(c.getAttribute("cx")))).toEqual([451,452,453,454,455]);
    expect(svg.querySelector("line")).toBeTruthy();
  });
  it("keeps layer colours distinct and priority labels opaque",()=>{
    const svg=sample(`<circle data-layer="Layer 1" style="fill:var(--layer-1)"/>
      <circle data-layer="Layer 2"/><circle data-layer="Layer 3"/>
      <text class="fill-destructive font-semibold" opacity=".85">Act now</text>`);
    const fills=Array.from(svg.querySelectorAll("circle"),c=>c.getAttribute("fill"));
    expect(new Set(fills).size).toBe(3);
    expect(svg.querySelector("text")?.getAttribute("opacity")).toBe("1");
    expect(svg.querySelector("text")?.getAttribute("font-weight")).toBe("bold");
  });
});

import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ArticleSource, LinkedSystems, SourcePassages } from "./NewsSections";
import { dependencyTree, sourceSpans } from "@/lib/newsReading";

vi.mock("@tanstack/react-router",()=>({Link:({children}:{children:string})=><a>{children}</a>}));
const path=(...ids:string[])=>({component_id:ids.at(-1)!,from_component_id:ids[0]!,depth:ids.length-1,path:ids});
const paths=[path("GPS","Navigation"),path("GPS","Navigation","Steering"),path("GPS","Navigation","Engine")];

describe("article reading order",()=>{
  it("shows paths on arrival, sharing the trunk and keeping the overlay independent",()=>{
    const toggle=vi.fn();
    const {container}=render(<LinkedSystems paths={paths} name={x=>x} showing={true} onToggle={toggle}/>);
    expect(container.querySelector("details")).toBeNull();
    expect(screen.getAllByText("GPS")).toHaveLength(1);
    expect(screen.getAllByText("Navigation")).toHaveLength(1);
    expect(screen.getByText("Steering")).toBeVisible();
    fireEvent.click(screen.getByRole("button",{name:"Hide links on ship"}));
    expect(toggle).toHaveBeenCalledOnce();
    expect(screen.getByText("Engine")).toBeVisible();
  });
  it("keeps downstream review controls available when paths share a prefix",()=>{
    render(<LinkedSystems paths={paths} name={x=>x} showing={false}
      review={id=><button>{`Review ${id}`}</button>}/>);
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(screen.getByText("Review Navigation")).toBeVisible();
    expect(screen.queryByText("Review GPS")).toBeNull();
  });
  it("provides an analysis anchor for each overlapping quote in source order",()=>{
    const parts=sourceSpans("GPS signal lost.",["signal lost.","GPS signal","unknown"]);
    const {container}=render(<SourcePassages parts={parts} active={0} prefix="ev-"/>);
    expect([...container.querySelectorAll(".news-anchor")].map(node=>node.id)).toEqual(["ev-1","ev-0"]);
    expect([...container.querySelectorAll(".is-selected")].map(node=>node.textContent).join("")).toBe("signal lost.");
  });
  it("keeps independent roots and ignores duplicate paths",()=>{
    const tree=dependencyTree([...paths,...paths,path("Radar","Navigation","Engine")]);
    expect(tree.map(x=>x.id)).toEqual(["GPS","Radar"]);
    expect(tree[0]!.children[0]!.children.map(x=>x.id)).toEqual(["Steering","Engine"]);
    expect(tree[1]!.children[0]!.children[0]!.id).toBe("Engine");
  });
  it("shows the publisher’s text with original punctuation and anchored overlapping quotes",()=>{
    const content="What’s new: A receiver lost its signal. Why it matters: Reports arrived late.";
    const evidences=["A receiver lost its signal.","receiver lost its signal."];
    expect(sourceSpans(content,evidences).map(x=>x.value).join("")).toBe(content);
    const {container}=render(<ArticleSource content={content} depth="summary" evidences={evidences} active={1} url="https://example.org" publisher="Sample"/>);
    expect(screen.getByRole("heading",{name:"Publisher’s summary"})).toBeVisible();
    expect(container.querySelector("details")).toBeNull();
    expect(container.querySelector(".news-source-copy")?.textContent).toBe(content);
    expect(container.querySelectorAll("strong")).toHaveLength(2);
    expect(container.querySelectorAll(".news-anchor")).toHaveLength(2);
    expect(container.querySelector("mark.is-selected")).toHaveTextContent("receiver lost its signal.");
    expect(screen.getByRole("link")).toHaveAttribute("href","https://example.org");
  });
  it("distinguishes an unavailable text from a full article",()=>{
    render(<ArticleSource content="" depth="title" evidences={[]} active={null} url="https://example.org" publisher="Sample"/>);
    expect(screen.getByText("Source headline")).toBeVisible();
    expect(screen.getByText("Source text is unavailable.")).toBeVisible();
    expect(screen.queryByText("Article text")).toBeNull();
  });
});

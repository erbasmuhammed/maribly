import { afterEach, describe, expect, it, vi } from "vitest";
import { clearTitles, readTitles, readsArchive, saveTitles } from "./readerStartup";
import type { FeedCard } from "./useFeed";

const card = { item: { id: "00000000-0000-0000-0000-000000000001", title: "Headline",
  url: "https://example.test/a", summary: "private summary", user_feedback: "not_relevant" },
  source: {name: "Outlet"}, date: "2026-12-19", evidence: "private evidence" } as unknown as FeedCard;

afterEach(() => { vi.unstubAllGlobals(); });

describe("reader startup", () => {
  it("only preloads the archive on pages that read the feed", () => {
    for (const path of ["/", "/feed", "/feed/", "/news/42", "/incidents", "/scenarios"]) expect(readsArchive(path)).toBe(true);
    for (const path of ["/settings", "/kb", "/reports/new", "/contact", "/feedback"]) expect(readsArchive(path)).toBe(false);
  });

  it("stores only four public headlines for the current owner and expires them", () => {
    let stored = "";
    vi.stubGlobal("sessionStorage", {
      getItem: () => stored, setItem: (_:string, s:string) => { stored=s; }, removeItem: () => { stored=""; },
    });
    saveTitles("owner", [{...card,manual:true,item:{...card.item,title:"private report"}}, ...Array(6).fill(card)], 1000);
    expect(stored).not.toMatch(/private|feedback|https:/);
    expect(readTitles("owner", 1100)).toHaveLength(4);
    expect(readTitles("owner", 1100)[0]).toEqual({title:"Headline",source:"Outlet",date:card.date,id:card.item.id});
    expect(readTitles("other", 1100)).toEqual([]);
    expect(readTitles("", 1100)).toEqual([]);
    expect(readTitles("owner", 999)).toEqual([]);
    expect(readTitles("owner", 301000)).toEqual([]);
    clearTitles();
    expect(readTitles("owner", 1100)).toEqual([]);
  });

  it("does not depend on working tab storage", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => "bad snapshot" });
    saveTitles("owner",[card],1000);
    expect(readTitles("owner",1100)).toEqual([]);
  });
});

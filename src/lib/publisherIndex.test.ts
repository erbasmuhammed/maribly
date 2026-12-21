import { expect, it } from "vitest";
import { parsePublisherIndex } from "./publisherIndex";
it("stores publisher index titles without article text or invented dates", () => {
  const rows = parsePublisherIndex('<a href="/blog/real-research"><h2>A maritime PLC &amp; radar vulnerability</h2></a><a href="/blog/real-research">Learn More</a><a href="https://other.test/blog/story">Ignore this unrelated external article</a><article>Copyrighted full article body</article>', "https://www.nozominetworks.com/blog");
  expect(rows).toEqual([{ url:"https://www.nozominetworks.com/blog/real-research", title:"A maritime PLC & radar vulnerability", summary:"", content:"A maritime PLC & radar vulnerability", published_at:null }]);
});
it("keeps SANS limited to labelled ICS cards and ignores invalid links", () => {
  const rows = parsePublisherIndex('<a href="http://[invalid">Invalid foreign story</a><a href="/blog/general"><h3>A general security awareness article</h3><span>Security Awareness</span></a><a href="/blog/ics"><h3>Questions for critical infrastructure leaders</h3><span>Industrial Control Systems Security</span></a>', 'https://www.sans.org/blog');
  expect(rows.map(r=>r.title)).toEqual(['Questions for critical infrastructure leaders']);
  expect(rows[0]?.published_at).toBeNull();
});
it("joins HiddenLayer titles only to the same card's overlay link", () => {
  const rows = parsePublisherIndex('<div fs-readtime-instance="missing"><p fs-list-field="title">A missing link must never borrow its neighbour</p></div><div fs-readtime-instance="real"><p fs-list-field="title">Dead Drops in Public: Agent Intrusion</p><a href="/research/real"></a></div>', 'https://www.hiddenlayer.com/innovation-hub/research');
  expect(rows.map(r=>r.title)).toEqual(['Dead Drops in Public: Agent Intrusion']);
});
it("limits Claroty to individual Team82 research articles", () => {
  const rows = parsePublisherIndex('<a href="/team82/research"><h2>See all Team82 research</h2></a><a href="/team82/research/controller-bug"><h2>Unpacking vulnerabilities in OT controllers</h2></a>', 'https://www.claroty.com/team82/research');
  expect(rows.map(r=>r.url)).toEqual(['https://www.claroty.com/team82/research/controller-bug']);
});

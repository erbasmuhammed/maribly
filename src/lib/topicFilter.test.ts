import { describe, expect, it } from "vitest";
import { isIcsAdvisoryUrl, isMaritimeCyberNews, topicFilter, topicGroup, topicTerms } from "./topicFilter";

describe("topicGroup", () => {
  it("puts news sources under the maritime + cyber rule and leaves technology sources alone", () => {
    expect(topicGroup({ category: "B · Maritime", kind: "rss" })).toBe("maritime_news");
    expect(topicGroup({ category: "Maritime news", kind: "rss" })).toBe("maritime_news");
    expect(topicGroup({ category: "Government · maritime", kind: "marad" })).toBe("maritime_news");
    expect(topicGroup({ category: "E · General threat research", kind: "rss" })).toBe("security_news");
    expect(topicGroup({ category: "C · GNSS / PNT / RF", kind: "rss" })).toBe("gnss_news");
    expect(topicGroup({ category: "A · Government / CERT", kind: "rss", url: "https://www.cert.ssi.gouv.fr/avis/feed/" })).toBe("advisory_gov");
    expect(topicGroup({ category: "Government · CERT", kind: "rss", url: "https://www.cisa.gov/cybersecurity-advisories/ics-advisories.xml" })).toBeNull();
    for (const category of ["D · ICS / OT security", "F · AI / ML / autonomy", "G · Academic papers", "Vulnerabilities", "Vulnerabilities · L2/L3 stack"])
      expect(topicGroup({ category, kind: "rss" })).toBeNull();
    expect(topicGroup({ category: "GNSS / navigation warnings", kind: "nga_msi" })).toBeNull();
    expect(topicGroup({ category: "H · Ransomware claims (unverified)", kind: "ransomware_live" })).toBeNull();
  });
});

describe("topicFilter", () => {
  const sec = (t: string) => topicFilter(t, "security_news").pass;
  const mar = (t: string) => topicFilter(t, "maritime_news").pass;
  it("drops general security news without a maritime subject", () => {
    expect(sec("Queens Public Library says ransomware attack disrupted Wi-Fi, on-site computers")).toBe(false);
    expect(sec("Fake OpenAI, SpaceX events used to steal Microsoft, Google accounts")).toBe(false);
    expect(sec("AI Agents Got Root on Linux via 948 Kernel Flaws in OpenAI Research")).toBe(false);
    expect(sec("Attackers scan open ports and exposed USB ports on offshore development servers")).toBe(false);
    expect(sec("Russian state-linked hackers target iPhone, Android devices in zero-click espionage campaign")).toBe(false);
  });
  it("keeps security news about ships, ports and maritime companies", () => {
    expect(sec("Ransomware attack disrupts container terminal at the Port of Nagoya")).toBe(true);
    expect(sec("Hackers breach Maersk supplier portal")).toBe(true);
    expect(sec("GPS jamming hits ships in the Baltic")).toBe(true);
    expect(sec("Vulnerabilities in ECDIS software let attackers alter charts")).toBe(true);
  });
  it("drops maritime trade news without a cyber subject", () => {
    for (const t of ["Container rates to plummet in 2027", "Kongsberg Maritime Unveils New Logo and Tagline", "Iran Attacks IMO Over its Seafarer Safety Advocacy",
      "Finland Jails Captain and Boatswain for Intentional Anchor Dragging", "Houthi missile attack damages bulk carrier in the Red Sea",
      "Hull breach forces ferry back to port", "Port congestion jammed with containers", "Seafarer credentials: new STCW rules", "ReCAAP reports rise in maritime security incidents",
      "NAVTOR Upgrades NavFleet with Live AIS Vessel Monitoring", "Iran threatens ships going dark in Hormuz", "XOCEAN enters strategic alliance in Japan to expand use of USVs",
      "Dualog replaced Slack and Teams with the platform built for shipping", "Kpler and Airbus roll out technology to track vessels when AIS is turned off"])
      expect(mar(t), t).toBe(false);
  });
  it("keeps maritime news about cyber incidents and GNSS interference", () => {
    for (const t of ["Shipping line hit by cyberattack", "Port authority confirms data breach", "UKMTO reports GNSS interference in the Strait of Hormuz",
      "AIS spoofing places tankers inland", "Classification society issues guidance on ransomware", "Electronic warfare disrupts navigation off Port Sudan",
      "Britain urges ships to prepare for life without reliable GPS", "UK Govt Advises Shipping on GNSS-denied Ops", "I'm not planning newbuilds. Why should I care about IACS UR E26?",
      "Identity is the new perimeter at sea: an interview with Dualog CISO", "From Signal Warfare to Safe Passage: How Resilient PNT Creates Confidence"])
      expect(mar(t), t).toBe(true);
  });
  it("needs a maritime term for government advisories and both for GNSS news", () => {
    expect(topicFilter("OpenBSD security advisory (AV26-1130)", "advisory_gov").pass).toBe(false);
    expect(topicFilter("Advisory: vulnerability in Furuno ECDIS", "advisory_gov").pass).toBe(true);
    expect(topicFilter("Inductive Automation Ignition Software", "advisory_gov", true).pass).toBe(true);
    expect(topicFilter("Inductive Automation Ignition Software", "security_news", true).pass).toBe(false);
    expect(isIcsAdvisoryUrl("https://www.cisa.gov/news-events/ics-advisories/icsa-26-300-01")).toBe(true);
    expect(isIcsAdvisoryUrl("https://www.cisa.gov/news-events/cybersecurity-advisories/aa26-123a")).toBe(false);
    expect(topicFilter("GPS jamming hits almost all of NATO's eastern flank", "gnss_news").pass).toBe(false);
    expect(topicFilter("GNSS interference reshaping the Baltic signal environment", "gnss_news").pass).toBe(true);
    expect(topicFilter("AIS-GNSS fusion strengthens maritime navigation", "gnss_news").pass).toBe(false);
    for (const t of ["Highway thieves are spoofing GPS to steal millions in data center-bound cargo", "ESA funds Norwegian work on jamming and spoofing resilience", "Rohde & Schwarz Puts GNSS Resilience to the Test"])
      expect(topicFilter(t, "gnss_news").pass, t).toBe(false);
    expect(topicFilter("Russian APT28 Breaches NATO Naval Shipbuilder", "security_news").pass).toBe(true);
    expect(topicFilter("Shipping firms and ports caught in mass cyber extortion claim", "maritime_news").pass).toBe(true);
  });
  it("explains a rejection and lists the matched terms", () => {
    const v = topicFilter("Container rates to plummet", "security_news");
    expect(v.reason).toMatch(/no maritime or cyber security term/);
    expect(topicTerms("APT28 phishing hits Hapag-Lloyd").cyber).toEqual(expect.arrayContaining(["phishing", "apt28"]));
  });
});

describe("the Maritime Cyber News reader", () => {
  it("keeps shipboard security and shore-side maritime cyber incidents", () => {
    expect(isMaritimeCyberNews({ title: "Vessels report GNSS spoofing", triage_criterion: "maritime" })).toBe(true);
    expect(isMaritimeCyberNews({ title: "Ransomware disrupts bookings", summary: "The incident affected a ferry operator.", triage_criterion: "shore" })).toBe(true);
  });

  it("excludes general technology and requires both topics in the original text", () => {
    expect(isMaritimeCyberNews({ title: "Security patch for PLCs used on ships", triage_criterion: "technology" })).toBe(false);
    expect(isMaritimeCyberNews({ title: "Retailer hit by ransomware", triage_criterion: "maritime" })).toBe(false);
    expect(isMaritimeCyberNews({ title: "A new ferry enters service", triage_criterion: "maritime" })).toBe(false);
    expect(isMaritimeCyberNews({ title: "Ransomware hits a ferry operator" })).toBe(false);
  });
});

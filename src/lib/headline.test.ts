import { describe, expect, it } from "vitest";
import { headline, plainText } from "./headline";

describe("headline", () => {
  it("moves the CVE id out of an NVD title and keeps the first clause", () => {
    const h = headline("CVE-2026-118458: The shared AIS login routing selects a production-shipped test DAO and plaintext comparison for the H and V applications; an attacker can log in.");
    expect(h).toMatchObject({ cve: "CVE-2026-118458", changed: true });
    expect(h.text).toBe("Shared AIS login routing selects a production-shipped test DAO and plaintext comparison for the H and V applications");
    expect(headline("CVE-2026-69006 (GNSS firmware loader): Insufficient validation of length fields can result in kernel memory corruption.").text)
      .toBe("GNSS firmware loader: insufficient validation of length fields can result in kernel memory corruption");
  });
  it("skips the product introduction and version range NVD descriptions open with", () => {
    expect(headline("CVE-2026-55093 (TensorFlow): Tract is a tiny, no-nonsense, self-contained TensorFlow and ONNX inference toolkit. Prior to 0.21.16, a crafted model file can exhaust memory in the parser…").text)
      .toBe("TensorFlow: crafted model file can exhaust memory in the parser");
    expect(headline("CVE-2026-20728 (TensorFlow): Protection mechanism failure for some Intel Extension for TensorFlow software before version 2.15.0.…").text)
      .toBe("TensorFlow: protection mechanism failure for some Intel Extension for TensorFlow software before version 2.15.0");
    expect(headline("CVE-2026-1111: Acme Router is a home router. Its web interface").text).toBe("Acme Router is a home router");
  });
  it("splits a ransomware claim into victim and group, capitalising a lower-case name", () => {
    expect(headline("Ransomware claim (unverified): maersk — Whitearmor")).toMatchObject({ claim: { victim: "Maersk", group: "Whitearmor" } });
    expect(headline("Ransomware claim (unverified): balticshipping.lt — qilin").claim).toEqual({ victim: "balticshipping.lt", group: "qilin" });
    expect(headline("Ransomware claim (unverified): Nordic Ferries AB — akira").claim?.victim).toBe("Nordic Ferries AB");
  });
  it("puts titles written in capitals into sentence case, keeping codes", () => {
    expect(headline("NAVAREA IV 1234/26 GPS SIGNALS UNRELIABLE IN EASTERN MEDITERRANEAN").text).toBe("NAVAREA IV 1234/26 gps signals unreliable in eastern mediterranean".replace("gps", "GPS"));
  });
  it("drops a trailing publisher name of a repost, but not a real subtitle", () => {
    expect(headline("38 Killed by GPS Jamming – Defence Blog").text).toBe("38 Killed by GPS Jamming");
    expect(headline("Insurers brace for mega-claims as jamming and spoofing incidents ramp up – Seatrade Maritime News").text).toBe("Insurers brace for mega-claims as jamming and spoofing incidents ramp up");
    expect(headline("Norway PNT – a warning and a sovereign clock – FFI and NRK").text).toBe("Norway PNT – a warning and a sovereign clock");
    expect(headline("GPS jamming – what we know so far").text).toBe("GPS jamming – what we know so far");
  });
  it("leaves ordinary titles alone", () => {
    const t = "Seven Shadow Fleet Tankers Spoof AIS to Hide Novorossiysk Voyages";
    expect(headline(t)).toEqual({ text: t, changed: false });
  });
});

describe("publisher markup and titles in capitals in other scripts", () => {
  const msc = "&lt;B&gt;CIBERSEGURANÇA NO TRANSPORTE MARÍTIMO: A INFLUÊNCIA DAS MEDIDAS DA INTERNATION&lt;/b&gt;AL MARITIME ORGANIZATION (IMO) NO CIBERATAQUE À MEDITERRANEAN SHIPPING COMPANY (MSC) EM ABRIL DE 2020";
  it("removes escaped or plain markup, joining a word split by a formatting tag", () => {
    expect(plainText(msc)).toBe("CIBERSEGURANÇA NO TRANSPORTE MARÍTIMO: A INFLUÊNCIA DAS MEDIDAS DA INTERNATIONAL MARITIME ORGANIZATION (IMO) NO CIBERATAQUE À MEDITERRANEAN SHIPPING COMPANY (MSC) EM ABRIL DE 2020");
    expect(plainText("Spoofing <i>in situ</i>: H<sub>2</sub>O &amp; GNSS")).toBe("Spoofing in situ: H2O & GNSS");
    expect(plainText("<jats:title>Ship</jats:title><jats:p>Port <jats:italic>systems</jats:italic></jats:p>")).toBe("Ship Port systems");
  });
  it("sentence-cases accented capitals as whole words and keeps bracketed acronyms", () => {
    const h = headline(msc);
    expect(h.text).toBe("Cibersegurança no transporte marítimo: a influência das medidas da international maritime organization (IMO) no ciberataque à mediterranean shipping company (MSC) em abril de 2020");
    expect(h.text).not.toMatch(/[<>]/);
    expect(h.changed).toBe(true);
  });
  it("does not count markup removal alone as a changed headline", () => {
    expect(headline("<b>Maersk</b> confirms cyber attack")).toEqual({ text: "Maersk confirms cyber attack", changed: false });
  });
});

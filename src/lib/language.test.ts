import { describe, expect, it } from "vitest";
import { detectLanguage } from "./language";

describe("detectLanguage", () => {
  it("keeps English titles English, including ones with names from other languages", () => {
    for (const t of ["Maersk confirms cyber attack on a legacy system", "GPS jamming in the Baltic Sea disrupts ferry traffic", "CMA CGM hit by ransomware", "Port of Rotterdam and Porto de Santos sign data deal", "CVE-2026-1234: Kongsberg K-Bridge ECDIS"]) expect(detectLanguage(t)).toBe("en");
  });
  it("recognises other languages", () => {
    expect(detectLanguage("Cibersegurança no transporte marítimo: a influência das medidas da International Maritime Organization (IMO) no ciberataque à Mediterranean Shipping Company (MSC) em abril de 2020")).toBe("pt");
    expect(detectLanguage("Ciberseguridad en el transporte marítimo: un análisis de los ataques a los puertos")).toBe("es");
    expect(detectLanguage("Die Sicherheit der Schifffahrt und die Angriffe auf das GNSS")).toBe("de");
    expect(detectLanguage("Кибербезопасность морского транспорта")).toBe("other");
    expect(detectLanguage("船舶网络安全研究")).toBe("other");
  });
});

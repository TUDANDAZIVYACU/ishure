import { describe, expect, it } from "vitest";
import { normaliserTelephone, remplir } from "./modeles";

describe("modèles de relance", () => {
  it("remplace les variables connues et garde les autres", () => {
    expect(remplir("{eleve} doit {solde} {inconnue}", { eleve: "Aline", solde: "10 000 FBu" })).toBe("Aline doit 10 000 FBu {inconnue}");
  });
  it("normalise les numéros burundais", () => {
    expect(normaliserTelephone("79 12 34 56")).toBe("+25779123456");
    expect(normaliserTelephone("+257 79 12 34 56")).toBe("+25779123456");
    expect(normaliserTelephone("0025779123456")).toBe("+25779123456");
    expect(normaliserTelephone("257-79-123-456")).toBe("+25779123456");
    expect(normaliserTelephone("123")).toBeNull();
    expect(normaliserTelephone(null)).toBeNull();
  });
});

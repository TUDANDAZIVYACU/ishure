import { describe, expect, it } from "vitest";
import { lireMontantReleve, lireReleve, memeReference } from "./releve";

describe("lecture du relevé bancaire", () => {
  it("lit un CSV avec entête, point-virgule et dates françaises", () => {
    const r = lireReleve("Date;Libellé;Montant;Référence\n05/12/2026;VERSEMENT NDAYISHIMIYE;150 000;BD-889\n06/12/2026;FRAIS TENUE;-2.500,00;\n32/12/2026;x;10;");
    expect(r.lignes).toHaveLength(2);
    expect(r.lignes[0]).toEqual({ date: new Date(Date.UTC(2026, 11, 5)), libelle: "VERSEMENT NDAYISHIMIYE", montant: 150_000, reference: "BD-889" });
    expect(r.lignes[1].montant).toBe(-2_500);
    expect(r.erreurs).toHaveLength(1);
  });
  it("lit un CSV sans entête, à virgules, avec guillemets", () => {
    const r = lireReleve('2026-12-05,"Versement, élève Aline",200000,X1');
    expect(r.lignes[0].libelle).toBe("Versement, élève Aline");
    expect(r.lignes[0].montant).toBe(200_000);
  });
  it("lit les montants courants", () => {
    expect(lireMontantReleve("1.250.000")).toBe(1_250_000);
    expect(lireMontantReleve("(5 000)")).toBe(-5_000);
    expect(lireMontantReleve("abc")).toBeNull();
  });
  it("retrouve une référence dans le libellé", () => {
    expect(memeReference("bd 889", { libelle: "VERSEMENT BD-889 X", reference: null })).toBe(true);
    expect(memeReference("12", { libelle: "12", reference: null })).toBe(false); // trop courte
  });
});

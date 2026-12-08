import { describe, expect, it } from "vitest";
import {
  calculerRemises,
  formaterNumeroRecu,
  imputerAutomatiquement,
  lireMontant,
  resteDu,
  verifierImputationManuelle,
  type LigneDue,
} from "./finance";

const d = (s: string) => new Date(s);
const lignes: LigneDue[] = [
  { id: "minerval-t2", montantDu: 100_000, montantRemise: 0, paye: 0, ordre: 1, dateLimite: d("2027-01-15") },
  { id: "inscription", montantDu: 20_000, montantRemise: 0, paye: 0, ordre: 0, dateLimite: d("2026-09-15") },
  { id: "minerval-t1", montantDu: 100_000, montantRemise: 10_000, paye: 30_000, ordre: 1, dateLimite: d("2026-09-15") },
];

describe("resteDu", () => {
  it("déduit remise et paiements, sans descendre sous zéro", () => {
    expect(resteDu(lignes[2])).toBe(60_000);
    expect(resteDu({ montantDu: 10, montantRemise: 0, paye: 20 })).toBe(0);
  });
});

describe("imputerAutomatiquement", () => {
  it("impute la plus ancienne échéance d'abord puis l'ordre des frais", () => {
    const r = imputerAutomatiquement(90_000, lignes);
    expect(r.imputations).toEqual([
      { echeanceId: "inscription", montant: 20_000 },
      { echeanceId: "minerval-t1", montant: 60_000 },
      { echeanceId: "minerval-t2", montant: 10_000 },
    ]);
    expect(r.avance).toBe(0);
  });
  it("garde l'excédent en avance", () => {
    expect(imputerAutomatiquement(200_000, lignes).avance).toBe(20_000);
  });
  it("refuse un montant nul, négatif ou décimal", () => {
    expect(() => imputerAutomatiquement(0, lignes)).toThrow();
    expect(() => imputerAutomatiquement(10.5, lignes)).toThrow();
  });
});

describe("verifierImputationManuelle", () => {
  it("accepte une répartition valide et calcule l'avance", () => {
    const r = verifierImputationManuelle(50_000, [{ echeanceId: "minerval-t2", montant: 40_000 }], lignes);
    expect(r.avance).toBe(10_000);
  });
  it("refuse une ligne au-delà de son reste", () => {
    expect(() => verifierImputationManuelle(80_000, [{ echeanceId: "minerval-t1", montant: 70_000 }], lignes)).toThrow();
  });
  it("refuse un total supérieur au montant payé", () => {
    expect(() =>
      verifierImputationManuelle(10_000, [{ echeanceId: "minerval-t2", montant: 20_000 }], lignes),
    ).toThrow();
  });
});

describe("calculerRemises", () => {
  const l = [
    { id: "a", typeFraisId: "MIN", obligatoire: true, montantDu: 100_001, ordre: 1, dateLimite: d("2026-09-15") },
    { id: "b", typeFraisId: "MIN", obligatoire: true, montantDu: 100_000, ordre: 1, dateLimite: d("2027-01-15") },
    { id: "c", typeFraisId: "CAN", obligatoire: false, montantDu: 50_000, ordre: 2, dateLimite: d("2026-09-15") },
  ];
  it("applique un pourcentage arrondi aux frais obligatoires seulement", () => {
    const r = calculerRemises(l, [{ typeFraisId: null, pourcentage: 25, montant: null }]);
    expect(r.get("a")).toBe(25_000);
    expect(r.get("b")).toBe(25_000);
    expect(r.get("c")).toBe(0);
  });
  it("répartit un montant fixe dans l'ordre des échéances", () => {
    const r = calculerRemises(l, [{ typeFraisId: "MIN", pourcentage: null, montant: 150_000 }]);
    expect(r.get("a")).toBe(100_001);
    expect(r.get("b")).toBe(49_999);
  });
  it("plafonne au montant dû", () => {
    const r = calculerRemises(l, [
      { typeFraisId: "CAN", pourcentage: 80, montant: null },
      { typeFraisId: "CAN", pourcentage: 50, montant: null },
    ]);
    expect(r.get("c")).toBe(50_000);
  });
});

describe("utilitaires", () => {
  it("formate le numéro de reçu", () => {
    expect(formaterNumeroRecu("LYC", 2026, 42)).toBe("LYC-2026-000042");
  });
  it("lit les montants saisis", () => {
    expect(lireMontant("150 000")).toBe(150_000);
    expect(lireMontant("150.000")).toBe(150_000);
    expect(lireMontant("abc")).toBeNull();
    expect(lireMontant("-5")).toBeNull();
  });
});

import { enLettres } from "./finance";

describe("enLettres", () => {
  it.each([
    [0, "zéro"],
    [21, "vingt et un"],
    [71, "soixante et onze"],
    [80, "quatre-vingts"],
    [91, "quatre-vingt-onze"],
    [200, "deux cents"],
    [250, "deux cent cinquante"],
    [1000, "mille"],
    [80_000, "quatre-vingt mille"],
    [200_000, "deux cent mille"],
    [150_500, "cent cinquante mille cinq cents"],
    [1_000_000, "un million"],
    [2_480_000, "deux millions quatre cent quatre-vingt mille"],
  ])("%i → %s", (n, attendu) => {
    expect(enLettres(n)).toBe(attendu);
  });
});

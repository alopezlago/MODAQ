import { expect } from "chai";

import { modelProsody } from "src/components/ProsodyModel";
import { prosodyParityCases } from "./ProsodyParityCases";

describe("ProsodyModelTests", () => {
    it("Gives the same probabilities as the Python model it was trained as", () => {
        let compared = 0;
        let worst = 0;
        for (const testCase of prosodyParityCases) {
            const got = modelProsody(testCase.words);
            expect(got.length).to.equal(testCase.expected.length);
            got.forEach((row, i) => {
                for (const head of ["prom1", "prom2", "brk1", "brk2", "care1", "care2"] as const) {
                    worst = Math.max(worst, Math.abs(row[head] - testCase.expected[i][head]));
                    compared++;
                }
            });
        }

        expect(compared).to.be.greaterThan(1000);
        expect(worst, "largest difference from Python").to.be.lessThan(1e-3);
    });
});

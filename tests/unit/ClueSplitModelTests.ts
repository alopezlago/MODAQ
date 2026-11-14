import { expect } from "chai";

import { gapKind, GapKind, minimumClueWords, shouldSplit, splitProbability } from "src/components/ClueSplitModel";
import { clueSplitModel } from "src/components/ClueSplitWeights";
import { clueSplitParityCases } from "./ClueSplitParityCases";

type IParityCase = typeof clueSplitParityCases[number];

// The 200 hand-labelled gaps the model was scored on, with the probability Python's copy of it gave each one
const parity: IParityCase[] = clueSplitParityCases;

function candidate(entry: IParityCase) {
    return {
        left: entry.left.split(" "),
        right: entry.right.split(" "),
        kind: entry.kind,
        rulesPhrase: entry.rulesPhrase === 1,
        rulesSub: entry.rulesSub === 1,
    };
}

describe("ClueSplitModelTests", () => {
    it("gives the probabilities the trained model gave", () => {
        const off: string[] = parity
            .filter((entry) => Math.abs(splitProbability(candidate(entry)) - entry.p) > 0.002)
            .map((entry) => `${entry.left} ‖ ${entry.right}: ${splitProbability(candidate(entry))} vs ${entry.p}`);
        expect(off).to.deep.equal([]);
    });

    it("scores as it did in training on the hand-labelled gaps", () => {
        let tp = 0;
        let fp = 0;
        let fn = 0;
        for (const entry of parity) {
            const split: boolean = splitProbability(candidate(entry)) >= clueSplitModel.threshold;
            tp += split && entry.label === 1 ? 1 : 0;
            fp += split && entry.label === 0 ? 1 : 0;
            fn += !split && entry.label === 1 ? 1 : 0;
        }

        const f1: number = (2 * tp) / (2 * tp + fp + fn);
        expect(f1).to.be.greaterThan(0.85);
    });

    it("never splits off a short clue", () => {
        const right = "in the 1850s, a cycle by this composer".split(" ");
        const short = {
            left: "This composer wrote".split(" "),
            right,
            kind: "prep" as GapKind,
            rulesPhrase: true,
            rulesSub: false,
        };
        expect(short.left.length).to.be.lessThan(minimumClueWords);
        expect(shouldSplit(short)).to.be.false;
    });

    it("splits an independent clause after a semicolon, and not a completing prepositional phrase", () => {
        expect(
            shouldSplit({
                left: "This composer's second symphony was premiered in Vienna by a young orchestra;".split(" "),
                right: "his opera about a doomed sailor was booed off the stage in Paris.".split(" "),
                kind: "semi",
                rulesPhrase: true,
                rulesSub: false,
            })
        ).to.be.true;
        expect(
            shouldSplit({
                left: "A character in this novel compares his own fear of death to seduction".split(" "),
                right: "in a scene that takes place on a long train journey.".split(" "),
                kind: "prep",
                rulesPhrase: true,
                rulesSub: false,
            })
        ).to.be.false;
    });

    it("names the kind of gap", () => {
        expect(gapKind("glands;", "his")).to.equal("semi");
        expect(gapKind("Paris,", "and")).to.equal("comma_and");
        expect(gapKind("novel,", "which")).to.equal("rel_comma");
        expect(gapKind("people", "who")).to.equal("rel");
        expect(gapKind("1850s", "after")).to.equal("sub");
        expect(gapKind("seduction", "in")).to.equal("prep");
        expect(gapKind("red", "yellow")).to.be.undefined;
    });
});

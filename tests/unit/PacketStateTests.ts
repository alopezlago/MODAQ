import { expect } from "chai";

import * as GameFormats from "src/state/GameFormats";
import * as PacketState from "src/state/PacketState";
import { Tossup } from "src/state/PacketState";
import { IFormattedText } from "src/parser/IFormattedText";
import { IGameFormat } from "src/state/IGameFormat";

const noPowersGameFormat: IGameFormat = { ...GameFormats.UndefinedGameFormat, powerMarkers: [], pointsForPowers: [] };
const powersGameFormat: IGameFormat = {
    ...GameFormats.UndefinedGameFormat,
    powers: [{ marker: "(*)", points: 15 }],
};
const superpowersGameFormat: IGameFormat = {
    ...GameFormats.UndefinedGameFormat,
    powers: [
        { marker: "(+)", points: 20 },
        { marker: "(*)", points: 15 },
    ],
};

describe("PacketStateTests", () => {
    describe("getMissedPower", () => {
        // a0 b1 (+) c2 d3 ("dee") e4 (*) f5 g6 h7 END8
        const both: Tossup = new Tossup('a b (+) c d ("dee") e (*) f g h', "Answer");
        const missed = (tossup: Tossup, format: IGameFormat, index: number): string | undefined => {
            const result = tossup.getMissedPower(format, index);
            return result && `${result.words} ${result.tier}`;
        };

        it("superpowers: measured from the nearer mark", () => {
            const results = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => missed(both, superpowersGameFormat, i));
            expect(results).to.deep.equal([
                undefined,
                undefined,
                "1 superpower",
                "2 superpower",
                "3 superpower",
                "1 power",
                "2 power",
                "3 power",
                "3 power", // the end marker isn't a word
            ]);
        });
        it("agrees with the points for every word", () => {
            for (let i = 0; i <= 8; i++) {
                const points: number = both.getPointsAtPosition(superpowersGameFormat, i);
                const tier: string | undefined = both.getMissedPower(superpowersGameFormat, i)?.tier;
                expect(tier).to.equal(points === 20 ? undefined : points === 15 ? "superpower" : "power");
            }
        });
        it("one power", () => {
            const tossup: Tossup = new Tossup("a b (*) c d", "Answer");
            expect([0, 1, 2, 3, 4].map((i) => missed(tossup, powersGameFormat, i))).to.deep.equal([
                undefined,
                undefined,
                "1 power",
                "2 power",
                "2 power",
            ]);
        });
        it("words still in power", () => {
            const left = (tossup: Tossup, format: IGameFormat, index: number): string | undefined => {
                const result = tossup.getPowerLeft(format, index);
                return result && `${result.words} ${result.tier}`;
            };
            expect([0, 1, 2, 3, 4, 5, 8].map((i) => left(both, superpowersGameFormat, i))).to.deep.equal([
                "1 superpower",
                "0 superpower",
                "2 power",
                "1 power",
                "0 power",
                undefined,
                undefined,
            ]);
            expect([0, 1, 2].map((i) => left(new Tossup("a b (*) c", "Answer"), powersGameFormat, i))).to.deep.equal([
                "1 power",
                "0 power",
                undefined,
            ]);
            expect(left(new Tossup("a b c", "Answer"), powersGameFormat, 0)).to.be.undefined;
        });
        it("nothing to miss", () => {
            // No mark in this tossup, no powers in the format, or the mark at the very end
            expect(missed(new Tossup("a b c", "Answer"), powersGameFormat, 2)).to.be.undefined;
            expect(missed(new Tossup("a (*) b c", "Answer"), { ...noPowersGameFormat, powers: [] }, 2)).to.be.undefined;
            expect(missed(new Tossup("a b c (*)", "Answer"), powersGameFormat, 3)).to.be.undefined;
            // Only a power mark in a superpower format: a power was the most it could give
            expect(missed(new Tossup("a b (*) c", "Answer"), superpowersGameFormat, 1)).to.be.undefined;
        });
    });
    describe("formattedQuestionText", () => {
        // Most of these tests are handled by FormattedTextParserTests, so just test that it's hooked up to it and that
        // we include the end character
        it("formattedQuestionText has end marker", () => {
            const tossup: Tossup = new Tossup("This is my question", "Answer");
            const formattedText: IFormattedText[][] = tossup.getWords(noPowersGameFormat).map((word) => word.word);
            expect(formattedText.length).to.equal(5);
            expect(formattedText[0].length).to.equal(1);
            expect(formattedText[0][0].text).to.equal("This");
            expect(formattedText[4].length).to.equal(1);
            expect(formattedText[4][0].text).to.equal("■END■");
        });
        it("formattedQuestionText has formatting", () => {
            const tossup: Tossup = new Tossup("<b>This is</b> my question", "Answer");
            const formattedText: IFormattedText[][] = tossup.getWords(noPowersGameFormat).map((word) => word.word);
            expect(formattedText.length).to.be.greaterThan(1);
            expect(formattedText[0].length).to.equal(1);

            const formattedWord: IFormattedText = formattedText[0][0];
            expect(formattedWord.text).to.equal("This");
            expect(formattedWord.bolded).to.be.true;
            expect(formattedWord.emphasized).to.be.false;
            expect(formattedWord.underlined).to.be.false;
            expect(formattedWord.pronunciation).to.be.false;
        });
        it("formattedQuestionText has pronunciation guide", () => {
            const tossup: Tossup = new Tossup('My question ("QWEST-shun") is this.', "Answer");
            const formattedText: IFormattedText[][] = tossup.getWords(noPowersGameFormat).map((word) => word.word);
            expect(formattedText.length).to.be.greaterThan(1);
            expect(formattedText[2].length).to.equal(1);

            const formattedWord: IFormattedText = formattedText[2][0];
            expect(formattedWord.text).to.equal('("QWEST-shun")');
            expect(formattedWord.bolded).to.be.false;
            expect(formattedWord.emphasized).to.be.false;
            expect(formattedWord.underlined).to.be.false;
            expect(formattedWord.pronunciation).to.be.true;
        });
        it("formattedQuestionText has power marker", () => {
            const tossup: Tossup = new Tossup("The power marker (*) is here.", "Answer");
            const formattedText: IFormattedText[][] = tossup.getWords(powersGameFormat).map((word) => word.word);
            expect(formattedText.length).to.be.greaterThan(1);
            expect(formattedText[3].length).to.equal(1);
            const formattedWord: IFormattedText = formattedText[3][0];
            expect(formattedWord.text).to.equal("(*)");
            expect(formattedWord.bolded).to.be.false;
            expect(formattedWord.emphasized).to.be.false;
            expect(formattedWord.underlined).to.be.false;
            expect(formattedWord.pronunciation).to.be.false;
        });
        it("formattedQuestionText has power marker with punctuation after it", () => {
            const format: IGameFormat = { ...powersGameFormat, pronunciationGuideMarkers: ["(", ")"] };
            const tossup: Tossup = new Tossup("The power marker (*), I think.", "Answer");
            const formattedText: IFormattedText[][] = tossup.getWords(format).map((word) => word.word);
            expect(formattedText.length).to.be.greaterThan(1);
            expect(formattedText[3].length).to.equal(2);
            const formattedFirstPart: IFormattedText = formattedText[3][0];
            expect(formattedFirstPart.text).to.equal("(*)");
            expect(formattedFirstPart.bolded).to.be.false;
            expect(formattedFirstPart.emphasized).to.be.false;
            expect(formattedFirstPart.underlined).to.be.false;
            expect(formattedFirstPart.pronunciation).to.be.false;

            const formattedSecondWord: IFormattedText = formattedText[3][1];
            expect(formattedSecondWord.text).to.equal(",");
            expect(formattedSecondWord.bolded).to.be.false;
            expect(formattedSecondWord.emphasized).to.be.false;
            expect(formattedSecondWord.underlined).to.be.false;
            expect(formattedSecondWord.pronunciation).to.be.false;
        });
        // YAPP2 <pg> anchors: a guide is non-word, unbuzzable text, but the words the guide *covers* are ordinary
        // question words. Conflating the two would shift every buzz point after the anchor.
        it("anchored words stay buzzable and don't shift buzz points", () => {
            const anchored: Tossup = new Tossup('Denis <pg>Diderot</pg> ("DID-er-OW") wrote this.', "Answer");
            const plain: Tossup = new Tossup('Denis Diderot ("DID-er-OW") wrote this.', "Answer");

            const anchoredWords = anchored.getWords(noPowersGameFormat);
            const plainWords = plain.getWords(noPowersGameFormat);

            // Same words, same buzzability, same indices as the identical question without the tag.
            expect(anchoredWords.map((word) => word.word.map((segment) => segment.text).join(""))).to.deep.equal(
                plainWords.map((word) => word.word.map((segment) => segment.text).join(""))
            );
            expect(anchoredWords.map((word) => word.canBuzzOn)).to.deep.equal(
                plainWords.map((word) => word.canBuzzOn)
            );
            expect(anchoredWords.map((word) => (word.canBuzzOn ? word.wordIndex : -1))).to.deep.equal(
                plainWords.map((word) => (word.canBuzzOn ? word.wordIndex : -1))
            );

            // The anchor itself is recorded, and the guide is still the unbuzzable part.
            const diderot = anchoredWords[1];
            expect(diderot.word[0].text).to.equal("Diderot");
            expect(diderot.word[0].pronunciationTarget).to.be.true;
            expect(diderot.canBuzzOn).to.be.true;
            expect(anchoredWords[2].canBuzzOn).to.be.false;
            expect(anchoredWords[2].word[0].pronunciation).to.be.true;
        });
    });

    // Need tests for getBonusWords?
    describe("getBonusWords", () => {
        it("No pronunciation guide in format", () => {
            const formattedText: IFormattedText[] = PacketState.getBonusWords("<b>This is</b> my bonus part", {
                ...GameFormats.ACFGameFormat,
                pronunciationGuideMarkers: undefined,
            });

            expect(formattedText.length).to.equal(2);

            const firstSegment: IFormattedText = formattedText[0];
            expect(firstSegment.text).to.equal("This is");
            expect(firstSegment.pronunciation).to.be.false;
            expect(firstSegment.bolded).to.be.true;

            const secondSegment: IFormattedText = formattedText[1];
            expect(secondSegment.text).to.equal(" my bonus part");
            expect(secondSegment.pronunciation).to.be.false;
            expect(secondSegment.bolded).to.be.false;
        });

        it("With pronunciation guide", () => {
            const formattedText: IFormattedText[] = PacketState.getBonusWords(
                '<b>This is</b> my bonus ("BONE-us") part',
                GameFormats.ACFGameFormat
            );

            expect(formattedText.length).to.equal(4);

            expect(formattedText[0].text).to.equal("This is");
            expect(formattedText[0].pronunciation).to.be.false;
            expect(formattedText[0].bolded).to.be.true;

            expect(formattedText[1].text).to.equal(" my bonus ");
            expect(formattedText[1].pronunciation).to.be.false;
            expect(formattedText[1].bolded).to.be.false;

            expect(formattedText[2].text).to.equal('("BONE-us")');
            expect(formattedText[2].pronunciation).to.be.true;
            expect(formattedText[2].bolded).to.be.false;

            expect(formattedText[3].text).to.equal(" part");
            expect(formattedText[3].pronunciation).to.be.false;
            expect(formattedText[3].bolded).to.be.false;
        });

        it("With multiple pronunciation guide", () => {
            const formattedText: IFormattedText[] = PacketState.getBonusWords(
                '<u>Another</u> ("an-OTH-er") bonus ("BONE-us") part',
                GameFormats.ACFGameFormat
            );

            expect(formattedText.length).to.equal(6);

            expect(formattedText[0].text).to.equal("Another");
            expect(formattedText[0].pronunciation).to.be.false;
            expect(formattedText[0].underlined).to.be.true;

            expect(formattedText[1].text).to.equal(" ");
            expect(formattedText[1].pronunciation).to.be.false;
            expect(formattedText[1].underlined).to.be.false;

            expect(formattedText.slice(2).map((text) => text.underlined)).to.not.contain(true);
            expect(formattedText[2].text).to.equal('("an-OTH-er")');
            expect(formattedText[2].pronunciation).to.be.true;

            expect(formattedText[3].text).to.equal(" bonus ");
            expect(formattedText[3].pronunciation).to.be.false;

            expect(formattedText[4].text).to.equal('("BONE-us")');
            expect(formattedText[4].pronunciation).to.be.true;

            expect(formattedText[5].text).to.equal(" part");
            expect(formattedText[5].pronunciation).to.be.false;
        });

        it("No pronunication guide, but defined in format", () => {
            const formattedText: IFormattedText[] = PacketState.getBonusWords(
                "<b>This is</b> my bonus part",
                GameFormats.ACFGameFormat
            );

            expect(formattedText.length).to.equal(2);
            expect(formattedText.map((text) => text.pronunciation)).to.not.contain(true);

            expect(formattedText[0].text).to.equal("This is");
            expect(formattedText[0].bolded).to.be.true;

            expect(formattedText[1].text).to.equal(" my bonus part");
            expect(formattedText[1].bolded).to.be.false;
        });
    });

    describe("custom values", () => {
        const custom: IGameFormat = {
            ...GameFormats.ACFGameFormat,
            powers: [
                { marker: "(+)", points: 4 },
                { marker: "(*)", points: 3 },
            ],
            getValue: 2,
            negValue: 0,
        };
        const tossup: Tossup = new Tossup("one two (+) three four (*) five six seven", "Answer");
        it("superpower, power and get", () => {
            expect([0, 2, 4].map((i) => tossup.getPointsAtPosition(custom, i))).to.deep.equal([4, 3, 2]);
        });
        it("no negs", () => {
            expect(tossup.getPointsAtPosition(custom, 1, false)).to.equal(0);
        });
        it("a get without powers", () => {
            expect(tossup.getPointsAtPosition({ ...custom, powers: [] }, 0)).to.equal(2);
        });
        it("a format saved before gets had a value is worth 10", () => {
            expect(tossup.getPointsAtPosition({ ...custom, getValue: undefined }, 4)).to.equal(10);
        });
        it("lists what a tossup can be worth", () => {
            expect(GameFormats.getTossupValues(custom)).to.deep.equal([4, 3, 2, 0]);
        });
    });

    describe("getPointsAtPosition", () => {
        it("No powers", () => {
            const tossup: Tossup = new Tossup("This is my question", "Answer");
            const points: number = tossup.getPointsAtPosition(noPowersGameFormat, 2);
            expect(points).to.equal(10);
        });
        it("Negative value", () => {
            const tossup: Tossup = new Tossup("This is my question", "Answer");
            const points: number = tossup.getPointsAtPosition(noPowersGameFormat, -1);

            // Go with the default if we get a nonsense value
            expect(points).to.equal(10);
        });
        it("At last word", () => {
            const tossup: Tossup = new Tossup("This is my question", "Answer");
            const points: number = tossup.getPointsAtPosition(noPowersGameFormat, tossup.question.length - 1);
            expect(points).to.equal(10);
        });
        it("At end", () => {
            const tossup: Tossup = new Tossup("This is my question", "Answer");
            const points: number = tossup.getPointsAtPosition(noPowersGameFormat, tossup.question.length);
            expect(points).to.equal(10);
        });
        it("In power", () => {
            const tossup: Tossup = new Tossup("This is my (*) question", "Answer");
            const points: number = tossup.getPointsAtPosition(powersGameFormat, 2);
            expect(points).to.equal(15);
        });
        it("Out of power", () => {
            const tossup: Tossup = new Tossup("This is my (*) question", "Answer");
            const points: number = tossup.getPointsAtPosition(powersGameFormat, 3);
            expect(points).to.equal(10);
        });
        it("In superpower", () => {
            const tossup: Tossup = new Tossup("This is (+) my (*) question", "Answer");
            const points: number = tossup.getPointsAtPosition(superpowersGameFormat, 1);
            expect(points).to.equal(20);
        });
        it("In power but not superpower", () => {
            const tossup: Tossup = new Tossup("This is (+) my (*) question", "Answer");
            const points: number = tossup.getPointsAtPosition(superpowersGameFormat, 2);
            expect(points).to.equal(15);
        });
        it("Superpower only, the rest in power: 15 to the end, in bold", () => {
            const tossup: Tossup = new Tossup("<b>This is (+)</b> my question. For 15 points, name it.", "Answer");
            const points: number[] = [1, 2, 8, 9].map((i) => tossup.getPointsAtPosition(superpowersGameFormat, i));
            expect(points).to.deep.equal([20, 15, 15, 15]);
            expect(tossup.getPointsAtPosition(superpowersGameFormat, 3, false)).to.equal(-5);
            const words = tossup.getWords(superpowersGameFormat);
            expect(words.every((word) => word.word.every((segment) => segment.bolded))).to.be.true;
        });
        it("Superpower only, for 10 points: 10 after it", () => {
            const tossup: Tossup = new Tossup("<b>This is (+)</b> my question. For 10 points, name it.", "Answer");
            expect(tossup.getPointsAtPosition(superpowersGameFormat, 2)).to.equal(10);
        });
        it("Out of power and superpower", () => {
            const tossup: Tossup = new Tossup("This is (+) my (*) question", "Answer");
            const points: number = tossup.getPointsAtPosition(superpowersGameFormat, 3);
            expect(points).to.equal(10);
        });
        it("In power with pronunciation guide", () => {
            const gameFormat: IGameFormat = { ...powersGameFormat, pronunciationGuideMarkers: ["(", ")"] };
            const tossup: Tossup = new Tossup('This question ("quest-shun") is my (*) question', "Answer");
            const points: number = tossup.getPointsAtPosition(gameFormat, 3);
            expect(points).to.equal(15);
        });
        it("In power with multiple pronunciation guides", () => {
            const gameFormat: IGameFormat = { ...powersGameFormat, pronunciationGuideMarkers: ["(", ")"] };
            const tossup: Tossup = new Tossup('This question ("quest-shun") is my ("mai") (*) question', "Answer");
            const points: number = tossup.getPointsAtPosition(gameFormat, 3);
            expect(points).to.equal(15);
        });
        it("In power with pronunciation guide followed by a period", () => {
            const gameFormat: IGameFormat = { ...powersGameFormat, pronunciationGuideMarkers: ["(", ")"] };
            const tossup: Tossup = new Tossup('This is a question ("quest-shun"). It is my (*) question', "Answer");
            const points: number = tossup.getPointsAtPosition(gameFormat, 4);
            expect(points).to.equal(15);
        });
        it("Out of power with pronunciation guide", () => {
            const gameFormat: IGameFormat = { ...powersGameFormat, pronunciationGuideMarkers: ["(", ")"] };
            const tossup: Tossup = new Tossup('This question ("quest-shun") is my (*) question', "Answer");
            const points: number = tossup.getPointsAtPosition(gameFormat, 4);
            expect(points).to.equal(10);
        });
        it("Out of power with multiple pronunciation guides", () => {
            const gameFormat: IGameFormat = { ...powersGameFormat, pronunciationGuideMarkers: ["(", ")"] };
            const tossup: Tossup = new Tossup('This question ("quest-shun") is my (mai) (*) question', "Answer");
            const points: number = tossup.getPointsAtPosition(gameFormat, 4);
            expect(points).to.equal(10);
        });
        it("In power with power at last word", () => {
            const tossup: Tossup = new Tossup("This is my question (*)", "Answer");
            const points: number = tossup.getPointsAtPosition(powersGameFormat, 3);
            expect(points).to.equal(15);
        });
        it("In superpower with superpower at last word", () => {
            const tossup: Tossup = new Tossup("This is my question (+)", "Answer");
            const points: number = tossup.getPointsAtPosition(superpowersGameFormat, 3);
            expect(points).to.equal(20);
        });
        it("In power with no superpower in question", () => {
            const tossup: Tossup = new Tossup("This is my (*) question", "Answer");
            const points: number = tossup.getPointsAtPosition(superpowersGameFormat, 2);
            expect(points).to.equal(15);
        });
        it("In power with punctuation after power marker", () => {
            const tossup: Tossup = new Tossup("This is my (*), question", "Answer");
            const points: number = tossup.getPointsAtPosition(powersGameFormat, 2);
            expect(points).to.equal(15);

            const pointsAfter: number = tossup.getPointsAtPosition(powersGameFormat, 3);
            expect(pointsAfter).to.equal(10);
        });

        // Tossups include a special character to mark the end of the question, which is after the last word in the
        // question, so the last index will be one greater than the number of words in the question.
        it("Wrong before the last word (no powers)", () => {
            const tossup: Tossup = new Tossup("This is my question", "Answer");
            const points: number = tossup.getPointsAtPosition(noPowersGameFormat, 3, false);
            expect(points).to.equal(-5);
        });
        it("Wrong at the last word (no powers)", () => {
            const tossup: Tossup = new Tossup("This is my question", "Answer");
            const points: number = tossup.getPointsAtPosition(noPowersGameFormat, 4, false);
            expect(points).to.equal(0);
        });
        it("Wrong before the last word (pronunciation guide)", () => {
            const tossup: Tossup = new Tossup('This is my question ("qwest-shun")', "Answer");
            const points: number = tossup.getPointsAtPosition(noPowersGameFormat, 3, false);
            expect(points).to.equal(-5);
        });
        it("Wrong at the last word (pronunciation guide)", () => {
            const tossup: Tossup = new Tossup('This is my question ("qwest-shun")', "Answer");
            const points: number = tossup.getPointsAtPosition(noPowersGameFormat, 4, false);
            expect(points).to.equal(0);
        });
        it("Wrong before the last word (powers)", () => {
            const tossup: Tossup = new Tossup("This is (*) my question", "Answer");
            const points: number = tossup.getPointsAtPosition(powersGameFormat, 3, false);
            expect(points).to.equal(-5);
        });
        it("Wrong at the last word (powers)", () => {
            const tossup: Tossup = new Tossup("This is (*) my question", "Answer");
            const points: number = tossup.getPointsAtPosition(powersGameFormat, 4, false);
            expect(points).to.equal(0);
        });
        it("Wrong before the last word (powers and superpowers)", () => {
            const tossup: Tossup = new Tossup("This is (*) my question", "Answer");
            const points: number = tossup.getPointsAtPosition(superpowersGameFormat, 3, false);
            expect(points).to.equal(-5);
        });
        it("Wrong at the last word (powers and superpowers)", () => {
            const tossup: Tossup = new Tossup("This (+) is (*) my question", "Answer");
            const points: number = tossup.getPointsAtPosition(superpowersGameFormat, 4, false);
            expect(points).to.equal(0);
        });
    });
});

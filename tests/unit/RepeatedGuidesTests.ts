import { expect } from "chai";

import * as GameFormats from "src/state/GameFormats";
import { IGameFormat } from "src/state/IGameFormat";
import { Bonus, ITossupWord, Tossup } from "src/state/PacketState";
import {
    getBonusTextWithRepeatedGuides,
    getWordsWithRepeatedGuides,
    repeatGuides,
} from "src/components/RepeatedGuides";

const format: IGameFormat = GameFormats.ACFGameFormat;
const repeat = (text: string): string => repeatGuides([text], [], format)[0];

describe("RepeatedGuidesTests", () => {
    it("A lead-in's guide goes on every mention in the parts", () => {
        const bonus = new Bonus("Answer these about Goethe (“GUR-tuh”), for 10 points each:", [
            { question: "Goethe wrote this play.", answer: "Faust", value: 10 },
            { question: "Name this novel by Goethe, whose hero loves Lotte.", answer: "Werther", value: 10 },
            { question: "This is <em>Goethe’s</em> city.", answer: "Weimar", value: 10 },
        ]);
        const text = getBonusTextWithRepeatedGuides(bonus, format);
        expect(text.leadin).to.equal(bonus.leadin);
        expect(text.parts).to.deep.equal([
            "Goethe (“GUR-tuh”) wrote this play.",
            "Name this novel by Goethe (“GUR-tuh”), whose hero loves Lotte.",
            "This is <em>Goethe’s</em> (“GUR-tuh”) city.",
        ]);
        expect(bonus.parts[0].question).to.equal("Goethe wrote this play.");
    });

    it("A guide in an answer line is used in the parts, and answer lines aren't changed", () => {
        const bonus = new Bonus("For 10 points each:", [
            { question: "Name this author.", answer: "<b><u>Camus</u></b> (“ka-MOO”)", value: 10 },
            { question: "Camus wrote this novel.", answer: "The Plague [by Camus]", value: 10 },
        ]);
        expect(getBonusTextWithRepeatedGuides(bonus, format).parts[1]).to.equal("Camus (“ka-MOO”) wrote this novel.");
    });

    it("A mention before the guide gets it too, and one that has a guide keeps its own", () => {
        expect(repeat("Goethe met Goethe (“GUR-tuh”) and Goethe (“GER-tuh”) and Goethe.")).to.equal(
            "Goethe (“GUR-tuh”) met Goethe (“GUR-tuh”) and Goethe (“GER-tuh”) and Goethe (“GER-tuh”)."
        );
    });

    it("A last name gets its piece of the full name's guide", () => {
        expect(repeat("Yves Saint Laurent (“eev san lo-RON”) hired him. Laurent left Yves Saint Laurent.")).to.equal(
            "Yves Saint Laurent (“eev san lo-RON”) hired him. Laurent (“lo-RON”) left Yves Saint Laurent (“eev san lo-RON”)."
        );
    });

    it("A first name isn't repeated on someone else, or a guide that can't be split", () => {
        for (const text of [
            "Charles Baudelaire (“sharl bohd-LAIR”) read Charles Dickens.",
            "François-Noël Babeuf (“frah-swah-no-ell-bah-buff”) died. François-Noël lived.",
        ]) {
            expect(repeat(text)).to.equal(text);
        }
    });

    it("Case matters, except at the start of a sentence", () => {
        expect(repeat("The book of Job (“jobe”) is about a job. The qi (“chee”) flows. Qi is life.")).to.equal(
            "The book of Job (“jobe”) is about a job. The qi (“chee”) flows. Qi (“chee”) is life."
        );
    });

    it("A guide that says the 's only goes on possessives", () => {
        expect(repeat("Goethe’s (“GUR-tuhz”) play. Goethe wrote Goethe’s play.")).to.equal(
            "Goethe’s (“GUR-tuhz”) play. Goethe wrote Goethe’s (“GUR-tuhz”) play."
        );
    });

    it("A guide for more than the word it follows isn't repeated", () => {
        for (const text of [
            "There are n! (“n factorial”) orders of n things.",
            "Ybor City (“EE-bor”) is not Union City.",
            "<em>Le Passé simple</em> (“luh pah-SAY SAWMP-luh”) is a simple book.",
            "The Rohingya people (“ROW-hin-juh”) are a people.",
            "Darius I (“the first”) was not Darius the Mede.",
            "Cao Cao (“tsao-tsao”) beat Cao Pi.",
            "The Paris (“pah-REE pah-REE pah-REE”) song is about Paris.",
        ]) {
            expect(repeat(text)).to.equal(text);
        }
    });

    it("Directives and notes aren't repeated", () => {
        for (const text of [
            "This word (read slowly) is a word.",
            "The number ten (“read slowly”) is ten and number ten.",
            "The (1943) film The Film.",
        ]) {
            expect(repeat(text)).to.equal(text);
        }
    });

    it("The packet's anchors carry over", () => {
        expect(repeat("By <pg>Goethe</pg> (“GUR-tuh”). “Goethe,” he said.")).to.equal(
            "By <pg>Goethe</pg> (“GUR-tuh”). “<pg>Goethe</pg> (“GUR-tuh”),” he said."
        );
    });

    it("Buzz points and power stay where they were", () => {
        const question =
            "<b>Goethe (“GUR-tuh”) wrote it. When Goethe left, (*)</b> Goethe’s friend stayed. For 10 points, name Goethe.";
        const tossup = new Tossup(question, "Faust");
        const buzzable = (words: ITossupWord[]): [number, string][] =>
            words.flatMap((word) =>
                word.canBuzzOn
                    ? [
                          [
                              word.wordIndex,
                              word.word
                                  .map((segment) => segment.text)
                                  .join("")
                                  .replace(/[.,]$/, ""),
                          ],
                      ]
                    : []
            );
        const repeated: ITossupWord[] = getWordsWithRepeatedGuides(tossup, GameFormats.StandardPowersMACFGameFormat);
        const original: ITossupWord[] = tossup.getWords(GameFormats.StandardPowersMACFGameFormat);
        expect(buzzable(repeated)).to.deep.equal(buzzable(original));
        expect(repeated.length).to.equal(original.length + 3);
        expect(tossup.question).to.equal(question);
    });
});

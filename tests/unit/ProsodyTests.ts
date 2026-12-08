import { expect } from "chai";

import * as GameFormats from "src/state/GameFormats";
import { ITossupWord, Tossup } from "src/state/PacketState";
import { buildReadingLayout } from "src/components/ClueLines";
import {
    IWordProsody,
    prosodyColors,
    prosodyOf,
    prosodyScale,
    prosodyStyle,
    readingWords,
    rulesProsody,
    trainedProsody,
} from "src/components/Prosody";

const format = GameFormats.ACFGameFormat;

// Each read-aloud word's text (punctuation and all) with its prosody, in order: the hand-written rules, or what is
// drawn (the trained model with the rules)
function prosodyList(question: string, trained = false): { text: string; p: IWordProsody }[] {
    const words = readingWords(
        buildReadingLayout(
            new Tossup(question, "answer").getWords(format),
            format.powers.map((power) => power.marker)
        ).units
    );
    const values: IWordProsody[] = trained ? trainedProsody(words) : rulesProsody(words);
    return words.map((word, index) => ({ text: word.text, p: values[index] }));
}

function find(question: string, text: string, nth = 0, trained = false): IWordProsody {
    const found = prosodyList(question, trained).filter((entry) => entry.text === text);
    expect(found.length, `"${text}" in the question`).to.be.greaterThan(nth);
    return found[nth].p;
}

const mondrian =
    "<b>David Shapiro published a history of flower paintings this artist kept secret for 20 years. In the 2010s, " +
    "X-ray photography revealed that an ochre and gray-colored painting by this artist was patterned around the " +
    "golden ratio. Six “shift dresses” created by Yves Saint Laurent </b>(“eev san lo-RON”)<b> were inspired by " +
    "this painter. In 2022, curators discovered that a tattered work by this painter had been hanging (*) </b>upside " +
    "down for 80 years. This painter used canvases tilted 45 degrees to create a set of mostly white “lozenges.” " +
    "After breaking with Theo van Doesburg (“TAY-oh von DOOZ-burk”), this hater of diagonal lines created red, " +
    "yellow, and blue rectangles encased within black grids. For 10 points, what co-founder of De Stijl " +
    "(“duh STYLE”) painted <em>Broadway Boogie Woogie</em>?";

const processQuestion =
    "This process can be detected by measuring levels of C-reactive protein in the plasma. This process is " +
    "counteracted by prednisone. For 10 points, name this immune response characterized by redness and swelling.";

const ashoka =
    "This ruler used red sandstone from Chunar to construct an object whose abacus features pecking geese. This ruler " +
    "commissioned the bilingual Chehel Zina inscription, written in both Aramaic and Greek, as a message to the Yonas " +
    "and Kambojas. James Prinsep translated coins which referred to this ruler as the “god-king” (*) Piyadasi.” The " +
    "<em>Mahavamsa</em> recounts a mission undertaken by this ruler’s son Mahinda to Anuradhapura. For 10 points, name " +
    "this Mauryan emperor who, following a brutal war in Kalinga, converted to Buddhism.";

const babeuf =
    "<b>This family name was adopted by François-Noël Babeuf (“frah-swah-no-ell-bah-buff”), who led the Conspiracy " +
    "of the Equals against the Directory. A woman declared that her two sons with this family name were her jewels " +
    "after being asked why she wore plain clothes. After the first ever <em>senatus consultum ultimum</em> was used " +
    "against a man with this family name, Lucius Opimius had 3,000 of that man’s supporters executed. One man with " +
    "this last name, who proposed (*)</b> expanding Roman citizenship was killed. For 10 points, name this family.";

describe("ProsodyTests", () => {
    describe("volume", () => {
        it("The noun after 'this' is stressed, and 'this' a little", () => {
            expect(find(mondrian, "artist").stress).to.equal(1);
            expect(find(mondrian, "this").stress).to.be.within(0.5, 0.7);
            expect(find(mondrian, "painter.").stress).to.equal(1);
        });
        it("The stress stops at the noun: the verb after it is not stressed", () => {
            expect(find(mondrian, "kept").stress).to.equal(0);
            expect(find(mondrian, "was").stress).to.equal(0);
        });
        it("An adjective carries the stress on to its noun", () => {
            const q = "For 10 points, name this Russian composer of The Firebird.";
            expect(find(q, "Russian").stress).to.equal(1);
            expect(find(q, "composer").stress).to.equal(1);
            expect(find(q, "of").stress).to.equal(0);
        });
        it("'this type of X' stresses X, not the 'of'", () => {
            const q = "Grignard reagents are used in this type of reaction to make alcohols.";
            expect(find(q, "type").stress).to.equal(1);
            expect(find(q, "of").stress).to.equal(0);
            expect(find(q, "reaction").stress).to.equal(1);
            expect(find(q, "to").stress).to.equal(0);
        });
        it("Stress never runs on into an adverb or a past-tense verb (real packets)", () => {
            const q = "Rebels in this event supposedly exposed foreigners. This event began outside the church.";
            expect(find(q, "event").stress).to.equal(1);
            expect(find(q, "supposedly").stress).to.equal(0);
            expect(find(q, "began").stress).to.equal(0);
        });
        it("A year or a plain adjective carries the stress to the noun (real packets)", () => {
            const film = "For 10 points, name this 1942 film based on a novel by Booth Tarkington.";
            expect(find(film, "film").stress).to.equal(1);
            const panel = "For 10 points, name this small panel in Urbino.";
            expect(find(panel, "small").stress).to.equal(1);
            expect(find(panel, "panel").stress).to.equal(1);
            expect(find(panel, "in").stress).to.equal(0);
        });
        it("A noun with an adjective's ending is still the noun", () => {
            const q = "This musician wrote operas. This ritual involved fire.";
            expect(find(q, "musician").stress).to.equal(1);
            expect(find(q, "wrote").stress).to.equal(0);
            expect(find(q, "involved").stress).to.equal(0);
        });
        it("A possessive ends the phrase", () => {
            const q = "This man's son wrote a novel.";
            expect(find(q, "man's").stress).to.equal(1);
            expect(find(q, "son").stress).to.equal(0);
        });
        it("'this' with no noun after it stresses nothing else", () => {
            const q = "Scholars argue this is the first sonnet.";
            expect(find(q, "is").stress).to.equal(0);
        });
        it("Negation is stressed", () => {
            const q = "This element is not found free in nature and doesn't rust.";
            expect(find(q, "not").stress).to.be.greaterThan(0.5);
            expect(find(q, "doesn't").stress).to.be.greaterThan(0.5);
        });
        it("Unstressed function words are soft; content words aren't", () => {
            expect(find(mondrian, "of").soft).to.equal(1);
            expect(find(mondrian, "history").soft).to.equal(0);
        });
    });

    describe("duration", () => {
        it("Words a pronunciation guide covers are slowest", () => {
            expect(find(mondrian, "Laurent").stretch).to.equal(1);
            expect(find(mondrian, "Saint").stretch).to.equal(1);
            expect(find(mondrian, "Doesburg").stretch).to.equal(1);
        });
        it("Names are slower; a capital at the start of a sentence is a name only if the next word has one", () => {
            expect(find(mondrian, "Shapiro").stretch).to.equal(0.5);
            expect(find(mondrian, "David").stretch).to.equal(0.5);
            expect(find(mondrian, "Six").stretch).to.equal(0);
            expect(find("Writings about these people survive.", "Writings").stretch).to.equal(0);
            expect(find("This Painter used canvases.", "This").stretch).to.equal(0);
        });
        it("Numbers, acronyms and titles are slower", () => {
            expect(find(mondrian, "2022,").stretch).to.be.greaterThan(0.5);
            expect(find("The USSR launched it in orbit.", "USSR").stretch).to.equal(0.8);
            expect(find(mondrian, "Woogie?").stretch).to.be.greaterThan(0);
        });
        it("The last word before a pause is lengthened", () => {
            expect(find(mondrian, "years.").stretch).to.be.greaterThan(0);
            expect(find(mondrian, "red,").stretch).to.be.greaterThan(0);
        });
    });

    describe("pitch and pauses", () => {
        it("Up before a comma, with a short pause", () => {
            const p: IWordProsody = find(mondrian, "2010s,");
            expect(p.pitch).to.equal(1);
            expect(p.pause).to.equal(1);
        });
        it("Down at the end of a sentence, with a long pause", () => {
            const p: IWordProsody = find(mondrian, "years.");
            expect(p.pitch).to.equal(-0.7);
            expect(p.pause).to.equal(2);
        });
        it("Up at a question mark", () => {
            expect(find(mondrian, "Woogie?").pitch).to.equal(1);
        });
        it("An initial or an abbreviation is not a sentence end", () => {
            const q = "John F. Kennedy met Dr. Seuss in St. Louis today.";
            expect(find(q, "F.").pause).to.equal(0);
            expect(find(q, "Dr.").pause).to.equal(0);
            expect(find(q, "St.").pause).to.equal(0);
            expect(find(q, "today.").pause).to.equal(2);
        });
        it("Words under a guide stay on the line, even before a comma", () => {
            expect(find(mondrian, "Doesburg").pitch).to.equal(0);
            expect(find(mondrian, "Doesburg").pause).to.equal(1);
        });
        it("A stressed word mid-phrase gets a lift", () => {
            expect(find(mondrian, "artist").pitch).to.equal(0.5);
        });
    });

    describe("what isn't read aloud", () => {
        it("Power markers, guides and the end marker get no prosody", () => {
            const texts: string[] = prosodyList(mondrian).map((entry) => entry.text);
            expect(texts.some((text) => text.includes("(*)"))).to.equal(false);
            expect(texts.some((text) => text.includes("lo-RON"))).to.equal(false);
            expect(texts.some((text) => text.includes("■"))).to.equal(false);
        });
    });

    describe("trained model, as drawn", () => {
        const drawn = (text: string, nth = 0): IWordProsody => find(mondrian, text, nth, true);
        it("prosodyOf draws the trained model", () => {
            const words: ITossupWord[] = new Tossup(mondrian, "answer").getWords(format);
            const layout = buildReadingLayout(
                words,
                format.powers.map((power) => power.marker)
            );
            const map = prosodyOf(layout);
            const inputs = readingWords(layout.units);
            const trained: IWordProsody[] = trainedProsody(inputs);
            inputs.forEach((input, index) => expect(map.get(input.word)).to.deep.equal(trained[index]));
        });
        it("The heavy words are the ones that could trip the moderator up", () => {
            const find = (text: string) =>
                prosodyList(ashoka, true).find((entry) => entry.text.replace(/[^\p{L}]/gu, "") === text)!.p;
            for (const risky of ["Chunar", "Chehel", "Zina", "Aramaic", "Yonas", "Kambojas", "Mahinda", "Anuradhapura", "Kalinga"]) {
                expect(find(risky).stress, risky).to.be.at.least(0.5);
            }
            // The words a reader leans on aren't heavy just for that, and plain words stay plain
            expect(find("ruler").stress).to.be.lessThan(0.5);
            expect(find("red").stress).to.be.lessThan(0.5);
            expect(find("coins").stress).to.be.lessThan(0.5);
            // A name is drawn alike all through and isn't set apart as a name
            expect(find("Chehel").stress).to.equal(find("Zina").stress);
            expect(find("Chehel").name).to.equal(undefined);
            // Several in a phrase are all heavy
            expect(find("Yonas").stress).to.be.at.least(0.5);
            expect(find("Kambojas").stress).to.be.at.least(0.5);
        });
        it("A note to players is left as it is", () => {
            const notes = [
                "This man wrote about Chunar. Note to players: this is a trick question about the Chunar fort. For 10 points, name this Mauryan emperor.",
                "This man wrote about Chunar. [Note to players: the word “Mauryan” is not a clue.] For 10 points, name this Mauryan emperor.",
                "This man wrote about Chunar. (NOTE TO PLAYERS: accept either.) For 10 points, name this Mauryan emperor.",
            ];
            for (const question of notes) {
                const texts: string[] = prosodyList(question, true).map((entry) => entry.text);
                // None of the note's words are drawn
                expect(texts.some((text) => /^[[(]?note$/i.test(text) || /^players:?$/i.test(text)), question).to.equal(false);
                // The question around it is still drawn
                expect(texts, question).to.include("Chunar.");
                expect(texts.some((text) => text === "emperor."), question).to.equal(true);
            }
            // How packets write them: in italics, with the question straight after
            for (const question of [
                "<em>Note to players: Description acceptable.</em> <b>Nehemia Levtzion described this ruler as the king.</b> For 10 points, name this person.",
                "<em>Note to players: Description acceptable</em>. <b>Nehemia Levtzion described this ruler as the king.</b> For 10 points, name this person.",
            ]) {
                const texts: string[] = prosodyList(question, true).map((entry) => entry.text);
                expect(texts, question).to.not.include.members(["Note", "players:", "Description"]);
                expect(texts, question).to.include.members(["Nehemia", "Levtzion"]);
            }
            // Only the note is left out: "Mauryan" after it is a word like any other
            expect(prosodyList(notes[0], true).map((entry) => entry.text)).to.include("Mauryan");
        });
        it("'For 10 points' is left plain", () => {
            for (const text of ["For", "10", "points,"]) {
                const p = find(mondrian, text, 0, true);
                expect(p.stress, text).to.equal(0);
                expect(p.soft, text).to.equal(0);
                expect(p.care, text).to.equal(0);
                expect(p.stretch, text).to.equal(0);
                expect(p.pitch, text).to.equal(0);
            }
            // Its comma is still a pause
            expect(find(mondrian, "points,", 0, true).pause).to.equal(1);
            const each = prosodyList("Name these things. For 10 points each, name this thing.", true);
            expect(each.find((entry) => entry.text === "each,")!.p.stress).to.equal(0);
        });
        it("Says little words lightly", () => {
            expect(drawn("of").soft).to.be.greaterThan(0);
            expect(drawn("of").stress).to.equal(0);
            expect(drawn("the").soft).to.be.greaterThan(0);
        });
        it("Takes care over names, numbers and guided words", () => {
            expect(drawn("Laurent").care).to.equal(1);
            expect(drawn("Saint").care).to.equal(1);
            expect(drawn("2022,").care).to.be.greaterThan(0.5);
            expect(drawn("Shapiro").stress + drawn("Shapiro").care).to.be.greaterThan(0.5);
            expect(drawn("history").care).to.be.lessThan(0.5);
        });
        it("Pauses at punctuation, pitch from the rules", () => {
            expect(drawn("years.").pause).to.equal(2);
            expect(drawn("years.").pitch).to.equal(-0.7);
            expect(drawn("2010s,").pause).to.equal(1);
            expect(drawn("2010s,").pitch).to.equal(1);
            // A guided word stays on the line
            expect(drawn("Doesburg").pitch).to.equal(0);
        });
        it("Every value is in range", () => {
            for (const { p } of prosodyList(mondrian, true)) {
                for (const value of [p.stretch, p.care, p.stress, p.soft]) {
                    expect(value).to.be.within(0, 1);
                }
                expect(p.pitch).to.be.within(-1, 1);
            }
        });
    });

    describe("colors and pauses", () => {
        const word = (stress: number, care: number, soft: number, pause: 0 | 1 | 2): IWordProsody => ({
            stretch: care,
            care,
            stress,
            soft,
            pitch: 0,
            pause,
        });
        const colors = prosodyColors(false);
        it("One color per word, the strongest cue first", () => {
            const scale = prosodyScale("subtle");
            expect(prosodyStyle(word(0.9, 1, 0, 0), scale, colors).color).to.equal(colors.emphasis);
            expect(prosodyStyle(word(0.2, 0.8, 0, 0), scale, colors).color).to.equal(undefined);
            expect(prosodyStyle(word(0, 0, 0, 0), scale, colors).color).to.equal(undefined);
        });
        it("Quiet words are drawn like any other: no gray, no fading, no lighter weight", () => {
            for (const scale of [prosodyScale("subtle"), prosodyScale("expressive")]) {
                expect(prosodyStyle(word(0, 0, 1, 0), scale, colors)).to.deep.equal({});
                expect(prosodyStyle(word(0, 0, 1, 0), scale, colors, true)).to.deep.equal({});
                expect(prosodyStyle(word(0, 0, 1, 0), scale)).to.deep.equal({});
            }
        });
        it("A pause is room after the word, as long as the pause", () => {
            const scale = prosodyScale("expressive");
            expect(prosodyStyle(word(0, 0, 0, 0), scale, colors).marginRight).to.equal(undefined);
            expect(prosodyStyle(word(0, 0, 0, 1), scale, colors).marginRight).to.equal("0.35em");
            expect(prosodyStyle(word(0, 0, 0, 2), scale, colors).marginRight).to.equal("0.8em");
            // A break nobody punctuated is shorter than a comma
            expect(prosodyStyle({ ...word(0, 0, 0, 1), gap: 0.25 }, scale, colors).marginRight).to.equal("0.2em");
            // A guided word's guide follows it, so no room is left before the guide
            expect(prosodyStyle({ ...word(0, 1, 0, 1), guided: true }, scale, colors).marginRight).to.equal(undefined);
        });
        it("With the variable font, width and weight replace letter-spacing and the outline", () => {
            const style = prosodyStyle(word(1, 1, 0, 0), prosodyScale("expressive"), colors, true);
            expect(style.fontStretch).to.equal("125%");
            expect(style.fontWeight).to.equal(800);
            // Heavy or not: a word below half strength has no weight at all
            expect(prosodyStyle(word(0.4, 0, 0, 0), prosodyScale("expressive"), colors, true).fontWeight).to.equal(undefined);
            expect(prosodyStyle(word(0.5, 0, 0, 0), prosodyScale("expressive"), colors, true).fontWeight).to.equal(720);
            expect(style.letterSpacing).to.equal(undefined);
            expect(style.WebkitTextStroke).to.equal(undefined);
            // A plain word asks for nothing
            expect(prosodyStyle(word(0, 0, 0, 0), prosodyScale("expressive"), colors, true)).to.deep.equal({});
        });
        it("Pitch can be turned off, leaving the word on the line", () => {
            const raised = { ...word(0, 0, 0, 1), pitch: 1 };
            const scale = prosodyScale("expressive");
            expect(prosodyStyle(raised, scale, colors, true).top).to.equal("-0.2em");
            const flat = prosodyStyle(raised, scale, colors, true, false);
            expect(flat.top).to.equal(undefined);
            expect(flat.position).to.equal(undefined);
            // Nothing else about the word changes
            expect(flat.marginRight).to.equal("0.35em");
        });
        it("Dark mode has its own colors", () => {
            expect(prosodyColors(true).emphasis).to.not.equal(colors.emphasis);
        });
    });

    describe("style", () => {
        it("Off draws nothing", () => {
            expect(prosodyScale("off")).to.equal(undefined);
            expect(prosodyStyle({ stretch: 1, care: 1, stress: 1, soft: 0, pitch: 1, pause: 2 }, undefined)).to.deep.equal({});
        });
        it("Each cue becomes its own property", () => {
            const style = prosodyStyle({ stretch: 1, care: 1, stress: 1, soft: 1, pitch: -1, pause: 2 }, prosodyScale("expressive"));
            expect(style.letterSpacing).to.equal("0.1em");
            expect(style.WebkitTextStroke).to.equal("0.045em currentColor");
            expect(style.top).to.equal("0.2em");
            expect(style.marginRight).to.equal("0.8em");
        });
        it("Subtle mode never fades a word", () => {
            const style = prosodyStyle({ stretch: 0, care: 0, stress: 0, soft: 1, pitch: 0, pause: 0 }, prosodyScale("subtle"));
            expect(style).to.deep.equal({});
        });
    });
});

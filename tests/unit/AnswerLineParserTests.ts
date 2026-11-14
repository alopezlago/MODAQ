import { expect } from "chai";

import { parseFormattedText } from "src/parser/FormattedTextParser";
import { IAnswerBreakdown, parseAnswerLine } from "src/parser/AnswerLineParser";
import type { IFormattedText } from "src/parser/IFormattedText";

const text = (segments: IFormattedText[] | undefined): string => (segments ?? []).map((s) => s.text).join("");

// The breakdown as plain text: [label, items], with " | condition" after an item that has one
function simple(answer: string): [string, string[]][] | undefined {
    const breakdown: IAnswerBreakdown | undefined = parseAnswerLine(
        parseFormattedText(answer, { pronunciationGuideMarkers: ['("', '")'] })
    );
    return breakdown?.groups.map((group) => [
        group.kind,
        group.items.map((item) => text(item.text) + (item.condition ? " | " + text(item.condition) : "")),
    ]);
}

describe("AnswerLineParserTests", () => {
    it("Splits the tonsure answer line like the reference", () => {
        expect(
            simple(
                "<b><u>tonsuring</u></b> [or word forms like <b><u>tonsure</u></b>; accept Celtic <b><u>tonsure</u></b> " +
                    "or Roman <b><u>tonsure</u></b>; prompt on <u>shaving</u> or <u>cutting</u> hair; prompt on " +
                    "<u>deposing</u> or forcing the <u>resignation</u> of a <u>king</u> or <u>monarch</u>] (In the " +
                    "Celtic tonsure, the front of the head back to the ears was shaved.)"
            )
        ).to.deep.equal([
            ["canonical", ["tonsuring"]],
            ["or", ["word forms like tonsure"]],
            ["accept", ["Celtic tonsure", "Roman tonsure"]],
            ["prompt", ["shaving", "cutting hair", "deposing", "forcing the resignation of a king or monarch"]],
        ]);
    });

    it("Keeps the note after the bracket", () => {
        const breakdown = parseAnswerLine(
            parseFormattedText("<b><u>Walcott</u></b> [or Derek Alton <b><u>Walcott</u></b>] (The first line is X.)")
        );
        expect(text(breakdown?.note)).to.equal("(The first line is X.)");
    });

    it("Keeps formatting on each item", () => {
        const breakdown = parseAnswerLine(
            parseFormattedText("<b><u>spike</u></b> [accept the golden <b><u>spike</u></b>]")
        );
        const item = breakdown?.groups[1].items[0].text ?? [];
        expect(item.map((s) => [s.text, s.bolded, s.underlined])).to.deep.equal([
            ["the golden ", false, false],
            ["spike", true, true],
        ]);
    });

    it("A condition keeps its clause whole and is set apart", () => {
        expect(
            simple(
                "<b><u>lemur</u></b>s [prompt on <u>indri</u>s or <u>aye-aye</u>s until read by asking “can you be less " +
                    "specific?”; prompt on <u>primate</u>s until read]"
            )
        ).to.deep.equal([
            ["canonical", ["lemurs"]],
            [
                "prompt",
                ["indris or aye-ayes | until read by asking “can you be less specific?”", "primates | until read"],
            ],
        ]);
        expect(
            simple("<b><u>Northeast</u></b> [accept <b><u>Northeast</u></b> after “Brazil” is read]")?.[1]
        ).to.deep.equal(["accept", ["Northeast | after “Brazil” is read"]]);
        expect(
            simple(
                "<b><u>A</u></b> [accept <b><u>USSR</u></b> or <b><u>Russia</u></b> in place of “Soviet Union”]"
            )?.[1]
        ).to.deep.equal(["accept", ["USSR or Russia | in place of “Soviet Union”"]]);
    });

    it("Splits an a, b, or c list at its commas", () => {
        expect(
            simple("<b><u>twins</u></b> [prompt on <u>sisters</u>, <u>brothers</u>, or <u>siblings</u>]")?.[1]
        ).to.deep.equal(["prompt", ["sisters", "brothers", "siblings"]]);
    });

    it("Keeps descriptions and catch-alls whole", () => {
        expect(
            simple("<b><u>Huns</u></b> [accept anything indicating the language of the Huns or the Xiongnu]")?.[1]
        ).to.deep.equal(["accept", ["anything indicating the language of the Huns or the Xiongnu"]]);
        expect(simple("<b><u>funnels</u></b> [prompt on pointy hats, cones, or similar]")?.[1]).to.deep.equal([
            "prompt",
            ["pointy hats, cones, or similar"],
        ]);
        // Alternatives before a description still split
        expect(
            simple(
                "<b><u>optimization</u></b> [accept <b><u>minimization</u></b> or <b><u>maximization</u></b> or answers " +
                    "describing finding <b><u>minima</u></b> or <b><u>maxima</u></b>]"
            )?.[1]
        ).to.deep.equal(["accept", ["minimization", "maximization", "answers describing finding minima or maxima"]]);
    });

    it("Never splits inside an italic title", () => {
        expect(
            simple(
                "social <b><u>contract</u></b> [accept <em>The Social Contract</em> or <em>On the Social <b><u>Contract</u></b>; " +
                    "or, Principles of Political Right</em>]"
            )?.[1]
        ).to.deep.equal([
            "accept",
            ["The Social Contract", "On the Social Contract; or, Principles of Political Right"],
        ]);
    });

    it("Pools clauses of one kind", () => {
        expect(
            simple(
                "<b><u>Maluku</u></b> [prompt on <u>Spice Islands</u>; anti-prompt on <u>Banda Islands</u>; prompt on " +
                    "<u>Indonesia</u>; reject “Java”]"
            )
        ).to.deep.equal([
            ["canonical", ["Maluku"]],
            ["prompt", ["Spice Islands", "Indonesia"]],
            ["antiPrompt", ["Banda Islands"]],
            ["reject", ["“Java”"]],
        ]);
    });

    it("A clause with no keyword is an alternative", () => {
        expect(simple("<b><u>Helsinki</u></b> [<b><u>Helsingfors</u></b>]")).to.deep.equal([
            ["canonical", ["Helsinki"]],
            ["or", ["Helsingfors"]],
        ]);
    });

    it("Leaves a pronunciation guide with the answer", () => {
        expect(
            simple('Piet <b><u>Mondrian</u></b> ("peet MON-dree-ahn") [or Pieter <b><u>Mondriaan</u></b>]')
        ).to.deep.equal([
            ["canonical", ['Piet Mondrian ("peet MON-dree-ahn")']],
            ["or", ["Pieter Mondriaan"]],
        ]);
    });

    it("Has nothing to break down without a bracket", () => {
        expect(simple("<b><u>Bhutto</u></b>")).to.equal(undefined);
        expect(simple("<b><u>Bhutto</u></b> (The note.)")).to.equal(undefined);
        expect(simple("<b><u>Bhutto</u></b> []")).to.equal(undefined);
    });

    it("Ignores a leading ANSWER:", () => {
        expect(simple("ANSWER: <b><u>jury</u></b> [or <b><u>juries</u></b>]")?.[0]).to.deep.equal([
            "canonical",
            ["jury"],
        ]);
    });
});

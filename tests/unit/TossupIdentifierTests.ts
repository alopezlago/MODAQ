import { expect } from "chai";

import { getTossupIdentifier } from "src/parser/TossupIdentifier";

function expectIdentifier(question: string, expected: string | undefined): void {
    expect(getTossupIdentifier(question)).to.equal(expected, question);
}

describe("TossupIdentifierTests", () => {
    it("Takes the first identifier, not the one at the end", () => {
        expectIdentifier("This person was born in Ohio. For 10 points, name this woman.", "This person");
        expectIdentifier("This object was flown by Lindbergh. For 10 points, name this plane.", "This object");
        expectIdentifier("In 1848, this man wrote a manifesto. Name this German philosopher.", "This man");
    });
    it("Stops at the clue", () => {
        expectIdentifier("This son of a draper became a cardinal. Name this man.", "This son");
        expectIdentifier("This composer's last opera was left unfinished.", "This composer");
        expectIdentifier("This poet famously refused a knighthood.", "This poet");
        expectIdentifier("This king fought at Agincourt.", "This king");
        expectIdentifier("This element forms a green oxide.", "This element");
        expectIdentifier("This novel, set in Dublin, follows Leopold Bloom.", "This novel");
        expectIdentifier("In this novel Jane meets Rochester.", "This novel");
        expectIdentifier("Some of the imagery of this poem include the gardens.", "This poem");
        expectIdentifier("Members of this genus produce a toxin.", "This genus");
    });
    it("Keeps a few words that name it", () => {
        expectIdentifier("This Russian composer wrote The Firebird.", "This Russian composer");
        expectIdentifier("This Supreme Court case was decided in 1954.", "This Supreme Court case");
        expectIdentifier("This type of reaction is catalyzed by acids.", "This type of reaction");
        expectIdentifier("These Greek gods lived on Olympus.", "These Greek gods");
        expectIdentifier("This mountain range grew four centimeters.", "This mountain range");
        expectIdentifier("This British surrealist paid homage to Friedrich.", "This British surrealist");
        expectIdentifier("This important evolutionary biologist notably applied game theory.", "This important evolutionary biologist");
    });
    it("Gives nothing for a long or unclear one", () => {
        expectIdentifier("This prolific late Victorian novelist wrote Middlemarch.", undefined);
        expectIdentifier("A star of this country music show sang at the Opry.", undefined);
        expectIdentifier("This is the largest moon of Saturn.", undefined);
        expectIdentifier("In this way, the treaty ended the war.", undefined);
        expectIdentifier("This led to the fall of Rome.", undefined);
        expectIdentifier("This 16th century Italian painter worked in Venice.", undefined);
        expectIdentifier("No identifier here at all.", undefined);
    });
    it("Skips notes to players", () => {
        expectIdentifier("Description acceptable. During this event, a king was crowned.", "This event");
        expectIdentifier("Two answers required. These two rulers met in battle.", "These two rulers");
        expectIdentifier(
            "Note to players: this question asks for a specific term. This poet wrote Odes.",
            "This poet"
        );
    });
    it("Never takes one from a note to the moderator", () => {
        expectIdentifier("[Note to moderator: this answer is a person.] This city hosted the Olympics.", undefined);
        expectIdentifier("(Moderator: read this slowly.) This city hosted the Olympics.", undefined);
        expectIdentifier("Moderator note: read this slowly. This city hosted the Olympics.", undefined);
        expectIdentifier("Do not read to players. This city hosted the Olympics.", undefined);
        expectIdentifier("<i>Note to moderator: pronounce carefully.</i> This city hosted the Olympics.", undefined);
    });
    it("Leaves out brackets, but not an identifier in them", () => {
        expectIdentifier("This Gödel (GUR-dul) theorem (*) is about arithmetic.", "This Gödel theorem");
        expectIdentifier("A work titled [this artist] Bouncing is by this British artist.", undefined);
        expectIdentifier("This city [Moderator: emphasize] hosted the Olympics.", "This city");
    });
    it("Never takes one from a quotation", () => {
        expectIdentifier("The line “this is my land” opens a poem by this man.", undefined);
        expectIdentifier('A poem says "these hills are mine" about this region.', undefined);
    });
    it("Gives nothing when the question starts with a pronoun or HERE", () => {
        expectIdentifier("His novel features this character, who dies in a duel.", undefined);
        expectIdentifier("It controls calcium. These products are made in it.", undefined);
        expectIdentifier("A riot took place HERE in this national park.", undefined);
    });
    it("Only looks at the first two sentences", () => {
        expectIdentifier("A man sang. A woman danced. A child slept in this city.", undefined);
        expectIdentifier("A man sang. A child slept in this city.", "This city");
    });
    it("Reads markup and a question number", () => {
        expectIdentifier("1. <b>This <u>philosopher</u></b> wrote the Ethics.", "This philosopher");
        expectIdentifier("<b>These animals</b> live in burrows (*) in Australia.", "These animals");
    });
});

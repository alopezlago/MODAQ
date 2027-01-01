import { expect } from "chai";

import * as ErrataDialogController from "src/components/dialogs/ErrataDialogController";
import * as ExportController from "src/components/ExportController";
import * as HostErrataController from "src/components/HostErrataController";
import * as ErrataExport from "src/state/ErrataExport";
import * as ErratumSections from "src/state/ErratumSections";
import * as GameFormats from "src/state/GameFormats";
import { AppState } from "src/state/AppState";
import { Bonus, PacketState, Tossup } from "src/state/PacketState";
import { IErrataExport, IErratumExport } from "src/state/ErrataExport";
import { IErratum, IErratumHighlight } from "src/state/IErratum";
import { ModalVisibilityStatus } from "src/state/ModalVisibilityStatus";
import { Player } from "src/state/TeamState";

const firstTeamPlayer: Player = new Player("Alice", "Alpha", /* isStarter */ true);
const secondTeamPlayer: Player = new Player("Bob", "Beta", /* isStarter */ true);

function createAppStateWithGame(): AppState {
    const appState: AppState = new AppState();

    const packet: PacketState = new PacketState();
    packet.setTossups([
        new Tossup("This is the first tossup.", "first answer", "Packet 1, Tossup 1"),
        new Tossup("This is the second tossup.", "second answer"),
    ]);
    packet.setBonuses([
        new Bonus("This is the first leadin.", [
            { question: "First part", answer: "first part answer", value: 10 },
            { question: "Second part", answer: "second part answer", value: 10 },
        ]),
    ]);
    packet.setName("Packet 1.docx");

    appState.game.addNewPlayers([firstTeamPlayer, secondTeamPlayer]);
    appState.game.loadPacket(packet);
    appState.game.setGameFormat(GameFormats.ACFGameFormat);

    return appState;
}

describe("ErrataTests", () => {
    describe("ErrataState", () => {
        it("setErratum adds an erratum for a question", () => {
            const appState: AppState = new AppState();

            appState.errata.setErratum({
                questionNumber: 3,
                questionType: "tossup",
                thrownOut: false,
                text: "  The answer line is wrong.  ",
            });

            const erratum = appState.errata.getErratum(3, "tossup");
            if (erratum == undefined) {
                throw new Error("No erratum was recorded");
            }

            expect(erratum.text).to.equal("The answer line is wrong.");
            expect(erratum.at).to.not.be.undefined;
            // The tossup and the bonus at the same number are different questions
            expect(appState.errata.getErratum(3, "bonus")).to.be.undefined;
        });

        it("setErratum replaces the erratum for the same question", () => {
            const appState: AppState = new AppState();

            appState.errata.setErratum({ questionNumber: 3, questionType: "tossup", thrownOut: false, text: "First" });
            appState.errata.setErratum({ questionNumber: 3, questionType: "tossup", thrownOut: false, text: "Second" });

            expect(appState.errata.errata.length).to.equal(1);
            expect(appState.errata.getErratum(3, "tossup")?.text).to.equal("Second");
        });

        it("setErratum with blank text keeps the question marked", () => {
            const appState: AppState = new AppState();

            appState.errata.setErratum({ questionNumber: 3, questionType: "tossup", thrownOut: false, text: "First" });
            appState.errata.setErratum({ questionNumber: 3, questionType: "tossup", thrownOut: false, text: "   " });

            expect(appState.errata.errata.length).to.equal(1);
            expect(appState.errata.getErratum(3, "tossup")?.text).to.equal("");
        });

        it("toggleMark marks a question without details, and unmarks it", () => {
            const appState: AppState = new AppState();

            expect(appState.errata.toggleMark(3, "bonus")).to.be.true;
            const erratum = appState.errata.getErratum(3, "bonus");
            expect(erratum?.text).to.equal("");
            expect(erratum?.at).to.not.be.undefined;

            expect(appState.errata.toggleMark(3, "bonus")).to.be.false;
            expect(appState.errata.errata.length).to.equal(0);
        });

        it("toggleMark doesn't unmark an erratum that has details", () => {
            const appState: AppState = new AppState();
            appState.errata.setErratum({ questionNumber: 3, questionType: "tossup", thrownOut: false, text: "Wrong" });

            expect(appState.errata.toggleMark(3, "tossup")).to.be.true;
            expect(appState.errata.getErratum(3, "tossup")?.text).to.equal("Wrong");
        });

        it("setText changes only that erratum's details", () => {
            const appState: AppState = new AppState();
            appState.errata.toggleMark(1, "tossup");
            appState.errata.toggleMark(1, "bonus");

            appState.errata.setText(1, "bonus", "Part 2 is ambiguous ");

            expect(appState.errata.getErratum(1, "bonus")?.text).to.equal("Part 2 is ambiguous ");
            expect(appState.errata.getErratum(1, "tossup")?.text).to.equal("");
        });

        it("getSortedErrata orders by question number, then the tossup before the bonus", () => {
            const appState: AppState = new AppState();

            appState.errata.setErratum({ questionNumber: 2, questionType: "tossup", thrownOut: false, text: "T2" });
            appState.errata.setErratum({ questionNumber: 1, questionType: "tossup", thrownOut: false, text: "T1" });
            appState.errata.setErratum({ questionNumber: 1, questionType: "bonus", thrownOut: false, text: "B1" });

            const texts: string[] = appState.errata.getSortedErrata().map((erratum) => erratum.text);
            expect(texts).to.deep.equal(["T1", "B1", "T2"]);
        });
    });

    describe("ErrataDialogController", () => {
        it("toggleMarkOnCurrentQuestion marks the tossup before it's answered", () => {
            const appState: AppState = createAppStateWithGame();

            ErrataDialogController.toggleMarkOnCurrentQuestion(appState);

            expect(appState.errata.getErratum(1, "tossup")).to.not.be.undefined;
            expect(appState.errata.getErratum(1, "bonus")).to.be.undefined;
            // Marking never opens a dialog; details are added at the end of the round
            expect(appState.uiState.dialogState.visibleDialog).to.equal(ModalVisibilityStatus.None);
        });

        it("toggleMarkOnCurrentQuestion marks the bonus once it's earned", () => {
            const appState: AppState = createAppStateWithGame();
            appState.game.cycles[0].addCorrectBuzz(
                { player: firstTeamPlayer, points: 10, position: 2, isLastWord: false },
                0,
                appState.game.gameFormat,
                0,
                2
            );

            ErrataDialogController.toggleMarkOnCurrentQuestion(appState);

            expect(appState.errata.getErratum(1, "bonus")).to.not.be.undefined;
            expect(appState.errata.getErratum(1, "tossup")).to.be.undefined;
        });

        it("toggleMarkOnCurrentQuestion again unmarks the question", () => {
            const appState: AppState = createAppStateWithGame();

            ErrataDialogController.toggleMarkOnCurrentQuestion(appState);
            ErrataDialogController.toggleMarkOnCurrentQuestion(appState);

            expect(appState.errata.errata.length).to.equal(0);
        });

        it("finishing the round with errata opens the review instead of the export", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(2, "tossup");

            ExportController.finishRound(appState);

            expect(appState.uiState.dialogState.visibleDialog).to.equal(ModalVisibilityStatus.Errata);
        });

        it("finishing the round without errata goes straight to the export", () => {
            const appState: AppState = createAppStateWithGame();

            ExportController.finishRound(appState);

            expect(appState.uiState.dialogState.visibleDialog).to.equal(ModalVisibilityStatus.ExportToJson);
        });

        it("continueToExport keeps the details and moves on to the export", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(2, "tossup");
            ExportController.finishRound(appState);

            ErrataDialogController.changeText(appState, 2, "tossup", "Should accept 'second'.");
            ErrataDialogController.continueToExport(appState);

            expect(appState.errata.getErratum(2, "tossup")?.text).to.equal("Should accept 'second'.");
            expect(appState.uiState.dialogState.visibleDialog).to.equal(ModalVisibilityStatus.ExportToJson);
        });

        it("removeErratum removes the erratum from the review", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(1, "tossup");
            ExportController.finishRound(appState);

            ErrataDialogController.removeErratum(appState, 1, "tossup");

            expect(appState.errata.errata.length).to.equal(0);
        });
    });

    describe("ErrataExport", () => {
        it("no errata means no export", () => {
            const appState: AppState = createAppStateWithGame();

            expect(ErrataExport.createErrataExport(appState, 3)).to.be.undefined;
        });

        it("a tossup erratum names the question and includes its text", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.setErratum({
                questionNumber: 1,
                questionType: "tossup",
                thrownOut: false,
                text: "Should also accept 'the first'.",
            });

            const errataExport: IErrataExport | undefined = ErrataExport.createErrataExport(appState, 3);
            if (errataExport == undefined) {
                throw new Error("Nothing was exported");
            }

            expect(errataExport.type).to.equal("modaq-errata");
            expect(errataExport.round).to.equal(3);
            expect(errataExport.packetName).to.equal("Packet 1.docx");
            expect(errataExport.teams).to.deep.equal(["Alpha", "Beta"]);
            expect(errataExport.errata.length).to.equal(1);

            const erratum: IErratumExport = errataExport.errata[0];
            expect(erratum.question).to.equal("Tossup 1");
            expect(erratum.questionType).to.equal("tossup");
            expect(erratum.questionNumber).to.equal(1);
            expect(erratum.errata).to.equal("Should also accept 'the first'.");
            expect(erratum.questionText).to.equal("This is the first tossup.");
            expect(erratum.answer).to.equal("first answer");
            expect(erratum.metadata).to.equal("Packet 1, Tossup 1");
            expect(erratum.recordedAt).to.not.be.undefined;
        });

        it("a bonus erratum includes the leadin and every part", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.setErratum({
                questionNumber: 1,
                questionType: "bonus",
                thrownOut: false,
                text: "Part 1 is unanswerable.",
            });

            const errataExport: IErrataExport | undefined = ErrataExport.createErrataExport(appState, 3);
            if (errataExport == undefined) {
                throw new Error("Nothing was exported");
            }

            const erratum: IErratumExport = errataExport.errata[0];
            expect(erratum.question).to.equal("Bonus 1");
            expect(erratum.questionText).to.equal(
                "This is the first leadin.\n[1] First part\n[2] Second part"
            );
            expect(erratum.answer).to.equal("[1] first part answer\n[2] second part answer");
        });

        it("a question that isn't in the packet still exports its erratum", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.setErratum({
                questionNumber: 21,
                questionType: "tossup",
                thrownOut: false,
                text: "A tiebreaker had an error.",
            });

            const errataExport: IErrataExport | undefined = ErrataExport.createErrataExport(appState, 3);
            if (errataExport == undefined) {
                throw new Error("Nothing was exported");
            }

            const erratum: IErratumExport = errataExport.errata[0];
            expect(erratum.question).to.equal("Tossup 21");
            expect(erratum.errata).to.equal("A tiebreaker had an error.");
            expect(erratum.questionText).to.be.undefined;
            expect(erratum.answer).to.be.undefined;
        });

        it("the filename identifies the round and teams", () => {
            const appState: AppState = createAppStateWithGame();

            expect(ErrataExport.getErrataFilename(appState, 3)).to.equal("Round_3_Alpha_Beta_Errata.json");
        });
    });

    describe("Categories and highlights", () => {
        const highlight: IErratumHighlight = { section: "question", startWord: 3, endWord: 4, text: "first tossup." };

        it("toggleCategory picks a category, and picking it again unpicks it", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(1, "tossup");

            ErrataDialogController.toggleCategory(appState, 1, "tossup", "fengShui");
            expect(appState.errata.getErratum(1, "tossup")?.categories).to.deep.equal(["fengShui"]);

            ErrataDialogController.toggleCategory(appState, 1, "tossup", "fengShui");
            expect(appState.errata.getErratum(1, "tossup")?.categories).to.deep.equal([]);
        });

        it("categories can be combined, and stay in the order they're offered", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(1, "tossup");

            ErrataDialogController.toggleCategory(appState, 1, "tossup", "fengShui");
            ErrataDialogController.toggleCategory(appState, 1, "tossup", "factualError");

            expect(appState.errata.getErratum(1, "tossup")?.categories).to.deep.equal(["factualError", "fengShui"]);
        });

        it("addHighlight adds a highlight once, and removeHighlight removes it", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(1, "tossup");

            ErrataDialogController.addHighlight(appState, 1, "tossup", highlight);
            ErrataDialogController.addHighlight(appState, 1, "tossup", { ...highlight });
            expect(appState.errata.getErratum(1, "tossup")?.highlights).to.deep.equal([highlight]);

            ErrataDialogController.removeHighlight(appState, 1, "tossup", 0);
            expect(appState.errata.getErratum(1, "tossup")?.highlights).to.deep.equal([]);
        });

        it("toggleMark doesn't unmark a question with a category or a highlight", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(1, "tossup");
            ErrataDialogController.toggleCategory(appState, 1, "tossup", "grammar");
            appState.errata.toggleMark(2, "tossup");
            ErrataDialogController.addHighlight(appState, 2, "tossup", highlight);

            expect(appState.errata.toggleMark(1, "tossup")).to.be.true;
            expect(appState.errata.toggleMark(2, "tossup")).to.be.true;
            expect(appState.errata.errata).to.have.length(2);
        });

        it("setErrata copies categories and highlights, so the caller's objects can't change the state", () => {
            const appState: AppState = createAppStateWithGame();
            const errata: IErratum[] = [
                {
                    questionNumber: 1,
                    questionType: "tossup",
                    thrownOut: false,
                    text: "",
                    categories: ["grammar"],
                    highlights: [{ ...highlight }],
                },
            ];

            appState.errata.setErrata(errata);
            errata[0].categories?.push("other");
            if (errata[0].highlights != undefined) {
                errata[0].highlights[0].text = "changed";
            }

            expect(appState.errata.getErratum(1, "tossup")?.categories).to.deep.equal(["grammar"]);
            expect(appState.errata.getErratum(1, "tossup")?.highlights).to.deep.equal([highlight]);
        });
    });

    describe("ErratumSections", () => {
        it("a tossup has its question and answer", () => {
            const appState: AppState = createAppStateWithGame();

            const sections: ErratumSections.IErratumSection[] = ErratumSections.getErratumSections(
                appState.game.packet,
                appState.game.gameFormat,
                1,
                "tossup"
            );

            expect(sections.map((section) => section.id)).to.deep.equal(["question", "answer"]);
            expect(sections[0].words.map(ErratumSections.getWordText)).to.deep.equal([
                "This",
                "is",
                "the",
                "first",
                "tossup.",
            ]);
            expect(sections[1].isAnswer).to.be.true;
        });

        it("a bonus has its leadin, and each part's question and answer", () => {
            const appState: AppState = createAppStateWithGame();

            const sections: ErratumSections.IErratumSection[] = ErratumSections.getErratumSections(
                appState.game.packet,
                appState.game.gameFormat,
                1,
                "bonus"
            );

            expect(sections.map((section) => section.id)).to.deep.equal([
                "leadin",
                "part1",
                "part1Answer",
                "part2",
                "part2Answer",
            ]);
            expect(sections[1].value).to.equal(10);
        });

        it("a question that isn't in the packet has no sections", () => {
            const appState: AppState = createAppStateWithGame();

            const sections: ErratumSections.IErratumSection[] = ErratumSections.getErratumSections(
                appState.game.packet,
                appState.game.gameFormat,
                9,
                "tossup"
            );

            expect(sections).to.be.empty;
        });

        it("getHighlightedText joins the words in either order", () => {
            const appState: AppState = createAppStateWithGame();
            const section: ErratumSections.IErratumSection = ErratumSections.getErratumSections(
                appState.game.packet,
                appState.game.gameFormat,
                1,
                "tossup"
            )[0];

            expect(ErratumSections.getHighlightedText(section, 3, 4)).to.equal("first tossup.");
            expect(ErratumSections.getHighlightedText(section, 4, 3)).to.equal("first tossup.");
        });

        it("getSectionLabel names each kind of section", () => {
            expect(ErratumSections.getSectionLabel("question")).to.equal("Question");
            expect(ErratumSections.getSectionLabel("leadin")).to.equal("Leadin");
            expect(ErratumSections.getSectionLabel("part2")).to.equal("Part 2");
            expect(ErratumSections.getSectionLabel("part2Answer")).to.equal("Part 2 answer");
        });
    });

    describe("ErrataExport with categories and highlights", () => {
        it("categories and highlights are exported with their labels", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(1, "bonus");
            ErrataDialogController.toggleCategory(appState, 1, "bonus", "incompleteAnswerLine");
            ErrataDialogController.toggleCategory(appState, 1, "bonus", "fengShui");
            ErrataDialogController.addHighlight(appState, 1, "bonus", {
                section: "part2Answer",
                startWord: 0,
                endWord: 2,
                text: "second part answer",
            });

            const errataExport: IErrataExport | undefined = ErrataExport.createErrataExport(appState, 1);

            expect(errataExport?.errata[0].categories).to.deep.equal(["Incomplete answer line", "Feng shui"]);
            expect(errataExport?.errata[0].highlights).to.deep.equal([
                { section: "Part 2 answer", text: "second part answer" },
            ]);
        });

        it("an erratum without categories or highlights doesn't have those fields", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.toggleMark(1, "tossup");

            const errataExport: IErrataExport | undefined = ErrataExport.createErrataExport(appState, 1);

            expect(errataExport?.errata[0]).to.not.have.property("categories");
            expect(errataExport?.errata[0]).to.not.have.property("highlights");
        });
    });

    describe("HostErrataController", () => {
        const hostErrata: IErratum[] = [
            { questionNumber: 1, questionType: "tossup", thrownOut: false, text: "Wrong date", at: 1 },
        ];
        const savedErrata: IErratum[] = [
            { questionNumber: 2, questionType: "tossup", thrownOut: false, text: "Saved locally", at: 2 },
        ];

        it("host errata replace the restored ones", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.setErrata(savedErrata);
            appState.uiState.setHostErrata(hostErrata);

            const dispose: () => void = HostErrataController.watchHostErrata(appState);

            expect(appState.errata.errata).to.deep.equal(hostErrata);
            dispose();
        });

        it("without host errata, the restored ones are kept", () => {
            const appState: AppState = createAppStateWithGame();
            appState.errata.setErrata(savedErrata);

            const dispose: () => void = HostErrataController.watchHostErrata(appState);

            expect(appState.errata.errata).to.deep.equal(savedErrata);
            dispose();
        });

        it("a new list from the host is adopted", () => {
            const appState: AppState = createAppStateWithGame();
            const dispose: () => void = HostErrataController.watchHostErrata(appState);

            appState.uiState.setHostErrata(hostErrata);

            expect(appState.errata.errata).to.deep.equal(hostErrata);
            dispose();
        });

        it("passing the same list again keeps the moderator's changes", () => {
            const appState: AppState = createAppStateWithGame();
            appState.uiState.setHostErrata(hostErrata);
            const dispose: () => void = HostErrataController.watchHostErrata(appState);

            ErrataDialogController.toggleMark(appState, 2, "bonus");
            appState.uiState.setHostErrata(hostErrata);

            expect(appState.errata.errata).to.have.length(2);
            expect(appState.errata.getErratum(2, "bonus")).to.not.be.undefined;
            dispose();
        });

        it("starting a new game re-seeds the host's errata", () => {
            const appState: AppState = createAppStateWithGame();
            appState.uiState.setHostErrata(hostErrata);
            const dispose: () => void = HostErrataController.watchHostErrata(appState);

            appState.game.clear();
            appState.errata.clear();
            const packet: PacketState = new PacketState();
            packet.setTossups([new Tossup("A new tossup.", "new answer")]);
            appState.game.loadPacket(packet);

            expect(appState.errata.errata).to.deep.equal(hostErrata);
            dispose();
        });

        it("the host is told about the moderator's changes, not the errata it passed in", () => {
            const appState: AppState = createAppStateWithGame();
            const reported: IErratum[][] = [];
            appState.uiState.setOnErrataChange((errata) => reported.push(errata));
            appState.uiState.setHostErrata(hostErrata);
            const dispose: () => void = HostErrataController.watchHostErrata(appState);

            expect(reported).to.be.empty;

            ErrataDialogController.toggleMark(appState, 2, "bonus");

            expect(reported).to.have.length(1);
            expect(reported[0]).to.have.length(2);
            dispose();
        });

        it("stops after being disposed", () => {
            const appState: AppState = createAppStateWithGame();
            const reported: IErratum[][] = [];
            appState.uiState.setOnErrataChange((errata) => reported.push(errata));
            const dispose: () => void = HostErrataController.watchHostErrata(appState);
            dispose();

            appState.uiState.setHostErrata(hostErrata);
            ErrataDialogController.toggleMark(appState, 2, "bonus");

            expect(appState.errata.getErratum(1, "tossup")).to.be.undefined;
            expect(reported).to.be.empty;
        });
    });
});

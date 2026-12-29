import { assertNever } from "@fluentui/react";
import { makeAutoObservable } from "mobx";
import type { ProsodyMode } from "../components/Prosody";
import { ignore } from "mobx-sync";

import * as GameFormats from "./GameFormats";
import { ITossupProtestEvent, IBonusProtestEvent } from "./Events";
import {
    IPendingFromSheetsNewGameState,
    IPendingNewGame,
    IPendingQBJRegistrationNewGameState,
    PendingGameType,
} from "./IPendingNewGame";
import { PacketState } from "./PacketState";
import { Player } from "./TeamState";
import { SheetState } from "./SheetState";
import { IStatus } from "../IStatus";
import { IPendingSheet } from "./IPendingSheet";
import { Cycle } from "./Cycle";
import { DialogState } from "./DialogState";
import { IGameFormat } from "./IGameFormat";
import { BuzzMenuState } from "./BuzzMenuState";
import { ICustomExport } from "./CustomExport";
import { ModalVisibilityStatus } from "./ModalVisibilityStatus";
import { IPacketParseStatus } from "./IPacketParseStatus";
import { IPacket } from "./IPacket";
import { IHostSettings } from "./IHostSettings";
import { IModeratorShortcuts, resolveShortcuts } from "./ModeratorShortcuts";
import { loadPhoneViewChoice, PhoneViewChoice, savePhoneViewChoice } from "./PhoneView";

// TODO: Look into breaking this up into individual UI component states. Lots of pendingX fields, which could be in
// their own (see CustomizeGameFormatDialogState)
// Alternatively, keep certain component-local states in the component state, and only store values that could be used
// outside of that component here.

const DefaultFontFamily = "Times New Roman, -apple-system, BlinkMacSystemFont, Roboto, Helvetica Neue, serif";

// How many blank competitor entries an individual game starts with. IPNCT rooms typically hold eight to ten
// players, and the reader can add more (up to the format's maximum) or leave the extras blank.
const defaultIndividualPlayerCount = 8;

/** What the host's buzzer lets MODAQ do about the buzz being judged */
export interface IHostBuzzer {
    /** How many are in the queue, the one being judged included */
    queueCount: number;

    /** Hand the buzzer on without scoring: they withdrew */
    onWithdraw?: () => void;

    /** Take the buzz back as an accident: they can buzz again */
    onClear?: () => void;

    /** Put back the buzz let go of at (or after) this time */
    onRestore?: (since: number) => void;
}

export class UIState {
    @ignore
    public buildVersion: string | undefined;

    // The player the host's buzzer says is answering right now (Klaxon's
    // latency-fair winner, linked to a MODAQ player). Purely a convenience for
    // the buzz menu, which lists them first; the full roster stays listed.
    @ignore
    public buzzedInPlayer: { name: string; teamName: string } | undefined;

    // The rest of what the host's buzzer knows about the buzz being judged: how
    // many are still waiting behind the player who has the floor, and how to
    // hand the buzzer on without scoring anything (a withdrawn buzz). MODAQ on
    // its own has neither — there is no queue in a game it runs by itself.
    @ignore
    public hostBuzzer: IHostBuzzer | undefined;

    // The phone view is on screen: the question alone, laid out for a phone (see components/phone). Reading then goes
    // one question at a time, whatever that setting says.
    @ignore
    public phoneView: boolean;

    // What this device was told about the phone view. Undefined: it comes up by itself on a small screen. Kept by the
    // device, apart from the other settings, which follow a moderator's account to their laptop (see PhoneView.ts).
    @ignore
    public phoneViewChoice: PhoneViewChoice | undefined;

    // TODO: Should we also include the Cycle? This would simplify anything that needs access to the cycle
    public cycleIndex: number;

    @ignore
    public dialogState: DialogState;

    public fontFamily: string;

    @ignore
    public isEditingCycleIndex: boolean;

    @ignore
    public selectedWordIndex: number;

    @ignore

    @ignore
    public customExportOptions: ICustomExport | undefined;

    @ignore
    public customExportIntervalId: number | undefined;

    @ignore
    public customExportStatus: string | undefined;

    @ignore
    public exportRoundNumber: number;

    // Default should be to always show bonuses. This setting didn't exist before, so use hide instead of show
    public hideBonusOnDeadTossup: boolean;

    @ignore
    public hideNewGame: boolean;

    // Host-supplied settings that gate host-managed UI behavior (backup-only export, QBJ-only export
    // dialog, restricted roster changes, host-managed game format, host product name). setHostSettings
    // normalizes the boolean flags to false so reads don't have to handle undefined.
    @ignore
    public hostSettings: IHostSettings;

    // Injected by the host. If provided, switches the Add Questions dialog to secret-code lookup mode: given a
    // secret code entered there, resolves to the replacement question packet, or an IStatus describing why the
    // lookup failed.
    @ignore
    public onFetchQuestionById: ((id: string) => Promise<IPacket | IStatus>) | undefined;

    @ignore
    public importGameStatus: IStatus | undefined;

    public packetFilename: string | undefined;

    @ignore
    public packetParseStatus: IPacketParseStatus | undefined;

    @ignore
    public pendingBonusProtestEvent?: IBonusProtestEvent;

    @ignore
    public pendingNewGame?: IPendingNewGame;

    @ignore
    public pendingSheet?: IPendingSheet;

    @ignore
    public pendingTossupProtestEvent?: ITossupProtestEvent;

    // Default should be to show the clock. This setting didn't exist before, so use hide instead of show
    public isClockHidden: boolean;

    // Default should be to show the event log. This setting didn't exist before, so use hide instead of show
    public isEventLogHidden: boolean;

    // Default should be to show the export status. This setting didn't exist before, so use hide instead of show
    public isCustomExportStatusHidden: boolean;

    // Default should be to show the packet name. This setting didn't exist before, so use hide instead of show
    public isPacketNameHidden: boolean;

    // Default should be to have it horizontal.
    public isScoreVertical: boolean;

    // Default should be to highlight answered bonuses
    public noBonusHighlight: boolean;

    // When true, listen to the microphone and move the buzz point as the reader reads the tossup
    public trackReaderWithMicrophone: boolean;

    // When true, buzzes are recorded with the original buzz menu (a dropdown on the word) instead of the player pad
    public useBuzzMenu: boolean;

    public buzzMenuState: BuzzMenuState;



    // When true, microphone tracking highlights where the reader is while they read. By default the reader's
    // position is tracked in the background and only shown when the user presses Space (the buzz shortcut).
    public showReaderPositionWhileReading: boolean;

    // When true, the highlight shown while reading (see showReaderPositionWhileReading) moves to the reader's
    // position immediately, instead of waiting for the reading to pause. More responsive, but it jitters with
    // the recognizer's bursts.
    public instantReaderHighlight: boolean;

    // Words to offset the buzz point from the reader's detected position when pressing Space (-4 to +4). Lets
    // the user compensate for recognition lag/lead so the buzz lands on the right word. 0 means no offset.
    public buzzPointWordOffset: number;

    // When true, YAPP2 pronunciation anchors (the <pg>-tagged words a guide is coming for) are drawn like any
    // other word, instead of being colored maroon. The guides themselves still read as usual.
    public hidePronunciationAnchors: boolean;

    // Experimental: start every clue of a tossup on its own line, with a hanging indent
    public clueLines: boolean;

    // In clue lines, also start a clue inside a sentence where the clue-split model finds one
    public clueLinesSplitSentences: boolean;

    // Draw pronunciation guides small above the word(s) they cover instead of in parentheses after them
    public pronunciationGuidesAbove: boolean;

    // The size of those guides, relative to the question text
    public pronunciationGuideAboveSize: number;

    // Those guides shown in IPA, converted from the packet's respelling
    public pronunciationGuidesIpa: boolean;

    // Show a guide on every mention of its word in the question, not only where the packet has it (RepeatedGuides.ts)
    public repeatPronunciationGuides: boolean;

    // When true, marking a tossup correct scrolls the bonus to the top of the view
    public scrollToBonusOnCorrect: boolean;

    // The moderator's own keys for buzzing, the player pad, errata and moving between questions
    public moderatorShortcuts: IModeratorShortcuts;

    // Answer lines broken into one acceptable answer per line under labels (accept, prompt on, ...): off, behind a
    // toggle that starts closed, or always open
    public answerBreakdown: AnswerBreakdownMode;

    // Experimental: tossup words drawn the way they're said (Kermit-style prosody: wider = slower, heavier = louder,
    // higher or lower = pitch), subtly or expressively. Off by default.
    public prosody: ProsodyMode;

    // With prosody on: color the cues (emphasis, care, quiet words) and mark pauses with "/" and "//". On by default.
    public prosodyColor: boolean;

    // With prosody on: draw width and weight with a variable font (Roboto Flex, loaded by the host page) instead of
    // letter-spacing and an outline on the question font. On by default; without the font the question font shows.
    public prosodyFont: boolean;

    // With prosody on: raise words before a comma and lower them at a stop. On by default.
    public prosodyPitch: boolean;

    // Experimental: the question alone, full screen and large, until the reader exits (Escape). Only for this visit:
    // it isn't remembered, so a reload never leaves someone in a view they didn't ask for.
    public focusMode: boolean;

    // The most times larger the question is drawn in focus mode (device-local); it's drawn smaller when that wouldn't
    // fit the window, so the tossup never scrolls
    public focusScale: number;

    // How many times larger the question is drawn in focus mode so that it fits (set by the focus view as it
    // measures; undefined until then)
    public focusFit: number | undefined;

    // When true, the reader sees one question at a time -- the tossup, then its bonus only if the tossup was
    // converted -- instead of the tossup and bonus together. Previous/Next walk that reading order.
    public oneQuestionAtATime: boolean;

    // In that mode, whether the current step is the cycle's bonus rather than its tossup. Meaningless when the
    // cycle has no bonus to read, so read it through CycleChooserController rather than on its own.
    public showingBonus: boolean;

    // When true, show diagnostics for the microphone tracking (engine, status, last heard words, and the reader's
    // position).
    @ignore
    public showReaderFollowerDebug: boolean;

    // Experimental: record this screen's question, ruling and reading times for a post-round scorecard (only
    // offered when the host asks; see IHostSettings.offerRoundScorecard and scorecard/RoundTiming.ts)
    public roundScorecard: boolean;

    @ignore
    public readerFollowerEngine: string | undefined;

    @ignore
    public readerFollowerStatus: string | undefined;

    @ignore
    public readerFollowerTranscript: string | undefined;

    // Where the reader currently is, before the pause delay moves the buzz point there
    @ignore
    public readerFollowerLivePosition: number;

    // The last event that made the buzz point update immediately (buzz sound, "correct"/"incorrect"/etc.)
    @ignore
    public readerFollowerLastCue: string | undefined;


    // Set while the moderator is placing the buzz point with the keyboard: Space picks a starting word, the arrow
    // keys move it, and Space again opens the buzz menu there
    @ignore
    public buzzPointPlacement: IBuzzPointPlacement | undefined;

    // Open while the moderator is noting an erratum with the keyboard (E, then a number for the kind of error)
    @ignore
    public errataPad: IErrataPad | undefined;

    // What the errata pad just noted, shown for a moment after it closes
    @ignore
    public errataNotice: string | undefined;

    // Incremented to make microphone tracking restart (e.g. after a faster speech model was installed)
    @ignore
    public readerFollowerRestartCount: number;

    // The buzz just recorded from the player pad, shown briefly so it's clear who got it right or wrong
    @ignore
    public buzzFeedback: IBuzzFeedback | undefined;

    public pronunciationGuideColor: string | undefined;

    public questionFontColor: string | undefined;

    public questionFontSize: number;

    public sheetsState: SheetState;

    public useDarkMode: boolean;

    public yappServiceUrl: string | undefined;

    // An optional "where do I get a packet file?" link the host supplies, shown
    // under the packet picker. The host owns the wording and the address.
    public packetParserLink: IPacketParserLink | undefined;

    constructor() {
        makeAutoObservable(this);

        this.buildVersion = undefined;
        this.cycleIndex = 0;
        this.dialogState = new DialogState();
        this.isEditingCycleIndex = false;
        this.selectedWordIndex = -1;
        this.customExportOptions = undefined;
        this.customExportIntervalId = undefined;
        this.customExportStatus = undefined;
        this.exportRoundNumber = 1;
        this.hideBonusOnDeadTossup = false;
        this.hideNewGame = false;
        this.hostSettings = {
            promptBeforeExport: false,
            onlyAllowQbjExport: false,
            restrictRosterChanges: false,
            disableChangeFormat: false,
            hostManagesGames: false,
            productName: undefined,
        };
        this.onFetchQuestionById = undefined;

        // Default to Fabric UI's default font (Segoe UI), then Times New Roman
        this.fontFamily = DefaultFontFamily;

        this.isClockHidden = false;
        this.isEventLogHidden = false;
        this.isPacketNameHidden = false;
        this.isCustomExportStatusHidden = false;
        this.isScoreVertical = false;
        this.importGameStatus = undefined;
        this.noBonusHighlight = false;
        this.packetFilename = undefined;
        this.packetParseStatus = undefined;
        this.pendingBonusProtestEvent = undefined;
        this.pendingNewGame = undefined;
        this.pendingSheet = undefined;
        this.pendingTossupProtestEvent = undefined;
        this.trackReaderWithMicrophone = false;
        this.useBuzzMenu = false;
        this.buzzMenuState = {
            clearSelectedWordOnClose: true,
            visible: false,
            selectedPlayerIndex: undefined,
            entryCycle: 0,
        };
        this.showReaderPositionWhileReading = false;
        this.instantReaderHighlight = false;
        this.buzzPointWordOffset = 0;
        this.showReaderFollowerDebug = false;
        this.roundScorecard = false;
        this.hidePronunciationAnchors = false;
        this.clueLines = false;
        this.clueLinesSplitSentences = true;
        this.pronunciationGuidesAbove = false;
        this.pronunciationGuideAboveSize = 0.75;
        this.pronunciationGuidesIpa = false;
        this.repeatPronunciationGuides = true;
        this.scrollToBonusOnCorrect = false;
        this.moderatorShortcuts = resolveShortcuts(undefined);
        this.answerBreakdown = "off";
        this.prosody = "off";
        this.prosodyColor = true;
        this.prosodyFont = true;
        this.prosodyPitch = true;
        this.focusMode = false;
        this.phoneView = false;
        this.phoneViewChoice = loadPhoneViewChoice();
        this.focusScale = 3.5;
        this.focusFit = undefined;
        this.oneQuestionAtATime = false;
        this.showingBonus = false;
        this.readerFollowerEngine = undefined;
        this.readerFollowerStatus = undefined;
        this.readerFollowerTranscript = undefined;
        this.readerFollowerLivePosition = -1;
        this.readerFollowerLastCue = undefined;
        this.buzzPointPlacement = undefined;
        this.errataPad = undefined;
        this.errataNotice = undefined;
        this.readerFollowerRestartCount = 0;
        this.buzzFeedback = undefined;
        this.useDarkMode = false;
        this.yappServiceUrl = undefined;
        this.packetParserLink = undefined;

        // These are defined by the theme if not set explicitly
        this.pronunciationGuideColor = undefined;
        this.questionFontColor = undefined;
        // The default font size is 16px
        this.questionFontSize = 16;
        this.sheetsState = new SheetState();
    }

    // Individual games start with the smallest roster the rules allow, and the reader adds the rest
    private static createIndividualPlayers(): Player[] {
        const players: Player[] = [];
        for (let i = 0; i < defaultIndividualPlayerCount; i++) {
            players.push(new Player("", "", /* isStarter */ true));
        }

        return players;
    }

    // Replace every manual roster at once, for a host that already knows the teams (see ModaqControl's
    // newGameOnLoad.teams). Creates the pending game if there isn't one, so it can be called before the dialog
    // opens. Takes as many teams as the format allows, so a host can seed a three- or eight-way game.
    public setPendingNewGameManualTeams(...teamPlayers: Player[][]): void {
        if (this.pendingNewGame == undefined) {
            this.createPendingNewGame();
        }
        if (this.pendingNewGame?.type !== PendingGameType.Manual) {
            return;
        }
        const limit: number = GameFormats.getMaximumTeamCount(this.pendingNewGame.gameFormat);
        this.pendingNewGame.manual.teamPlayers = teamPlayers.slice(0, limit);
    }

    public addPlayerToTeamInPendingNewGame(teamIndex: number, player: Player): void {
        if (this.pendingNewGame?.type === PendingGameType.Manual) {
            this.pendingNewGame.manual.teamPlayers[teamIndex]?.push(player);
        }
    }

    public addPlayerToFirstTeamInPendingNewGame(player: Player): void {
        this.addPlayerToTeamInPendingNewGame(0, player);
    }

    public addPlayerToSecondTeamInPendingNewGame(player: Player): void {
        this.addPlayerToTeamInPendingNewGame(1, player);
    }

    // Another side to the game, with one empty row for the reader to fill in.
    // Refuses to go past what the format allows.
    public addTeamToPendingNewGame(): void {
        if (this.pendingNewGame?.type !== PendingGameType.Manual) {
            return;
        }
        const teams: Player[][] = this.pendingNewGame.manual.teamPlayers;
        if (teams.length >= GameFormats.getMaximumTeamCount(this.pendingNewGame.gameFormat)) {
            return;
        }
        teams.push([new Player("", `Team ${teams.length + 1}`, /* isStarter */ true)]);
    }

    // A game needs two sides, so the last two cannot be removed.
    public removeTeamFromPendingNewGame(teamIndex: number): void {
        if (this.pendingNewGame?.type !== PendingGameType.Manual) {
            return;
        }
        const teams: Player[][] = this.pendingNewGame.manual.teamPlayers;
        if (teams.length <= 2 || teamIndex < 0 || teamIndex >= teams.length) {
            return;
        }
        teams.splice(teamIndex, 1);
    }

    // Each competitor in an individual game is their own one-player team, so their team name follows their name
    public addIndividualPlayerToPendingNewGame(): void {
        if (this.pendingNewGame?.type !== PendingGameType.Manual) {
            return;
        }

        const individualPlayers: Player[] = this.pendingNewGame.manual.individualPlayers;
        if (individualPlayers.length >= GameFormats.getMaximumTeamCount(this.pendingNewGame.gameFormat)) {
            return;
        }

        individualPlayers.push(new Player("", "", /* isStarter */ true));
    }

    public removeIndividualPlayerFromPendingNewGame(player: Player): void {
        if (this.pendingNewGame?.type === PendingGameType.Manual) {
            this.pendingNewGame.manual.individualPlayers = this.pendingNewGame.manual.individualPlayers.filter(
                (p) => p !== player
            );
        }
    }

    public clearPacketStatus(): void {
        this.packetParseStatus = undefined;
    }

    public clearPendingNewGameRegistrationStatus(): void {
        if (this.pendingNewGame?.type !== PendingGameType.QBJRegistration) {
            return;
        }

        this.pendingNewGame.registration.errorMessage = undefined;
    }

    public createPendingNewGame(): void {
        if (this.pendingNewGame == undefined) {
            // A game starts with the two sides nearly every game has; the
            // dialog adds more when the format allows them.
            const teamPlayers: Player[][] = [1, 2].map((teamNumber) => {
                const players: Player[] = [];
                for (let i = 0; i < 4; i++) {
                    players.push(new Player("", `Team ${teamNumber}`, /* isStarter */ true));
                }
                return players;
            });

            this.pendingNewGame = {
                packet: new PacketState(),
                type: PendingGameType.Manual,
                gameFormat: GameFormats.StandardPowersMACFGameFormat,
                manual: {
                    teamPlayers,
                    individualPlayers: UIState.createIndividualPlayers(),
                },
            };
        } else {
            this.pendingNewGame = {
                ...this.pendingNewGame,
                packet: new PacketState(),
            };

            switch (this.pendingNewGame.type) {
                case PendingGameType.Manual:
                    this.pendingNewGame = {
                        ...this.pendingNewGame,
                        manual: {
                            ...this.pendingNewGame.manual,
                            // Older persisted pending games predate individual formats
                            individualPlayers:
                                this.pendingNewGame.manual.individualPlayers ?? UIState.createIndividualPlayers(),
                            cycles: undefined,
                        },
                    };

                    break;
                case PendingGameType.QBJRegistration:
                    this.pendingNewGame = {
                        ...this.pendingNewGame,
                        registration: {
                            ...this.pendingNewGame.registration,
                            cycles: undefined,
                        },
                    };
                    break;
                case PendingGameType.TJSheets:
                    this.pendingNewGame = {
                        ...this.pendingNewGame,
                        tjSheets: {
                            ...this.pendingNewGame.tjSheets,
                        },
                    };
                    break;
                case PendingGameType.UCSDSheets:
                    this.pendingNewGame = {
                        ...this.pendingNewGame,
                        ucsdSheets: {
                            ...this.pendingNewGame.ucsdSheets,
                        },
                    };
                    break;
                default:
                    assertNever(this.pendingNewGame);
            }
        }
    }

    public createPendingSheet(): void {
        this.pendingSheet = {
            roundNumber: this.sheetsState.roundNumber ?? 1,
            sheetId: this.sheetsState.sheetId ?? "",
        };
        this.dialogState.visibleDialog = ModalVisibilityStatus.ExportToSheets;
    }

    public removePlayerFromTeamInPendingNewGame(teamIndex: number, player: Player): void {
        if (this.pendingNewGame?.type === PendingGameType.Manual) {
            const teams: Player[][] = this.pendingNewGame.manual.teamPlayers;
            if (teams[teamIndex] != undefined) {
                teams[teamIndex] = teams[teamIndex].filter((p) => p !== player);
            }
        }
    }

    public removePlayerToFirstTeamInPendingNewGame(player: Player): void {
        this.removePlayerFromTeamInPendingNewGame(0, player);
    }

    public removePlayerToSecondTeamInPendingNewGame(player: Player): void {
        this.removePlayerFromTeamInPendingNewGame(1, player);
    }

    public setFontFamily(listedFont: string): void {
        // It's possible the listed font has default fonts listed too. Cut them out so that we don't keep compounding
        // the default fonts on top.
        const commaIndex: number = listedFont.indexOf(",");
        if (commaIndex >= 0) {
            listedFont = listedFont.substring(0, commaIndex);
        }

        this.fontFamily = listedFont + ", " + DefaultFontFamily;
    }

    public setPendingNewGameType(type: PendingGameType): void {
        if (this.pendingNewGame != undefined) {
            this.pendingNewGame.type = type;
            if (
                this.pendingNewGame.type === PendingGameType.QBJRegistration &&
                this.pendingNewGame.registration == undefined
            ) {
                this.pendingNewGame.registration = {
                    firstTeamPlayers: undefined,
                    players: [],
                    secondTeamPlayers: undefined,
                };
            } else if (
                this.pendingNewGame.type === PendingGameType.TJSheets &&
                this.pendingNewGame.tjSheets == undefined
            ) {
                this.pendingNewGame.tjSheets = {
                    firstTeamPlayersFromRosters: undefined,
                    playersFromRosters: undefined,
                    rostersUrl: undefined,
                    secondTeamPlayersFromRosters: undefined,
                };
            } else if (
                this.pendingNewGame.type === PendingGameType.UCSDSheets &&
                this.pendingNewGame.ucsdSheets == undefined
            ) {
                this.pendingNewGame.ucsdSheets = {
                    firstTeamPlayersFromRosters: undefined,
                    playersFromRosters: undefined,
                    rostersUrl: undefined,
                    secondTeamPlayersFromRosters: undefined,
                };
            }
        }
    }

    public setPendingNewGameCycles(cycles: Cycle[]): void {
        if (this.pendingNewGame == undefined) {
            return;
        }

        if (this.pendingNewGame.type === PendingGameType.Manual) {
            this.pendingNewGame.manual.cycles = cycles;
        } else if (this.pendingNewGame.type === PendingGameType.QBJRegistration) {
            this.pendingNewGame.registration.cycles = cycles;
        }
    }

    public setPendingNewGameFormat(gameFormat: IGameFormat): void {
        if (this.pendingNewGame == undefined) {
            return;
        }

        this.pendingNewGame.gameFormat = gameFormat;
    }

    public setPendingNewGamePacket(packet: PacketState): void {
        if (this.pendingNewGame == undefined) {
            return;
        }

        this.pendingNewGame.packet = packet;
    }

    public setPendingNewGameRegistrationErrorMessage(message: string): void {
        if (this.pendingNewGame?.type !== PendingGameType.QBJRegistration) {
            return;
        }

        this.pendingNewGame.registration.errorMessage = message;
    }

    public setPendingNewGameRosters(players: Player[]): void {
        if (this.pendingNewGame?.type == undefined) {
            return;
        }

        if (this.pendingNewGame.type === PendingGameType.QBJRegistration) {
            const registration: IPendingQBJRegistrationNewGameState = this.pendingNewGame.registration;
            registration.players = players;

            registration.firstTeamPlayers = [];
            registration.secondTeamPlayers = [];

            if (players.length < 2) {
                return;
            }

            const firstTeam: string = players[0].teamName;
            const secondTeam: string = players.find((player) => player.teamName !== firstTeam)?.teamName ?? firstTeam;
            if (firstTeam === secondTeam) {
                // Handle the unapproved case of one team only gracefully by having both teams refer to the same one
                registration.firstTeamPlayers = players;
                registration.secondTeamPlayers = players;
                return;
            }

            for (const player of players) {
                if (player.teamName === firstTeam) {
                    registration.firstTeamPlayers.push(player);
                } else if (player.teamName === secondTeam) {
                    registration.secondTeamPlayers.push(player);
                }
            }

            return;
        }

        if (this.pendingNewGame.type !== PendingGameType.Manual) {
            const sheetsState: IPendingFromSheetsNewGameState =
                this.pendingNewGame.type === PendingGameType.TJSheets
                    ? this.pendingNewGame.tjSheets
                    : this.pendingNewGame.ucsdSheets;
            sheetsState.playersFromRosters = players;
            sheetsState.firstTeamPlayersFromRosters = [];
            sheetsState.secondTeamPlayersFromRosters = [];
        }
    }

    public setPendingNewGameRostersUrl(url: string): void {
        if (this.pendingNewGame?.type == undefined) {
            return;
        }

        if (this.pendingNewGame.type === PendingGameType.TJSheets) {
            this.pendingNewGame.tjSheets.rostersUrl = url;
        } else if (this.pendingNewGame.type === PendingGameType.UCSDSheets) {
            this.pendingNewGame.ucsdSheets.rostersUrl = url;
        }
    }

    // Adds or removes a roster player from an individual game's field. Competitors play for themselves, so the
    // player is copied with their own name as their team name rather than the school they registered under.
    public toggleRegistrationIndividualPlayer(player: Player): void {
        if (this.pendingNewGame?.type !== PendingGameType.QBJRegistration) {
            return;
        }

        const registration = this.pendingNewGame.registration;
        const selected: Player[] = registration.individualPlayers ?? [];
        const existing: Player | undefined = selected.find((p) => p.name === player.name);

        if (existing != undefined) {
            registration.individualPlayers = selected.filter((p) => p !== existing);
            return;
        }

        if (selected.length >= GameFormats.getMaximumTeamCount(this.pendingNewGame.gameFormat)) {
            return;
        }

        registration.individualPlayers = selected.concat(
            new Player(player.name, player.name, /* isStarter */ true)
        );
    }

    // Sets the competitors of an individual game, where each player is their own one-player team
    public setPendingNewGameIndividualPlayers(players: Player[]): void {
        if (this.pendingNewGame?.type === PendingGameType.Manual) {
            this.pendingNewGame.manual.individualPlayers = players;
        }
    }

    public setPendingNewGameFirstTeamPlayers(players: Player[]): void {
        if (this.pendingNewGame?.type == undefined) {
            return;
        }

        switch (this.pendingNewGame.type) {
            case PendingGameType.TJSheets:
                this.pendingNewGame.tjSheets.firstTeamPlayersFromRosters = players;
                break;
            case PendingGameType.UCSDSheets:
                this.pendingNewGame.ucsdSheets.firstTeamPlayersFromRosters = players;
                break;
            case PendingGameType.Manual:
                this.pendingNewGame.manual.teamPlayers[0] = players;
                break;
            case PendingGameType.QBJRegistration:
                this.pendingNewGame.registration.firstTeamPlayers = players;
                break;
            default:
                assertNever(this.pendingNewGame);
        }
    }

    public setPendingNewGameSecondTeamPlayers(players: Player[]): void {
        if (this.pendingNewGame?.type == undefined) {
            return;
        }

        switch (this.pendingNewGame.type) {
            case PendingGameType.TJSheets:
                this.pendingNewGame.tjSheets.secondTeamPlayersFromRosters = players;
                break;
            case PendingGameType.UCSDSheets:
                this.pendingNewGame.ucsdSheets.secondTeamPlayersFromRosters = players;
                break;
            case PendingGameType.Manual:
                this.pendingNewGame.manual.teamPlayers[1] = players;
                break;
            case PendingGameType.QBJRegistration:
                this.pendingNewGame.registration.secondTeamPlayers = players;
                break;
            default:
                assertNever(this.pendingNewGame);
        }
    }

    public nextCycle(): void {
        this.setCycleIndex(this.cycleIndex + 1);
    }

    public previousCycle(): void {
        if (this.cycleIndex > 0) {
            this.setCycleIndex(this.cycleIndex - 1);
        }
    }

    public setCycleIndex(newIndex: number): void {
        if (newIndex >= 0) {
            this.cycleIndex = newIndex;

            // Every way of changing questions lands on that question's tossup; the bonus step is only reached by
            // going forward through it (see CycleChooserController)
            this.showingBonus = false;

            // Clear the selected words, since it's not relevant to the next question
            this.selectedWordIndex = -1;
            this.buzzPointPlacement = undefined;
            this.errataPad = undefined;
        }
    }

    public setBuildVersion(version: string | undefined): void {
        this.buildVersion = version;
    }

    public setCustomExport(customExport: ICustomExport): void {
        this.customExportOptions = customExport;
    }

    public setCustomExportIntervalId(intervalId: number | undefined): void {
        this.customExportIntervalId = intervalId;
    }

    public setCustomExportStatus(status: string | undefined): void {
        this.customExportStatus = status;
    }

    public setExportRoundNumber(newRoundNumber: number): void {
        this.exportRoundNumber = newRoundNumber;
    }

    public setBuzzedInPlayer(player: { name: string; teamName: string } | undefined): void {
        this.buzzedInPlayer = player;
    }

    public setHostBuzzer(hostBuzzer: IHostBuzzer | undefined): void {
        this.hostBuzzer = hostBuzzer;
    }

    public setHideNewGame(value: boolean): void {
        this.hideNewGame = value;
    }

    public setHostSettings(value: IHostSettings | undefined): void {
        this.hostSettings = {
            promptBeforeExport: value?.promptBeforeExport ?? false,
            onlyAllowQbjExport: value?.onlyAllowQbjExport ?? false,
            restrictRosterChanges: value?.restrictRosterChanges ?? false,
            disableChangeFormat: value?.disableChangeFormat ?? false,
            hostManagesGames: value?.hostManagesGames ?? false,
            productName: value?.productName,
            offerRoundScorecard: value?.offerRoundScorecard ?? false,
            nextGameLabel: value?.nextGameLabel,
            hostSavesGames: value?.hostSavesGames,
        };
    }

    public setOnFetchQuestionById(callback: ((id: string) => Promise<IPacket | IStatus>) | undefined): void {
        this.onFetchQuestionById = callback;
    }

    public setImportGameStatus(status: IStatus): void {
        this.importGameStatus = status;
    }

    public setIsEditingCycleIndex(isEditingCycleIndex: boolean): void {
        this.isEditingCycleIndex = isEditingCycleIndex;
    }

    public setPacketFilename(name: string): void {
        this.packetFilename = name;
    }

    public setPacketStatus(packetStatus: IStatus, warnings?: string[]): void {
        this.packetParseStatus = {
            status: packetStatus,
            warnings: warnings ?? [],
        };
    }

    public setPendingBonusProtest(teamName: string, questionIndex: number, part: number): void {
        this.pendingBonusProtestEvent = {
            partIndex: part,
            questionIndex,
            givenAnswer: "",
            reason: "",
            teamName,
        };
        this.dialogState.visibleDialog = ModalVisibilityStatus.BonusProtest;
    }

    public setPendingTossupProtest(teamName: string, questionIndex: number, position: number): void {
        this.pendingTossupProtestEvent = {
            position,
            questionIndex,
            givenAnswer: "",
            reason: "",
            teamName,
        };
        this.dialogState.visibleDialog = ModalVisibilityStatus.TossupProtest;
    }

    public showRemoveTossupProtestDialog(cycle: Cycle, teamName: string): void {
        const existingProtest: ITossupProtestEvent | undefined = cycle.tossupProtests?.find(
            (protest) => protest.teamName === teamName
        );
        if (existingProtest == undefined) {
            return;
        }

        this.dialogState.showYesNoCancelMessageDialog({
            title: "Remove protest",
            message: `Do you want to remove or edit the tossup protest for "${teamName}"?`,
            yesLabel: "Remove",
            noLabel: "Edit",
            onYes: () => {
                cycle.removeTossupProtest(teamName);
            },
            onNo: () => {
                this.setPendingTossupProtest(teamName, existingProtest.questionIndex, existingProtest.position);

                if (this.pendingTossupProtestEvent != undefined) {
                    this.pendingTossupProtestEvent.givenAnswer = existingProtest.givenAnswer ?? "";
                    this.pendingTossupProtestEvent.reason = existingProtest.reason;
                }
            },
        });
    }

    public showRemoveBonusProtestDialog(cycle: Cycle, partIndex: number): void {
        const existingProtest: IBonusProtestEvent | undefined = cycle.bonusProtests?.find(
            (protest) => protest.partIndex === partIndex
        );
        if (existingProtest == undefined) {
            return;
        }

        this.dialogState.showYesNoCancelMessageDialog({
            title: "Remove protest",
            message: `Do you want to remove or edit the bonus protest for part ${partIndex + 1}?`,
            yesLabel: "Remove",
            noLabel: "Edit",
            onYes: () => {
                cycle.removeBonusProtest(partIndex);
            },
            onNo: () => {
                this.setPendingBonusProtest(existingProtest.teamName, existingProtest.questionIndex, partIndex);

                if (this.pendingBonusProtestEvent != undefined) {
                    this.pendingBonusProtestEvent.givenAnswer = existingProtest.givenAnswer ?? "";
                    this.pendingBonusProtestEvent.reason = existingProtest.reason;
                }
            },
        });
    }

    public setPronunciationGuideColor(color: string | undefined): void {
        this.pronunciationGuideColor = color;
    }

    public setQuestionFontColor(color: string | undefined): void {
        this.questionFontColor = color;
    }

    public setQuestionFontSize(size: number): void {
        this.questionFontSize = size;
    }

    public setSelectedWordIndex(newIndex: number): void {
        this.selectedWordIndex = newIndex;
    }

    public toggleShowReaderPositionWhileReading(): void {
        this.showReaderPositionWhileReading = !this.showReaderPositionWhileReading;
    }

    public toggleInstantReaderHighlight(): void {
        this.instantReaderHighlight = !this.instantReaderHighlight;
    }

    public setBuzzPointWordOffset(offset: number): void {
        // Clamp to the supported range so a bad stored value can't push the buzz point wildly off
        this.buzzPointWordOffset = Math.max(-4, Math.min(4, Math.round(offset)));
    }

    public togglePronunciationAnchors(): void {
        this.hidePronunciationAnchors = !this.hidePronunciationAnchors;
    }

    public toggleClueLines(): void {
        this.clueLines = !this.clueLines;
    }

    public toggleClueLinesSplitSentences(): void {
        this.clueLinesSplitSentences = !this.clueLinesSplitSentences;
    }

    public togglePronunciationGuidesAbove(): void {
        this.pronunciationGuidesAbove = !this.pronunciationGuidesAbove;
    }

    public setPronunciationGuideAboveSize(size: number): void {
        // A bad stored value shouldn't make the guides vanish or swamp the line
        this.pronunciationGuideAboveSize = Number.isFinite(size) ? Math.max(0.5, Math.min(1.5, size)) : 0.75;
    }

    public toggleRepeatPronunciationGuides(): void {
        this.repeatPronunciationGuides = !this.repeatPronunciationGuides;
    }

    public togglePronunciationGuidesIpa(): void {
        this.pronunciationGuidesIpa = !this.pronunciationGuidesIpa;
    }

    public toggleProsodyColor(): void {
        this.prosodyColor = !this.prosodyColor;
    }

    /** Whether the tossup and its bonus are separate steps for Previous and Next */
    public get readsOneAtATime(): boolean {
        return this.oneQuestionAtATime || this.phoneView;
    }

    public setPhoneView(on: boolean): void {
        this.phoneView = on;
    }

    public setPhoneViewChoice(choice: PhoneViewChoice): void {
        this.phoneViewChoice = choice;
        savePhoneViewChoice(choice);
    }

    public setFocusMode(on: boolean): void {
        this.focusMode = on;
    }

    public setFocusScale(scale: number): void {
        // A bad stored value shouldn't make the question vanish or fill ten screens
        this.focusScale = Number.isFinite(scale) ? Math.max(1, Math.min(4, Math.round(scale * 10) / 10)) : 3.5;
    }

    public setFocusFit(fit: number | undefined): void {
        this.focusFit = fit;
    }

    /** The question font size as drawn: larger in focus mode, as large as fits up to the chosen size */
    public get displayFontSize(): number {
        if (!this.focusMode) {
            return this.questionFontSize;
        }

        const scale: number = Math.min(this.focusScale, this.focusFit ?? this.focusScale);
        return Math.round(this.questionFontSize * Math.max(1, scale) * 10) / 10;
    }

    public toggleProsodyPitch(): void {
        this.prosodyPitch = !this.prosodyPitch;
    }

    public toggleProsodyFont(): void {
        this.prosodyFont = !this.prosodyFont;
    }

    public setProsody(mode: ProsodyMode): void {
        this.prosody = mode === "subtle" || mode === "expressive" ? mode : "off";
    }

    public setAnswerBreakdown(mode: AnswerBreakdownMode): void {
        this.answerBreakdown = mode === "collapsed" || mode === "expanded" ? mode : "off";
    }

    public setModeratorShortcuts(shortcuts: IModeratorShortcuts): void {
        this.moderatorShortcuts = resolveShortcuts(shortcuts);
    }

    public toggleScrollToBonusOnCorrect(): void {
        this.scrollToBonusOnCorrect = !this.scrollToBonusOnCorrect;
    }

    public toggleOneQuestionAtATime(): void {
        this.oneQuestionAtATime = !this.oneQuestionAtATime;

        // Leaving the mode shows both questions again, so the bonus step doesn't outlive it
        if (!this.oneQuestionAtATime) {
            this.showingBonus = false;
        }
    }

    public setShowingBonus(showingBonus: boolean): void {
        this.showingBonus = showingBonus;
    }
    public setTrackReaderWithMicrophone(value: boolean): void {
        this.trackReaderWithMicrophone = value;

        if (!value) {
            this.readerFollowerEngine = undefined;
            this.readerFollowerStatus = undefined;
            this.readerFollowerTranscript = undefined;
            this.readerFollowerLivePosition = -1;
            this.readerFollowerLastCue = undefined;
        }
    }

    public setReaderFollowerLivePosition(position: number): void {
        this.readerFollowerLivePosition = position;
    }

    public setReaderFollowerLastCue(cue: string): void {
        this.readerFollowerLastCue = cue;
    }


    public setReaderFollowerStatus(engine: string, status: string): void {
        this.readerFollowerEngine = engine;
        this.readerFollowerStatus = status;
    }

    public setReaderFollowerTranscript(transcript: string): void {
        this.readerFollowerTranscript = transcript;
    }

    public toggleReaderFollowerDebug(): void {
        this.showReaderFollowerDebug = !this.showReaderFollowerDebug;
    }

    public toggleRoundScorecard(): void {
        this.roundScorecard = !this.roundScorecard;
    }

    public setYappServiceUrl(url: string | undefined): void {
        this.yappServiceUrl = url;
    }

    public setPacketParserLink(link: IPacketParserLink | undefined): void {
        this.packetParserLink = link;
    }

    public toggleBonusHighlight(): void {
        this.noBonusHighlight = !this.noBonusHighlight;
    }

    public toggleClockVisibility(): void {
        this.isClockHidden = !this.isClockHidden;
    }

    public toggleCustomExportStatusVisibility(): void {
        this.isCustomExportStatusHidden = !this.isCustomExportStatusHidden;
    }

    public toggleDarkMode(): void {
        this.useDarkMode = !this.useDarkMode;
    }

    public toggleEventLogVisibility(): void {
        this.isEventLogHidden = !this.isEventLogHidden;
    }

    public toggleHideBonusOnDeadTossup(): void {
        this.hideBonusOnDeadTossup = !this.hideBonusOnDeadTossup;
    }

    public togglePacketNameVisibility(): void {
        this.isPacketNameHidden = !this.isPacketNameHidden;
    }

    public toggleScoreVerticality(): void {
        this.isScoreVertical = !this.isScoreVertical;
    }

    public setBuzzMenuSelectedPlayerIndex(index: number | undefined): void {
        this.buzzMenuState.selectedPlayerIndex = index;
    }

    public setBuzzMenuEntryCycle(cycleIndex: number): void {
        this.buzzMenuState.entryCycle = cycleIndex;
    }

    public resetCustomExport(): void {
        this.customExportOptions = undefined;
    }

    public resetFontFamily(): void {
        this.fontFamily = DefaultFontFamily;
    }

    public resetPacketFilename(): void {
        this.packetFilename = undefined;
    }

    public resetPendingBonusProtest(): void {
        this.pendingBonusProtestEvent = undefined;
        this.dialogState.visibleDialog = ModalVisibilityStatus.None;
    }

    public resetPendingNewGame(): void {
        this.packetParseStatus = undefined;
        this.importGameStatus = undefined;
        if (this.pendingNewGame != undefined) {
            // Clear everything but the game format and info derived from the roster URL
            this.pendingNewGame.packet = new PacketState();

            switch (this.pendingNewGame.type) {
                case PendingGameType.Manual:
                    this.pendingNewGame.manual.cycles = undefined;
                    break;
                case PendingGameType.QBJRegistration:
                    this.pendingNewGame.registration.cycles = undefined;
                    this.clearPendingNewGameRegistrationStatus();
                    break;
                case undefined:
                case PendingGameType.TJSheets:
                case PendingGameType.UCSDSheets:
                    // Don't clear the sheets URL or the players
                    break;
                default:
                    assertNever(this.pendingNewGame);
            }
        }
    }

    public resetPendingSheet(): void {
        this.pendingSheet = undefined;
        this.dialogState.visibleDialog = ModalVisibilityStatus.None;
    }

    public resetPendingTossupProtest(): void {
        this.pendingTossupProtestEvent = undefined;
        this.dialogState.visibleDialog = ModalVisibilityStatus.None;
    }

    public resetSheetsId(): void {
        this.sheetsState.sheetId = undefined;
        this.sheetsState.sheetType = undefined;
    }

    public hideBuzzMenu(): void {
        this.buzzMenuState.visible = false;
        this.buzzMenuState.selectedPlayerIndex = undefined;
    }

    public showBuzzMenu(clearSelectedWordOnClose: boolean): void {
        this.buzzPointPlacement = undefined;
        this.buzzMenuState.visible = true;
        this.buzzMenuState.clearSelectedWordOnClose = clearSelectedWordOnClose;
        this.buzzMenuState.entryCycle = 0;
        this.buzzMenuState.selectedPlayerIndex = undefined;
    }

    public toggleUseBuzzMenu(): void {
        this.useBuzzMenu = !this.useBuzzMenu;
        this.buzzPointPlacement = undefined;
        this.buzzMenuState.visible = false;
    }

    public showErrataPad(pad: IErrataPad): void {
        this.buzzPointPlacement = undefined;
        this.buzzMenuState.visible = false;
        this.errataPad = pad;
    }

    public setErrataPadQuestionType(questionType: "tossup" | "bonus"): void {
        if (this.errataPad != undefined) {
            this.errataPad.questionType = questionType;
        }
    }

    public setErrataPadCommentKind(kindIndex: number | undefined): void {
        if (this.errataPad != undefined) {
            this.errataPad.commentKind = kindIndex;
        }
    }

    public hideErrataPad(): void {
        this.errataPad = undefined;
    }

    public setErrataNotice(notice: string | undefined): void {
        this.errataNotice = notice;
    }

    public startBuzzPointPlacement(placement: IBuzzPointPlacement): void {
        this.buzzPointPlacement = placement;
    }

    public markBuzzPointPlacementMoved(): void {
        if (this.buzzPointPlacement != undefined) {
            this.buzzPointPlacement.movedManually = true;
        }
    }

    public confirmBuzzPointPlacement(): void {
        if (this.buzzPointPlacement != undefined) {
            this.buzzPointPlacement.startedByBuzzSound = false;
        }
    }

    public setBuzzPointPlacementLatestLivePosition(position: number): void {
        if (this.buzzPointPlacement != undefined) {
            this.buzzPointPlacement.latestLivePosition = position;
        }
    }

    public endBuzzPointPlacement(): void {
        this.buzzPointPlacement = undefined;
    }

    public showBuzzFeedback(feedback: Omit<IBuzzFeedback, "id">): void {
        this.buzzFeedback = { ...feedback, id: (this.buzzFeedback?.id ?? 0) + 1 };
    }

    public clearBuzzFeedback(id: number): void {
        if (this.buzzFeedback?.id === id) {
            this.buzzFeedback = undefined;
        }
    }

    public restartReaderFollower(): void {
        this.readerFollowerRestartCount++;
    }


    // We have to do this call here because this is where the information is available
    public showFontDialog(): void {
        this.dialogState.showFontDialog(
            this.fontFamily,
            this.questionFontSize,
            this.questionFontColor,
            this.pronunciationGuideColor
        );
    }

    public updatePendingProtestGivenAnswer(givenAnswer: string): void {
        if (this.pendingBonusProtestEvent != undefined) {
            this.pendingBonusProtestEvent.givenAnswer = givenAnswer;
        } else if (this.pendingTossupProtestEvent != undefined) {
            this.pendingTossupProtestEvent.givenAnswer = givenAnswer;
        }
    }

    public updatePendingProtestReason(reason: string): void {
        if (this.pendingBonusProtestEvent != undefined) {
            this.pendingBonusProtestEvent.reason = reason;
        } else if (this.pendingTossupProtestEvent != undefined) {
            this.pendingTossupProtestEvent.reason = reason;
        }
    }

    public updatePendingBonusProtestPart(part: string | number): void {
        if (this.pendingBonusProtestEvent != undefined) {
            const partIndex = typeof part === "string" ? parseInt(part, 10) : part;
            this.pendingBonusProtestEvent.partIndex = partIndex;
        }
    }

    public updatePendingSheetRoundNumber(roundNumber: number): void {
        if (this.pendingSheet == undefined) {
            return;
        }

        this.pendingSheet.roundNumber = roundNumber;
    }

    public updatePendingSheetId(sheetId: string): void {
        if (this.pendingSheet == undefined) {
            return;
        }

        this.pendingSheet.sheetId = sheetId;
    }
}

// A link the host can put under the packet picker, for hosts that run their own
// place to turn a .docx into the JSON MODAQ loads.
export interface IPacketParserLink {
    // The link text, e.g. "Convert a .docx with the packet parser".
    text: string;
    url: string;
}

/**
 * The buzz point being placed with the keyboard (see UIState.buzzPointPlacement).
 */
/**
 * The errata pad: which question it notes an erratum for, and where the reader was when it opened.
 */
export interface IErrataPad {
    /** The tossup's number in the packet (1-based) */
    tossupNumber: number;

    /** The bonus's number in the packet (1-based), or undefined when this question has no bonus */
    bonusNumber: number | undefined;

    /** Which of the two the erratum is for; starts at the one being read, and T / B switch it */
    questionType: "tossup" | "bonus";

    /**
     * Where in the tossup the reader was when the pad opened, as read-along heard them (e.g. `at "Waterloo" (word
     * 42 of 118)`), or undefined without the microphone. It only applies to the tossup.
     */
    tossupLocation: string | undefined;

    /** The kind of error a comment is being written for (an index into errataKinds), while the comment box is open */
    commentKind: number | undefined;
}

export interface IBuzzPointPlacement {
    /** When placement started (ms) */
    startTime: number;

    /**
     * The reader's position when placement started, or -1 if unknown. Words recognized shortly afterward were
     * spoken before the buzz, so they still move the buzz point forward (see TossupQuestionController).
     */
    startLivePosition: number;

    /** The configured buzz point offset at the time, applied to late-recognized words too */
    wordOffset: number;

    /** Whether the moderator has moved the buzz point with the arrow keys; then late words don't move it */
    movedManually: boolean;

    /** The furthest reading position seen during placement (the start position, plus any late words) */
    latestLivePosition: number;

    /**
     * Whether a buzzer sound started this placement rather than Space. The moderator's Space right after the buzzer
     * then confirms it instead of opening the buzz menu.
     */
    startedByBuzzSound: boolean;

    /**
     * Whether the moderator picked the word directly (a click or Enter on it), so the player pad opens next to it.
     * Otherwise (Space) it floats at the bottom of the window, out of the way of the reading.
     */
    anchoredToWord: boolean;
}

/**
 * A buzz just recorded (or removed) from the player pad, shown briefly (see UIState.buzzFeedback).
 */
export interface IBuzzFeedback {
    /** Changes with every buzz, so the animation restarts even for the same player */
    id: number;

    kind: "correct" | "wrong" | "removed";

    playerName: string;

    teamName: string;

    /** Points the buzz scored (negative for a neg); 0 for a removal or a wrong buzz without a penalty */
    points: number;

    /** The word the buzz is on */
    position: number;

    /**
     * The question (cycle index) the buzz is on. The flash runs on for a moment, and moving straight on to the next
     * question would otherwise light up the word at the same position there.
     */
    cycleIndex?: number;
}

export type AnswerBreakdownMode = "off" | "collapsed" | "expanded";

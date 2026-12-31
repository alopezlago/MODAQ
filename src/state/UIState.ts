import { assertNever } from "@fluentui/react";
import { makeAutoObservable, observable } from "mobx";
import { ignore } from "mobx-sync";

import * as GameFormats from "./GameFormats";
import { ITossupProtestEvent, IBonusProtestEvent, IProtestDetails } from "./Events";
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
import { ICustomProtest, ProtestAction } from "./CustomProtest";
import { ModalVisibilityStatus } from "./ModalVisibilityStatus";
import { IPacketParseStatus } from "./IPacketParseStatus";
import { IPacket } from "./IPacket";
import { IHostSettings } from "./IHostSettings";
import { IBuzzPointPlacement } from "./IBuzzPointPlacement";
import { IBuzzFeedback } from "./IBuzzFeedback";
import { IViewSettings } from "./IViewSettings";

// TODO: Look into breaking this up into individual UI component states. Lots of pendingX fields, which could be in
// their own (see CustomizeGameFormatDialogState)
// Alternatively, keep certain component-local states in the component state, and only store values that could be used
// outside of that component here.

// How many words the buzz point can be offset from the reader's detected position
export const buzzPointWordOffsets = [-4, -3, -2, -1, 0, 1, 2, 3, 4] as const;
export type BuzzPointWordOffset = typeof buzzPointWordOffsets[number];

const DefaultFontFamily = "Times New Roman, -apple-system, BlinkMacSystemFont, Roboto, Helvetica Neue, serif";

export class UIState {
    @ignore
    public buildVersion: string | undefined;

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
    public customExportOptions: ICustomExport | undefined;

    @ignore
    public customExportIntervalId: number | undefined;

    @ignore
    public customExportStatus: string | undefined;

    @ignore
    public exportRoundNumber: number;

    // Injected by the host. If provided, protests are collected with a longer form and sent to the host.
    @ignore
    public customProtest: ICustomProtest | undefined;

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

    // Injected by the host. Called with the current view settings whenever the moderator changes one of them.
    @ignore
    public onViewSettingsChange: ((settings: IViewSettings) => void) | undefined;

    @ignore
    public importGameStatus: IStatus | undefined;

    public packetFilename: string | undefined;

    @ignore
    public packetParseStatus: IPacketParseStatus | undefined;

    @ignore
    public pendingBonusProtestEvent?: IPendingBonusProtestEvent;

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

    // When true, the user has seen (and accepted) the note that speech recognition may send microphone audio to an
    // online service, so it isn't shown again when following the reader is turned on
    public hasAcceptedSpeechPrivacyNotice: boolean;

    // When true, buzzes are recorded with the original buzz menu (a dropdown on the word) instead of the player pad
    public useBuzzMenu: boolean;

    @ignore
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
    public buzzPointWordOffset: BuzzPointWordOffset;

    // When true, show diagnostics for the microphone tracking (engine, status, last heard words, and the reader's
    // position).
    @ignore
    public showReaderFollowerDebug: boolean;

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

    constructor() {
        // The host owns customProtest, so keep its reference instead of making a deep observable copy
        makeAutoObservable(this, { customProtest: observable.ref });

        this.buildVersion = undefined;
        this.cycleIndex = 0;
        this.dialogState = new DialogState();
        this.isEditingCycleIndex = false;
        this.selectedWordIndex = -1;
        this.customExportOptions = undefined;
        this.customExportIntervalId = undefined;
        this.customExportStatus = undefined;
        this.customProtest = undefined;
        this.exportRoundNumber = 1;
        this.hideBonusOnDeadTossup = false;
        this.hideNewGame = false;
        this.hostSettings = {
            promptBeforeExport: false,
            onlyAllowQbjExport: false,
            restrictRosterChanges: false,
            disableChangeFormat: false,
            productName: undefined,
        };
        this.onFetchQuestionById = undefined;
        this.onViewSettingsChange = undefined;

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
        this.hasAcceptedSpeechPrivacyNotice = false;
        this.useBuzzMenu = false;
        this.buzzMenuState = {
            clearSelectedWordOnClose: true,
            visible: false,
        };
        this.showReaderPositionWhileReading = false;
        this.instantReaderHighlight = false;
        this.buzzPointWordOffset = 0;
        this.showReaderFollowerDebug = false;
        this.readerFollowerEngine = undefined;
        this.readerFollowerStatus = undefined;
        this.readerFollowerTranscript = undefined;
        this.readerFollowerLivePosition = -1;
        this.readerFollowerLastCue = undefined;
        this.buzzPointPlacement = undefined;
        this.readerFollowerRestartCount = 0;
        this.buzzFeedback = undefined;
        this.useDarkMode = false;
        this.yappServiceUrl = undefined;

        // These are defined by the theme if not set explicitly
        this.pronunciationGuideColor = undefined;
        this.questionFontColor = undefined;
        // The default font size is 16px
        this.questionFontSize = 16;
        this.sheetsState = new SheetState();
    }

    public get viewSettings(): IViewSettings {
        return {
            isClockHidden: this.isClockHidden,
            isEventLogHidden: this.isEventLogHidden,
            isPacketNameHidden: this.isPacketNameHidden,
            isCustomExportStatusHidden: this.isCustomExportStatusHidden,
            isScoreVertical: this.isScoreVertical,
            noBonusHighlight: this.noBonusHighlight,
            hideBonusOnDeadTossup: this.hideBonusOnDeadTossup,
            useDarkMode: this.useDarkMode,
            useBuzzMenu: this.useBuzzMenu,
            fontFamily: this.fontFamily,
            questionFontSize: this.questionFontSize,
            questionFontColor: this.questionFontColor,
            pronunciationGuideColor: this.pronunciationGuideColor,
        };
    }

    // TODO: Feels off. Could generalize to array of teams
    public addPlayerToFirstTeamInPendingNewGame(player: Player): void {
        if (this.pendingNewGame?.type === PendingGameType.Manual) {
            this.pendingNewGame.manual.firstTeamPlayers.push(player);
        }
    }

    public addPlayerToSecondTeamInPendingNewGame(player: Player): void {
        if (this.pendingNewGame?.type === PendingGameType.Manual) {
            this.pendingNewGame.manual.secondTeamPlayers.push(player);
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
            const firstTeamPlayers: Player[] = [];
            const secondTeamPlayers: Player[] = [];
            for (let i = 0; i < 4; i++) {
                firstTeamPlayers.push(new Player("", "Team 1", /* isStarter */ true));
                secondTeamPlayers.push(new Player("", "Team 2", /* isStarter */ true));
            }

            this.pendingNewGame = {
                packet: new PacketState(),
                type: PendingGameType.Manual,
                gameFormat: GameFormats.StandardPowersMACFGameFormat,
                manual: {
                    firstTeamPlayers,
                    secondTeamPlayers,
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

    public removePlayerToFirstTeamInPendingNewGame(player: Player): void {
        if (this.pendingNewGame?.type === PendingGameType.Manual) {
            this.pendingNewGame.manual.firstTeamPlayers = this.pendingNewGame.manual.firstTeamPlayers.filter(
                (p) => p !== player
            );
        }
    }

    public removePlayerToSecondTeamInPendingNewGame(player: Player): void {
        if (this.pendingNewGame?.type === PendingGameType.Manual) {
            this.pendingNewGame.manual.secondTeamPlayers = this.pendingNewGame.manual.secondTeamPlayers.filter(
                (p) => p !== player
            );
        }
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
                this.pendingNewGame.manual.firstTeamPlayers = players;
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
                this.pendingNewGame.manual.secondTeamPlayers = players;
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

            // Clear the selected words, since it's not relevant to the next question
            this.selectedWordIndex = -1;
            this.buzzPointPlacement = undefined;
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

    public setCustomProtest(customProtest: ICustomProtest | undefined): void {
        this.customProtest = customProtest;
    }

    public setExportRoundNumber(newRoundNumber: number): void {
        this.exportRoundNumber = newRoundNumber;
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
            productName: value?.productName,
        };
    }

    public setOnFetchQuestionById(callback: ((id: string) => Promise<IPacket | IStatus>) | undefined): void {
        this.onFetchQuestionById = callback;
    }

    public setOnViewSettingsChange(callback: ((settings: IViewSettings) => void) | undefined): void {
        this.onViewSettingsChange = callback;
    }

    // Applies only the fields present in settings. Values are assigned as-is (e.g. fontFamily doesn't get the default
    // fonts appended), so a value read from viewSettings round-trips unchanged.
    public setViewSettings(settings: Partial<IViewSettings>): void {
        if (settings.isClockHidden != undefined) {
            this.isClockHidden = settings.isClockHidden;
        }
        if (settings.isEventLogHidden != undefined) {
            this.isEventLogHidden = settings.isEventLogHidden;
        }
        if (settings.isPacketNameHidden != undefined) {
            this.isPacketNameHidden = settings.isPacketNameHidden;
        }
        if (settings.isCustomExportStatusHidden != undefined) {
            this.isCustomExportStatusHidden = settings.isCustomExportStatusHidden;
        }
        if (settings.isScoreVertical != undefined) {
            this.isScoreVertical = settings.isScoreVertical;
        }
        if (settings.noBonusHighlight != undefined) {
            this.noBonusHighlight = settings.noBonusHighlight;
        }
        if (settings.hideBonusOnDeadTossup != undefined) {
            this.hideBonusOnDeadTossup = settings.hideBonusOnDeadTossup;
        }
        if (settings.useDarkMode != undefined) {
            this.useDarkMode = settings.useDarkMode;
        }
        if (settings.useBuzzMenu != undefined) {
            this.useBuzzMenu = settings.useBuzzMenu;
        }
        if (settings.fontFamily != undefined && settings.fontFamily.trim() !== "") {
            this.fontFamily = settings.fontFamily;
        }
        if (settings.questionFontSize != undefined && settings.questionFontSize > 0) {
            this.questionFontSize = settings.questionFontSize;
        }

        // The colors can be explicitly reset to undefined (use the theme's color), so check for the key instead
        if ("questionFontColor" in settings) {
            this.questionFontColor = settings.questionFontColor;
        }
        if ("pronunciationGuideColor" in settings) {
            this.pronunciationGuideColor = settings.pronunciationGuideColor;
        }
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

    // Only needed when the protesting team can't be determined from the answer
    public setPendingBonusProtestTeam(teamName: string): void {
        if (this.pendingBonusProtestEvent != undefined) {
            this.pendingBonusProtestEvent.protestingTeamName = teamName;
        }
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

        if (this.isSubmittedProtest(existingProtest)) {
            this.showWithdrawProtestsDialog(cycle, [existingProtest], withdrawMessage);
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

                this.updatePendingProtest(getEditableFields(existingProtest));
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

        if (this.isSubmittedProtest(existingProtest)) {
            this.showWithdrawProtestsDialog(cycle, [existingProtest], withdrawMessage);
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

                this.updatePendingProtest(getEditableFields(existingProtest));
                this.setPendingBonusProtestTeam(existingProtest.teamName);
            },
        });
    }

    /**
     * If the host has the protest. Those can't be edited, only withdrawn.
     */
    public isSubmittedProtest(protest: ITossupProtestEvent | IBonusProtestEvent): boolean {
        return this.customProtest != undefined && protest.protestId != undefined;
    }

    /**
     * Asks the reader to confirm, then removes the protests once the host says that they're withdrawn.
     * @param onWithdrawn Called after all of the protests are removed
     */
    public showWithdrawProtestsDialog(
        cycle: Cycle,
        protests: (ITossupProtestEvent | IBonusProtestEvent)[],
        message: string,
        onWithdrawn?: () => void
    ): void {
        this.dialogState.showOKCancelMessageDialog({
            title: "Withdraw protest",
            message,
            okLabel: "Withdraw",
            onOK: () => {
                this.withdrawProtests(cycle, protests, onWithdrawn);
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

    public setBuzzPointWordOffset(offset: BuzzPointWordOffset): void {
        this.buzzPointWordOffset = offset;
    }

    // The offset is restored from storage without going through the setter, so reset a value that isn't supported
    public validateBuzzPointWordOffset(): void {
        if (!(buzzPointWordOffsets as readonly number[]).includes(this.buzzPointWordOffset)) {
            this.buzzPointWordOffset = 0;
        }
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

    public acceptSpeechPrivacyNotice(): void {
        this.hasAcceptedSpeechPrivacyNotice = true;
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

    public setYappServiceUrl(url: string | undefined): void {
        this.yappServiceUrl = url;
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
    }

    public showBuzzMenu(clearSelectedWordOnClose: boolean): void {
        this.buzzPointPlacement = undefined;
        this.buzzMenuState.visible = true;
        this.buzzMenuState.clearSelectedWordOnClose = clearSelectedWordOnClose;
    }

    public toggleUseBuzzMenu(): void {
        this.useBuzzMenu = !this.useBuzzMenu;
        this.buzzPointPlacement = undefined;
        this.buzzMenuState.visible = false;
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

    public updatePendingProtest(change: PendingProtestChange): void {
        const pendingProtest: ITossupProtestEvent | IBonusProtestEvent | undefined =
            this.pendingBonusProtestEvent ?? this.pendingTossupProtestEvent;
        if (pendingProtest != undefined) {
            Object.assign(pendingProtest, change);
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

    /**
     * Sends the protest, or its withdrawal, to the host.
     */
    public async sendToHost(action: ProtestAction): Promise<IStatus> {
        if (this.customProtest == undefined) {
            return { isError: true, status: "Protests aren't being collected anymore." };
        }

        try {
            return await this.customProtest.onProtest(action);
        } catch (e) {
            return { isError: true, status: e instanceof Error ? e.message : String(e) };
        }
    }

    private async withdrawProtests(
        cycle: Cycle,
        protests: (ITossupProtestEvent | IBonusProtestEvent)[],
        onWithdrawn: (() => void) | undefined
    ): Promise<void> {
        for (const protest of protests) {
            if (protest.protestId == undefined) {
                continue;
            }

            const status: IStatus = await this.sendToHost({ action: "withdraw", protestId: protest.protestId });
            if (status.isError) {
                this.dialogState.showOKMessageDialog({
                    title: "Withdraw protest",
                    message: `The protest was not withdrawn. ${status.status}`,
                });
                return;
            }

            if ("partIndex" in protest) {
                cycle.removeBonusProtest(protest.partIndex);
            } else {
                cycle.removeTossupProtest(protest.teamName);
            }
        }

        onWithdrawn?.();
    }
}

export interface IPendingBonusProtestEvent extends IBonusProtestEvent {
    // Set if the reader chose the protesting team. Otherwise, it's based on who the part was given to.
    protestingTeamName?: string;
}

export type PendingProtestChange = Partial<IProtestDetails & Pick<IPendingBonusProtestEvent, "givenAnswer" | "reason">>;

const withdrawMessage =
    "This protest was already submitted. Deleting it will mark it as withdrawn, and this can't be undone. Only withdraw a protest if the protesting team has decided to drop it.";

function getEditableFields(protest: ITossupProtestEvent | IBonusProtestEvent): PendingProtestChange {
    return {
        givenAnswer: protest.givenAnswer ?? "",
        reason: protest.reason,
        nature: protest.nature,
        natureOther: protest.natureOther,
        opposingResponse: protest.opposingResponse,
        swing: protest.swing,
    };
}

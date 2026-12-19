import { makeAutoObservable } from "mobx";
import { ignore } from "mobx-sync";
import { AddQuestionDialogState } from "./AddQuestionsDialogState";
import { CustomizeGameFormatState } from "./CustomizeGameFormatState";
import { ErrataDialogState } from "./ErrataDialogState";
import { QuestionType } from "./IErratum";
import { IGameFormat } from "./IGameFormat";
import { IMessageDialogState, MessageDialogType } from "./IMessageDialogState";
import { RenamePlayerDialogState } from "./RenamePlayerDialogState";
import { Player } from "./TeamState";
import { ReorderPlayersDialogState } from "./ReorderPlayersDialogState";
import { ReorderTeamsDialogState } from "./ReorderTeamsDialogState";
import { FontDialogState } from "./FontDialogState";
import { ModalVisibilityStatus } from "./ModalVisibilityStatus";
import { RenameTeamDialogState } from "./RenameTeamDialogState";
import { ImportFromQBJDialogState } from "./ImportFromQBJDialogState";
import { AddPlayerDialogState } from "./AddPlayerDialogState";
import { IThrowOutQuestionDialogState } from "./IThrowOutQuestionDialogState";
import {
    IOKCancelMessageDialogOptions,
    IOKMessageDialogOptions,
    IYesNoCancelMessageDialogOptions,
} from "./IMessageDialogOptions";

export class DialogState {
    @ignore
    public addPlayerDialog: AddPlayerDialogState | undefined;

    @ignore
    public addQuestions: AddQuestionDialogState | undefined;

    @ignore
    public customizeGameFormat: CustomizeGameFormatState | undefined;

    @ignore
    public errataDialog: ErrataDialogState | undefined;

    /** The cycle whose points are being fixed by hand */
    @ignore
    public fixPointsCycleIndex: number | undefined;

    @ignore
    public fontDialog: FontDialogState | undefined;

    @ignore
    public importFromQBJDialog: ImportFromQBJDialogState | undefined;

    @ignore
    public messageDialog: IMessageDialogState | undefined;

    @ignore
    public throwOutQuestionDialog: IThrowOutQuestionDialogState | undefined;

    @ignore
    public renamePlayerDialog: RenamePlayerDialogState | undefined;

    @ignore
    public renameTeamDialog: RenameTeamDialogState | undefined;

    @ignore
    public reorderPlayersDialog: ReorderPlayersDialogState | undefined;

    @ignore
    public reorderTeamsDialog: ReorderTeamsDialogState | undefined;

    @ignore
    public visibleDialog: ModalVisibilityStatus;

    constructor() {
        makeAutoObservable(this);

        this.addPlayerDialog = undefined;
        this.addQuestions = undefined;
        this.customizeGameFormat = undefined;
        this.errataDialog = undefined;
        this.fixPointsCycleIndex = undefined;
        this.fontDialog = undefined;
        this.importFromQBJDialog = undefined;
        this.messageDialog = undefined;
        this.throwOutQuestionDialog = undefined;
        this.renamePlayerDialog = undefined;
        this.renameTeamDialog = undefined;
        this.reorderPlayersDialog = undefined;
        this.reorderTeamsDialog = undefined;
        this.visibleDialog = ModalVisibilityStatus.None;
    }

    public hideAddPlayerDialog(): void {
        this.addPlayerDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.AddPlayer) {
            this.hideModalDialog();
        }
    }

    public hideAddQuestionsDialog(): void {
        this.addQuestions = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.AddQuestions) {
            this.hideModalDialog();
        }
    }

    public hideCustomizeGameFormatDialog(): void {
        this.customizeGameFormat = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.CustomizeGameFormat) {
            this.hideModalDialog();
        }
    }

    public hideModalDialog(): void {
        this.visibleDialog = ModalVisibilityStatus.None;
    }

    public hideErrataDialog(): void {
        this.errataDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.Errata) {
            this.hideModalDialog();
        }
    }

    public hideFixPointsDialog(): void {
        this.fixPointsCycleIndex = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.FixPoints) {
            this.hideModalDialog();
        }
    }

    public showFixPointsDialog(cycleIndex: number): void {
        this.fixPointsCycleIndex = cycleIndex;
        this.visibleDialog = ModalVisibilityStatus.FixPoints;
    }

    public hideFontDialog(): void {
        this.fontDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.Font) {
            this.hideModalDialog();
        }
    }

    public hideImportFromQBJDialog(): void {
        this.importFromQBJDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.ImportFromQBJ) {
            this.hideModalDialog();
        }
    }

    public hideMessageDialog(): void {
        this.messageDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.Message) {
            this.hideModalDialog();
        }
    }

    public hideThrowOutQuestionDialog(): void {
        this.throwOutQuestionDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.ThrowOutQuestion) {
            this.hideModalDialog();
        }
    }

    public showThrowOutQuestionDialog(options: IThrowOutQuestionDialogState): void {
        this.throwOutQuestionDialog = options;
        this.visibleDialog = ModalVisibilityStatus.ThrowOutQuestion;
    }

    public hideRenamePlayerDialog(): void {
        this.renamePlayerDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.RenamePlayer) {
            this.hideModalDialog();
        }
    }

    public hideRenameTeamDialog(): void {
        this.renameTeamDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.RenameTeam) {
            this.hideModalDialog();
        }
    }

    public hideReorderTeamsDialog(): void {
        this.reorderTeamsDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.ReorderTeams) {
            this.hideModalDialog();
        }
    }

    public hideReorderPlayersDialog(): void {
        this.reorderPlayersDialog = undefined;
        if (this.visibleDialog === ModalVisibilityStatus.ReorderPlayers) {
            this.hideModalDialog();
        }
    }

    public showAddPlayerDialog(teamName: string): void {
        this.addPlayerDialog = new AddPlayerDialogState(teamName);
        this.visibleDialog = ModalVisibilityStatus.AddPlayer;
    }

    public showAddQuestionsDialog(): void {
        this.addQuestions = new AddQuestionDialogState();
        this.visibleDialog = ModalVisibilityStatus.AddQuestions;
    }

    public showCustomizeGameFormatDialog(gameFormat: IGameFormat): void {
        this.customizeGameFormat = new CustomizeGameFormatState(gameFormat);
        this.visibleDialog = ModalVisibilityStatus.CustomizeGameFormat;
    }

    public showErrataDialog(questionNumber: number, questionType: QuestionType, text: string, existed?: boolean): void {
        this.errataDialog = new ErrataDialogState(questionNumber, questionType, text, existed);
        this.visibleDialog = ModalVisibilityStatus.Errata;
    }

    public showExportToJsonDialog(): void {
        this.visibleDialog = ModalVisibilityStatus.ExportToJson;
    }

    public showFontDialog(
        existingFontFamily: string,
        existingFontSize: number,
        existingTextColor: string | undefined,
        existingPronunciationGuideColor: string | undefined
    ): void {
        this.fontDialog = new FontDialogState(
            existingFontFamily,
            existingFontSize,
            existingTextColor,
            existingPronunciationGuideColor
        );
        this.visibleDialog = ModalVisibilityStatus.Font;
    }

    public showKeyboardShortcutsDialog(): void {
        this.visibleDialog = ModalVisibilityStatus.KeyboardShortcuts;
    }

    public showHelpDialog(): void {
        this.visibleDialog = ModalVisibilityStatus.Help;
    }

    public showImportGameDialog(): void {
        this.visibleDialog = ModalVisibilityStatus.ImportGame;
    }

    public showImportFromQBJDialog(): void {
        this.importFromQBJDialog = new ImportFromQBJDialogState();
        this.visibleDialog = ModalVisibilityStatus.ImportFromQBJ;
    }

    public showRenamePlayerDialog(player: Player): void {
        this.renamePlayerDialog = new RenamePlayerDialogState(player);
        this.visibleDialog = ModalVisibilityStatus.RenamePlayer;
    }

    public showRenameTeamDialog(initialTeamName: string): void {
        this.renameTeamDialog = new RenameTeamDialogState(initialTeamName);
        this.visibleDialog = ModalVisibilityStatus.RenameTeam;
    }

    public showReorderTeamsDialog(teamNames: string[]): void {
        this.reorderTeamsDialog = new ReorderTeamsDialogState(teamNames);
        this.visibleDialog = ModalVisibilityStatus.ReorderTeams;
    }

    public showReorderPlayersDialog(players: Player[]): void {
        this.reorderPlayersDialog = new ReorderPlayersDialogState(players);
        this.visibleDialog = ModalVisibilityStatus.ReorderPlayers;
    }

    public showScoresheetDialog(): void {
        this.visibleDialog = ModalVisibilityStatus.Scoresheet;
    }

    public showOKMessageDialog(options: IOKMessageDialogOptions): void {
        this.messageDialog = {
            title: options.title,
            message: options.message,
            type: MessageDialogType.OK,
            onOK: options.onOK,
            okLabel: options.okLabel,
        };
        this.visibleDialog = ModalVisibilityStatus.Message;
    }

    public showOKCancelMessageDialog(options: IOKCancelMessageDialogOptions): void {
        this.messageDialog = {
            title: options.title,
            message: options.message,
            type: MessageDialogType.OKCancel,
            onOK: options.onOK,
            okLabel: options.okLabel,
        };
        this.visibleDialog = ModalVisibilityStatus.Message;
    }

    public showYesNoCancelMessageDialog(options: IYesNoCancelMessageDialogOptions): void {
        this.messageDialog = {
            title: options.title,
            message: options.message,
            type: MessageDialogType.YesNocCancel,
            onOK: options.onYes,
            onNo: options.onNo,
            yesLabel: options.yesLabel,
            noLabel: options.noLabel,
        };
        this.visibleDialog = ModalVisibilityStatus.Message;
    }

    public showNewGameDialog(): void {
        this.visibleDialog = ModalVisibilityStatus.NewGame;
    }
}

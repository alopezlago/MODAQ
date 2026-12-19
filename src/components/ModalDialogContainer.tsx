import React from "react";
import { observer } from "mobx-react-lite";

import { AddPlayerDialog } from "./dialogs/AddPlayerDialog";
import { NewGameDialog } from "./dialogs/NewGameDialog";
import { ExportToSheetsDialog } from "./dialogs/ExportToSheetsDialog";
import { ExportToJsonDialog } from "./dialogs/ExportToJsonDialog";
import { ImportGameDialog } from "./dialogs/ImportGameDialog";
import { FixPointsDialog } from "./dialogs/FixPointsDialog";
import { FontDialog } from "./dialogs/FontDialog";
import { HelpDialog } from "./dialogs/HelpDialog";
import { KeyboardShortcutsDialog } from "./dialogs/KeyboardShortcutsDialog";
import { CustomizeGameFormatDialog } from "./dialogs/CustomizeGameFormatDialog";
import { ErrataDialog } from "./dialogs/ErrataDialog";
import { AddQuestionsDialog } from "./dialogs/AddQuestionsDialog";
import { MessageDialog } from "./dialogs/MessageDialog";
import { RenamePlayerDialog } from "./dialogs/RenamePlayerDialog";
import { ReorderPlayerDialog } from "./dialogs/ReorderPlayerDialog";
import { ReorderTeamsDialog } from "./dialogs/ReorderTeamsDialog";
import { ScoresheetDialog } from "./dialogs/ScoresheetDialog";
import { useAppState } from "../contexts/StateContext";
import { AppState } from "../state/AppState";
import { ModalVisibilityStatus } from "../state/ModalVisibilityStatus";
import { RenameTeamDialog } from "./dialogs/RenameTeamDialog";
import { ImportFromQBJDialog } from "./dialogs/ImportFromQBJDialog";
import { ThrowOutQuestionDialog } from "./dialogs/ThrowOutQuestionDialog";

export const ModalDialogContainer = observer(function ModalDialogContainer() {
    // The Protest dialogs aren't here because they require extra information
    const appState: AppState = useAppState();
    if (appState.uiState.dialogState.visibleDialog === ModalVisibilityStatus.None) {
        return <></>;
    }

    return (
        <>
            <AddPlayerDialog />
            <AddQuestionsDialog />
            <CustomizeGameFormatDialog />
            <ErrataDialog />
            <ExportToJsonDialog />
            <ExportToSheetsDialog />
            <FixPointsDialog />
            <FontDialog />
            <HelpDialog />
            <KeyboardShortcutsDialog />
            <ImportGameDialog />
            <ImportFromQBJDialog />
            <MessageDialog />
            <NewGameDialog />
            <RenamePlayerDialog />
            <RenameTeamDialog />
            <ReorderPlayerDialog />
            <ReorderTeamsDialog />
            <ScoresheetDialog />
            <ThrowOutQuestionDialog />
        </>
    );
});

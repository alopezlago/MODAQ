import React from "react";
import { observer } from "mobx-react-lite";
import { DialogFooter, PrimaryButton, Label, DefaultButton } from "@fluentui/react";

import { AppState } from "../../state/AppState";
import { useAppState } from "../../contexts/StateContext";
import { IMessageDialogState, MessageDialogType } from "../../state/IMessageDialogState";
import { ModalVisibilityStatus } from "../../state/ModalVisibilityStatus";
import { ModalDialog } from "./ModalDialog";

export const MessageDialog = observer(function MessageDialog(): JSX.Element {
    const appState: AppState = useAppState();
    const closeHandler = (): void => hideDialog(appState);

    const messageDialog: IMessageDialogState | undefined = appState.uiState.dialogState.messageDialog;

    if (messageDialog == undefined) {
        return <></>;
    }

    // Hide this dialog first, since the handler could show another message
    const okHandler = () => {
        hideDialog(appState);

        if (messageDialog.onOK !== undefined) {
            messageDialog.onOK();
        }
    };

    const noButton: JSX.Element | undefined =
        messageDialog.type === MessageDialogType.YesNocCancel ? (
            <DefaultButton
                text={messageDialog.noLabel ?? "No"}
                onClick={() => {
                    hideDialog(appState);

                    if (messageDialog.onNo !== undefined) {
                        messageDialog.onNo();
                    }
                }}
            />
        ) : undefined;

    const cancelButton: JSX.Element | undefined =
        messageDialog.type === MessageDialogType.OK ? undefined : (
            <DefaultButton text="Cancel" onClick={closeHandler} />
        );

    const okButtonText =
        messageDialog.type === MessageDialogType.YesNocCancel
            ? messageDialog.yesLabel ?? "Yes"
            : messageDialog.okLabel ?? "OK";

    return (
        <ModalDialog
            title={messageDialog.title}
            visibilityStatus={ModalVisibilityStatus.Message}
            maxWidth="30vw"
            onDismiss={closeHandler}
        >
            <Label>{messageDialog?.message}</Label>
            <DialogFooter>
                <PrimaryButton text={okButtonText} onClick={okHandler} />
                {noButton}
                {cancelButton}
            </DialogFooter>
        </ModalDialog>
    );
});

function hideDialog(appState: AppState): void {
    appState.uiState.dialogState.hideMessageDialog();
}

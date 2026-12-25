import * as React from "react";
import * as ReactDOM from "react-dom";

import { IPhoneHost } from "../contexts/PhoneHostContext";
import { IPublicRoomState, KlaxonApi, KlaxonClient, moderatorLink } from "./klaxonClient";
import { DirectorMessages } from "./DirectorMessages";

// Klaxon's side of MODAQ's phone view, which covers this page with the question alone. The buzz panel is still there
// under it, and opens over it as a page of its own (body.kx-phone-panel in moderator.css).

const panelClass = "kx-phone-panel";

/** What the phone view's menu says about this room, and the button that shuts the buzz panel once it's open. */
export function usePhoneHost(client: KlaxonClient, state: IPublicRoomState | undefined): [IPhoneHost, React.ReactNode] {
    const [isOpen, setIsOpen] = React.useState(false);
    React.useEffect(() => {
        document.body.classList.toggle(panelClass, isOpen);
        return () => document.body.classList.remove(panelClass);
    }, [isOpen]);

    const stuck = useStuckAlert(client)[0];
    const isShootout = state?.shootout != undefined;
    const joining = (state?.members ?? []).filter((m) => m.role === "pending").length;
    const protests = (state?.protests ?? []).filter((p) => p.status === "lodged" || p.status === "open").length;
    const attention =
        [
            stuck != undefined ? "Buzzer stuck" : "",
            joining > 0 ? `${joining} asking to join` : "",
            protests > 0 ? `${protests} ${protests === 1 ? "protest" : "protests"}` : "",
        ]
            .filter((text) => text !== "")
            .join(" · ") || undefined;
    // By name, as the header has it. The link works before the name is in.
    const tournamentCode = state?.tournamentCode || undefined;
    const [tournamentName, setTournamentName] = React.useState<string | undefined>(undefined);
    React.useEffect(() => {
        if (tournamentCode == undefined) {
            return;
        }
        let gone = false;
        KlaxonApi.getTournament(tournamentCode)
            .then((t) => {
                if (!gone) setTournamentName(t.name);
            })
            .catch(() => undefined);
        return () => {
            gone = true;
        };
    }, [tournamentCode]);
    const host = React.useMemo<IPhoneHost>(
        () => ({
            label: isShootout ? "Standings, buzzer, chat" : state?.chatOn ? "Buzzer, players, chat" : "Buzzer, players",
            attention,
            hideScore: isShootout,
            onOpen: () => setIsOpen(true),
            links: [
                { label: "Klaxon home", href: "/" },
                ...(tournamentCode == undefined
                    ? []
                    : [
                          {
                              label: tournamentName ?? "Tournament",
                              href: `/tp/${tournamentCode}?room=${client.code}`,
                          },
                      ]),
            ],
        }),
        [isShootout, state?.chatOn, attention, tournamentCode, tournamentName, client]
    );
    const close = isOpen
        ? ReactDOM.createPortal(
              <button className="kx-phone-panel-close" onClick={() => setIsOpen(false)}>
                  ‹ Back to the question
              </button>,
              document.body
          )
        : undefined;
    return [host, close];
}

function useStuckAlert(client: KlaxonClient): [{ name: string; team?: string | null } | undefined, () => void] {
    const [stuck, setStuck] = React.useState<{ name: string; team?: string | null } | undefined>(undefined);
    React.useEffect(() => client.onStuckAlert(setStuck), [client]);
    return [stuck, () => setStuck(undefined)];
}

/** What can't wait for the reader to open a menu, by the answer line. Only in the phone view. */
export function PhoneAlerts(props: { client: KlaxonClient; state: IPublicRoomState | undefined }): JSX.Element {
    const { client, state } = props;
    const [stuck, dismiss] = useStuckAlert(client);
    const head = state?.queue?.[0];
    const member = head == undefined ? undefined : (state?.members ?? []).find((m) => m.id === head.playerId);
    // MODAQ can only give a buzz to someone on a team
    const nobody =
        head != undefined && !(member?.rosterTeam || member?.effectiveTeam || member?.team || "").trim()
            ? member?.name || head.name
            : undefined;
    return (
        <div className="kx-phone-only">
            <DirectorMessages client={client} />
            {stuck != undefined && (
                <div className="kx-phone-alert" role="alert">
                    <span>{stuck.name} says the buzzer isn’t clear.</span>
                    <button
                        onClick={() => {
                            client.resetBuzzer();
                            dismiss();
                        }}
                    >
                        Clear it
                    </button>
                    <button onClick={dismiss}>Dismiss</button>
                </div>
            )}
            {nobody != undefined && (
                <div className="kx-phone-alert" role="alert">
                    <span>{nobody} buzzed in, but isn’t on a team.</span>
                    <button onClick={() => client.resetBuzzer()}>Clear</button>
                </div>
            )}
        </div>
    );
}

/** The moderator link as a code to point a phone at. */
export function ReadOnPhone(props: { code: string; onClose: () => void }): JSX.Element {
    const dialogRef = React.useRef<HTMLDialogElement>(null);
    const onCloseRef = React.useRef(props.onClose);
    onCloseRef.current = props.onClose;
    const [svg, setSvg] = React.useState("");
    const link = moderatorLink(props.code);
    React.useEffect(() => {
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) {
            dialog.showModal();
        }
        const onClose = (): void => onCloseRef.current();
        dialog?.addEventListener("close", onClose);
        return () => dialog?.removeEventListener("close", onClose);
    }, []);
    React.useEffect(() => {
        if (link == undefined) {
            return;
        }
        const library = "/js/vendor-qrcode.js";
        import(/* @vite-ignore */ library)
            .then(({ default: qrcode }) => {
                const code = qrcode(0, "M");
                code.addData(link);
                code.make();
                setSvg(code.createSvgTag({ cellSize: 4, margin: 16, scalable: true, alt: "QR code for the moderator link" }));
            })
            .catch(() => undefined);
    }, [link]);
    return (
        <dialog ref={dialogRef} className="mc-dialog kx-phone-dialog">
            <div className="mc-head">
                <h2>Read from your phone</h2>
                <button className="mc-close" onClick={() => dialogRef.current?.close()} aria-label="Close">
                    ✕
                </button>
            </div>
            {link != undefined ? (
                <>
                    <p className="mc-lead">Scan this. Both screens score the same game.</p>
                    <div className="kx-phone-qr" dangerouslySetInnerHTML={{ __html: svg }} />
                    <p className="mc-lead">It makes whoever scans it a moderator here, so keep it off the players’ screen.</p>
                </>
            ) : (
                <p className="mc-lead">
                    Sign in to Klaxon on your phone, then open {location.host}/modaq?room={props.code}
                </p>
            )}
        </dialog>
    );
}

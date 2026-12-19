import * as React from "react";

import { SCHEMES, normalizeScheme, schemeLabel } from "./scoring";

// The scoring menu: the usual schemes, and "Custom…" for anything else, typed as "20/15/10/0".
export function SchemePicker(props: {
    value: string;
    onChange: (scheme: string) => void;
    id?: string;
    className?: string;
    title?: string;
    disabled?: boolean;
}): JSX.Element {
    const { value, onChange } = props;
    const [typing, setTyping] = React.useState(false);
    const [text, setText] = React.useState(value);
    const [error, setError] = React.useState("");
    const known = SCHEMES.some((s) => s.value === value);

    const apply = (): void => {
        const next: string | undefined = normalizeScheme(text);
        if (next == undefined) {
            setError("Superpower, power, correct answer, neg: like 20/15/10/0. Biggest first.");
            return;
        }
        setError("");
        setTyping(false);
        if (next !== value) onChange(next);
    };

    return (
        <span className="scheme-picker">
            <select
                id={props.id}
                className={props.className}
                aria-label={props.id ? undefined : "Scoring"}
                title={props.title}
                disabled={props.disabled}
                value={typing ? "custom" : value}
                onChange={(e) => {
                    if (e.target.value === "custom") {
                        setText(value);
                        setTyping(true);
                        return;
                    }
                    setTyping(false);
                    setError("");
                    if (e.target.value !== value) onChange(e.target.value);
                }}
            >
                {SCHEMES.map((s) => (
                    <option key={s.value} value={s.value}>
                        {s.label}
                    </option>
                ))}
                {!known && <option value={value}>{schemeLabel(value)}</option>}
                <option value="custom">Custom…</option>
            </select>
            {typing && (
                <React.Fragment>
                    <input
                        type="text"
                        autoFocus
                        size={12}
                        maxLength={24}
                        value={text}
                        aria-label="Points: superpower, power, correct answer, neg"
                        title="Superpower, power, correct answer, neg. A neg of 0 is no negs."
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                apply();
                            }
                        }}
                    />
                    <button type="button" onClick={apply}>
                        Use
                    </button>
                </React.Fragment>
            )}
            {error && (
                <span className="scheme-error" role="alert">
                    {error}
                </span>
            )}
        </span>
    );
}

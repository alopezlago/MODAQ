// "How do I sound?": the moderator reads a short passage, hears it back, and gets plain feedback on volume,
// distortion, noise, hum, clarity, pops, room echo, and whether a speech recognizer (read-along's kind) can follow
// them. The recording never leaves the browser; the measurements are in micAnalysis.ts.

import * as React from "react";
import { analyzeClip, IMicAnalysis, MicStatus, qualityCheck, worstStatus } from "./micAnalysis";
import { scoreQuality } from "./micQuality";
import { isReadAlongListening } from "../speech/ReadAlongDiagnostics";
import { isBraveBrowser } from "../speech/WebSpeechEngine";

export const MIC_CHECK_PASSAGE =
    "This scientist kept notebooks on thousands of pea plants grown over eight summers in a monastery garden. " +
    "For ten points, name this monk who showed that parents pass traits to their children in fixed ratios.";

const maxRecordSec = 25;
const deviceKey = "kx_micCheckDevice";
const cleanupKey = "kx_micCheckCleanup";

// This project's TypeScript DOM library predates MediaRecorder; the parts used here
interface IMediaRecorder {
    readonly state: "inactive" | "recording" | "paused";
    readonly mimeType: string;
    ondataavailable: ((event: { data: Blob }) => void) | null;
    onstop: (() => void) | null;
    start(timeslice?: number): void;
    stop(): void;
}
interface IMediaRecorderCtor {
    new (stream: MediaStream, options?: { mimeType?: string; audioBitsPerSecond?: number }): IMediaRecorder;
    isTypeSupported?(type: string): boolean;
}
const MediaRecorder: IMediaRecorderCtor | undefined = (window as unknown as { MediaRecorder?: IMediaRecorderCtor })
    .MediaRecorder;

type Phase ="idle" | "starting" | "recording" | "analyzing" | "done" | "error";

interface IRecognitionResultList {
    length: number;
    [index: number]: { isFinal: boolean; 0: { transcript: string } };
}
interface IRecognition {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onresult: ((event: { resultIndex: number; results: IRecognitionResultList }) => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
}
type RecognitionCtor = new () => IRecognition;

function recognitionCtor(): RecognitionCtor | undefined {
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const readStored = (key: string): string | null => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};
const writeStored = (key: string, value: string): void => {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* private window: the choice just isn't remembered */
    }
};

function pickMimeType(): string | undefined {
    const supported = MediaRecorder?.isTypeSupported;
    if (!supported) {
        return undefined;
    }
    return ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => supported.call(MediaRecorder, t));
}

const summaryText: Record<MicStatus, string> = {
    good: "You sound good.",
    warn: "Mostly good. A few things to look at.",
    bad: "This won't sound good to players. See below.",
    info: "",
};

/** 16-bit mono WAV */
function toWav(samples: Float32Array, sampleRate: number): Blob {
    const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const text = (at: number, s: string): void => {
        for (let i = 0; i < s.length; i++) {
            view.setUint8(at + i, s.charCodeAt(i));
        }
    };
    text(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    text(8, "WAVE");
    text(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, "data");
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
        view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
    }
    return new Blob([view], { type: "audio/wav" });
}

const clock = (sec: number): string => `0:${String(Math.floor(sec)).padStart(2, "0")}`;

/** Everything one recording holds open, so stopping or closing can release it all */
interface ITake {
    stream: MediaStream;
    context: AudioContext;
    recorder: IMediaRecorder;
    chunks: Blob[];
    recognition?: IRecognition;
    finals: string[];
    interim: string;
    recognitionError?: string;
    recognitionEnded?: () => void;
    skipped?: string;
    autoGain: boolean;
    raf: number;
    timer: number;
    startedAt: number;
}

export function MicCheck(props: { onClose: () => void }): JSX.Element {
    const dialogRef = React.useRef<HTMLDialogElement>(null);
    const meterRef = React.useRef<HTMLDivElement>(null);
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const cursorRef = React.useRef<HTMLDivElement>(null);
    const audioRef = React.useRef<HTMLAudioElement>(null);
    const take = React.useRef<ITake | undefined>(undefined);

    const [phase, setPhase] = React.useState<Phase>("idle");
    const [error, setError] = React.useState("");
    const [elapsed, setElapsed] = React.useState(0);
    const [devices, setDevices] = React.useState<MediaDeviceInfo[]>([]);
    const [deviceId, setDeviceId] = React.useState<string>(() => readStored(deviceKey) ?? "");
    const [cleanup, setCleanup] = React.useState<boolean>(() => readStored(cleanupKey) !== "off");
    const [clipUrl, setClipUrl] = React.useState<string | undefined>(undefined);
    const [result, setResult] = React.useState<IMicAnalysis | undefined>(undefined);
    const [setup, setSetup] = React.useState("");
    const [scoring, setScoring] = React.useState(false);
    // Bumped on every new recording, so a score that arrives late for an old clip is dropped
    const takeNumber = React.useRef(0);
    const [defaultGroup, setDefaultGroup] = React.useState<string | undefined>(undefined);

    const refreshDevices = React.useCallback(async (): Promise<void> => {
        try {
            const all = await navigator.mediaDevices.enumerateDevices();
            // Chromium lists the system default again as "default", sharing the real device's group
            setDefaultGroup(all.find((d) => d.kind === "audioinput" && d.deviceId === "default")?.groupId);
            setDevices(all.filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications"));
        } catch {
            setDevices([]);
        }
    }, []);

    const release = React.useCallback((): void => {
        const t = take.current;
        if (!t) {
            return;
        }
        take.current = undefined;
        cancelAnimationFrame(t.raf);
        clearInterval(t.timer);
        try {
            t.recognition?.abort();
        } catch {
            /* already ended */
        }
        if (t.recorder.state !== "inactive") {
            t.recorder.onstop = null;
            t.recorder.stop();
        }
        t.stream.getTracks().forEach((track) => track.stop());
        void t.context.close().catch(() => undefined);
    }, []);

    React.useEffect(() => {
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) {
            dialog.showModal();
        }
        // Closed by Escape or by the close button
        const onClose = props.onClose;
        dialog?.addEventListener("close", onClose);
        void refreshDevices();
        return () => {
            dialog?.removeEventListener("close", onClose);
            release();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshDevices, release]);

    React.useEffect(
        () => () => {
            if (clipUrl) {
                URL.revokeObjectURL(clipUrl);
            }
        },
        [clipUrl]
    );

    const finish = React.useCallback(async (): Promise<void> => {
        const t = take.current;
        if (!t || t.recorder.state === "inactive") {
            return;
        }
        setPhase("analyzing");
        cancelAnimationFrame(t.raf);
        clearInterval(t.timer);

        const stopped = new Promise<void>((resolve) => (t.recorder.onstop = () => resolve()));
        t.recorder.stop();
        // The recognizer hands over its last words after stop(); give it a moment
        const recognized = new Promise<void>((resolve) => {
            if (!t.recognition) {
                resolve();
                return;
            }
            t.recognitionEnded = resolve;
            try {
                t.recognition.stop();
            } catch {
                resolve();
            }
            setTimeout(resolve, 2000);
        });
        await Promise.all([stopped, recognized]);
        t.stream.getTracks().forEach((track) => track.stop());

        const blob = new Blob(t.chunks, { type: t.recorder.mimeType || "audio/webm" });
        try {
            const buffer = await t.context.decodeAudioData(await blob.arrayBuffer());
            // The recorder's file has no length in its header, so the player can't show one or seek. Play back
            // the decoded audio as a WAV instead.
            setClipUrl(URL.createObjectURL(toWav(buffer.getChannelData(0), buffer.sampleRate)));
            const transcript = [...t.finals, t.interim].join(" ").trim();
            let skipped = t.skipped;
            if (!skipped && transcript === "") {
                skipped =
                    t.recognitionError === "network"
                        ? "Speech service unreachable"
                        : t.recognitionError === "not-allowed" || t.recognitionError === "service-not-allowed"
                        ? "Speech recognition is blocked here"
                        : "No answer from the speech service";
            }
            const analysis = analyzeClip(buffer.getChannelData(0), buffer.sampleRate, {
                expectedText: MIC_CHECK_PASSAGE,
                transcript: skipped ? undefined : transcript,
                recognitionSkipped: skipped,
                secondChannel: buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : undefined,
                autoGain: t.autoGain,
            });
            console.info("[mic check]", analysis.measures);
            setResult(analysis);
            setPhase("done");
            if (analysis.heardSpeech) {
                // The listener-panel score takes a few seconds (and a one-time download), so it arrives after the
                // signal checks. If it can't run, the row is simply left out.
                const number = takeNumber.current;
                setScoring(true);
                const started = performance.now();
                scoreQuality(buffer.getChannelData(0), buffer.sampleRate)
                    .then((q) => {
                        console.info("[mic check] quality", q, `${Math.round(performance.now() - started)} ms`);
                        if (number !== takeNumber.current) {
                            return;
                        }
                        const checks = [qualityCheck(q, analysis.measures.cutoff), ...analysis.checks];
                        setResult({ ...analysis, checks, overall: worstStatus(checks), measures: { ...analysis.measures, ...q } });
                    })
                    .catch((e) => console.warn("[mic check] quality score unavailable", e))
                    .finally(() => number === takeNumber.current && setScoring(false));
            }
        } catch {
            setClipUrl(URL.createObjectURL(blob));
            setError("This browser couldn't read the recording back. You can still play it.");
            setPhase("error");
        } finally {
            take.current = undefined;
            void t.context.close().catch(() => undefined);
        }
    }, []);

    const start = React.useCallback(async (): Promise<void> => {
        release();
        takeNumber.current++;
        setScoring(false);
        setResult(undefined);
        setError("");
        setClipUrl(undefined);
        setElapsed(0);
        setPhase("starting");

        const mimeType = pickMimeType();
        if (!navigator.mediaDevices?.getUserMedia || !MediaRecorder) {
            setError("This browser can't record audio.");
            setPhase("error");
            return;
        }
        let stream: MediaStream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    deviceId: deviceId ? { exact: deviceId } : undefined,
                    echoCancellation: cleanup,
                    noiseSuppression: cleanup,
                    autoGainControl: cleanup,
                },
            });
        } catch (e) {
            const name = (e as { name?: string }).name;
            setError(
                name === "NotAllowedError"
                    ? "The browser isn't allowed to use the microphone. Allow it from the icon in the address bar, then try again."
                    : name === "OverconstrainedError" || name === "NotFoundError"
                    ? "That microphone isn't connected. Pick another one."
                    : "The microphone couldn't be opened. Another app may be using it."
            );
            setPhase("error");
            if (name === "OverconstrainedError") {
                setDeviceId("");
            }
            return;
        }
        void refreshDevices();

        const track = stream.getAudioTracks()[0];
        const settings = track.getSettings();
        setSetup(
            [
                track.label || "Microphone",
                settings.sampleRate ? `${Math.round(settings.sampleRate / 100) / 10} kHz` : undefined,
                settings.channelCount === 2 ? "stereo" : undefined,
                cleanup ? "call cleanup on" : "raw",
            ]
                .filter(Boolean)
                .join(" · ")
        );

        const context = new AudioContext();
        void context.resume().catch(() => undefined);
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        context.createMediaStreamSource(stream).connect(analyser);
        const levels = new Float32Array(analyser.fftSize);

        const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 128000 } : undefined);
        const t: ITake = {
            stream,
            context,
            recorder,
            chunks: [],
            finals: [],
            interim: "",
            autoGain: settings.autoGainControl ?? cleanup,
            raf: 0,
            timer: 0,
            startedAt: performance.now(),
        };
        take.current = t;
        recorder.ondataavailable = (e: { data: Blob }) => {
            if (e.data.size > 0) {
                t.chunks.push(e.data);
            }
        };
        recorder.start(250);

        // The recognizer listens to the system's default microphone, not the stream above
        const Ctor = recognitionCtor();
        const chosen = devices.find((d) => d.deviceId === deviceId);
        if (!Ctor) {
            t.skipped = "Not available in this browser";
        } else if (isBraveBrowser()) {
            t.skipped = "Not available in Brave";
        } else if (isReadAlongListening()) {
            t.skipped = "Skipped while read-along is listening";
        } else if (deviceId && !(defaultGroup && chosen?.groupId === defaultGroup)) {
            t.skipped = "Only checked on your default microphone";
        } else {
            const recognition = new Ctor();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.lang = document.documentElement.lang || "en-US";
            recognition.onresult = (event) => {
                let interim = "";
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const r = event.results[i];
                    if (r.isFinal) {
                        t.finals.push(r[0].transcript);
                    } else {
                        interim += r[0].transcript;
                    }
                }
                t.interim = interim;
            };
            recognition.onerror = (event) => (t.recognitionError = event.error);
            recognition.onend = () => {
                // Sessions end on their own after a silence; keep listening until the take stops
                if (take.current === t && recorder.state === "recording" && !t.recognitionEnded) {
                    try {
                        recognition.start();
                        return;
                    } catch {
                        /* fall through */
                    }
                }
                t.recognitionEnded?.();
            };
            try {
                recognition.start();
                t.recognition = recognition;
            } catch {
                t.skipped = "Speech recognition didn't start";
            }
        }

        const draw = (): void => {
            analyser.getFloatTimeDomainData(levels);
            let peak = 0;
            for (let i = 0; i < levels.length; i++) {
                peak = Math.max(peak, Math.abs(levels[i]));
            }
            const db = peak > 0 ? 20 * Math.log10(peak) : -100;
            if (meterRef.current) {
                meterRef.current.style.width = `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`;
                meterRef.current.dataset.hot = db > -1 ? "1" : "";
            }
            t.raf = requestAnimationFrame(draw);
        };
        t.raf = requestAnimationFrame(draw);
        t.timer = window.setInterval(() => {
            const sec = (performance.now() - t.startedAt) / 1000;
            setElapsed(sec);
            if (sec >= maxRecordSec) {
                void finish();
            }
        }, 250);
        setPhase("recording");
    }, [cleanup, defaultGroup, deviceId, devices, finish, refreshDevices, release]);

    // Draw the clip's loudness, with the noise floor marked
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !result) {
            return;
        }
        const ratio = window.devicePixelRatio || 1;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        canvas.width = width * ratio;
        canvas.height = height * ratio;
        const g = canvas.getContext("2d");
        if (!g) {
            return;
        }
        g.scale(ratio, ratio);
        const style = getComputedStyle(canvas);
        const ink = style.getPropertyValue("--mc-wave").trim() || "#4338b8";
        const faint = style.getPropertyValue("--mc-floor").trim() || "#999";
        const env = result.envelope;
        const y = (db: number): number => height - (Math.max(0, Math.min(70, db + 70)) / 70) * height;
        const step = env.length / width;
        g.fillStyle = ink;
        for (let x = 0; x < width; x++) {
            let top = -120;
            for (let i = Math.floor(x * step); i < Math.min(env.length, Math.floor((x + 1) * step) + 1); i++) {
                top = Math.max(top, env[i]);
            }
            const h = height - y(top);
            g.fillRect(x, (height - h) / 2, 1, Math.max(1, h));
        }
        g.strokeStyle = faint;
        g.setLineDash([3, 3]);
        const floorH = height - y(result.noiseDb);
        for (const yy of [(height - floorH) / 2, (height + floorH) / 2]) {
            g.beginPath();
            g.moveTo(0, yy);
            g.lineTo(width, yy);
            g.stroke();
        }
        // The canvas appears with the "done" phase, a render after the result arrives
    }, [result, phase]);

    // Playback cursor over the drawing
    React.useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !result) {
            return;
        }
        let raf = 0;
        const move = (): void => {
            if (cursorRef.current && result.durationSec > 0) {
                cursorRef.current.style.left = `${Math.min(100, (audio.currentTime / result.durationSec) * 100)}%`;
                cursorRef.current.style.opacity = audio.currentTime > 0 ? "1" : "0";
            }
            if (!audio.paused) {
                raf = requestAnimationFrame(move);
            }
        };
        const onPlay = (): void => {
            raf = requestAnimationFrame(move);
        };
        audio.addEventListener("play", onPlay);
        audio.addEventListener("seeked", move);
        audio.addEventListener("ended", move);
        return () => {
            cancelAnimationFrame(raf);
            audio.removeEventListener("play", onPlay);
            audio.removeEventListener("seeked", move);
            audio.removeEventListener("ended", move);
        };
    }, [result, clipUrl]);

    const close = (): void => {
        release();
        dialogRef.current?.close();
    };

    const busy = phase === "starting" || phase === "recording" || phase === "analyzing";

    return (
        <dialog
            ref={dialogRef}
            className="mc-dialog"
            aria-labelledby="mc-title"
            // MODAQ's shortcuts listen on the document; keys typed here are for this panel only
            onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}
            onKeyUp={(e) => e.stopPropagation()}
        >
            <div className="mc-head">
                <h2 id="mc-title">How do I sound?</h2>
                <button className="mc-close" onClick={close} aria-label="Close">
                    ×
                </button>
            </div>

            <p className="mc-lead">Read this out loud as you would a tossup. Then stay quiet for two seconds and press Stop.</p>
            <blockquote className="mc-passage">{MIC_CHECK_PASSAGE}</blockquote>

            <div className="mc-controls">
                <label className="mc-field">
                    <span>Microphone</span>
                    <select
                        value={deviceId}
                        disabled={busy}
                        onChange={(e) => {
                            setDeviceId(e.target.value);
                            writeStored(deviceKey, e.target.value);
                        }}
                    >
                        <option value="">System default</option>
                        {devices.map((d, i) => (
                            <option key={d.deviceId || i} value={d.deviceId}>
                                {d.label || `Microphone ${i + 1}`}
                            </option>
                        ))}
                    </select>
                </label>
                <label
                    className="mc-check"
                    title="Echo cancellation, noise suppression and automatic volume, as Discord and Zoom use. Turn it off to hear the raw microphone."
                >
                    <input
                        type="checkbox"
                        checked={cleanup}
                        disabled={busy}
                        onChange={(e) => {
                            setCleanup(e.target.checked);
                            writeStored(cleanupKey, e.target.checked ? "on" : "off");
                        }}
                    />
                    Call cleanup
                </label>
            </div>

            <div className="mc-record">
                {phase === "recording" ? (
                    <button className="mc-primary mc-stop" onClick={() => void finish()}>
                        ■ Stop <span className="mc-clock">{clock(elapsed)}</span>
                    </button>
                ) : (
                    <button className="mc-primary" onClick={() => void start()} disabled={busy}>
                        {phase === "starting" ? "Opening microphone…" : phase === "analyzing" ? "Listening back…" : clipUrl ? "● Record again" : "● Start recording"}
                    </button>
                )}
                {phase === "recording" && (
                    <div className="mc-meter" aria-hidden="true">
                        <div ref={meterRef} className="mc-meter-fill" />
                    </div>
                )}
            </div>

            {error && (
                <p className="mc-error" role="alert">
                    {error}
                </p>
            )}

            {clipUrl && (phase === "done" || phase === "error") && (
                <div className="mc-playback">
                    {result && (
                        <div className="mc-wave" title="Your clip. The dashed lines are the room's background level.">
                            <canvas ref={canvasRef} />
                            <div ref={cursorRef} className="mc-cursor" />
                        </div>
                    )}
                    <audio ref={audioRef} src={clipUrl} controls preload="auto" />
                    <p className="mc-setup">
                        {setup}
                        {setup && " · "}
                        <a href={clipUrl} download={`mic-check-${cleanup ? "cleanup" : "raw"}.wav`}>
                            Save recording
                        </a>
                    </p>
                </div>
            )}

            {result && phase === "done" && (
                <section className="mc-results" aria-live="polite">
                    <p className={`mc-summary mc-${result.overall}`}>
                        {result.overall === "good" && result.checks.some((c) => c.id === "mos" && c.value === "Excellent")
                            ? "You sound great."
                            : summaryText[result.overall]}
                    </p>
                    <ul>
                        {scoring && (
                            <li className="mc-row mc-info">
                                <span className="mc-dot" aria-hidden="true" />
                                <span className="mc-label">Overall sound</span>
                                <span className="mc-value">Scoring…</span>
                            </li>
                        )}
                        {result.checks.map((c) => (
                            <li key={c.id} className={`mc-row mc-${c.status}`}>
                                <span className="mc-dot" aria-hidden="true" />
                                <span className="mc-label">{c.label}</span>
                                <span className="mc-value">{c.value}</span>
                                {c.tip && c.status !== "good" && <span className="mc-tip">{c.tip}</span>}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <p className="mc-foot">
                The recording stays on this computer. The read-along check sends your voice to the browser&apos;s speech
                service, as read-along does. The overall score comes from Microsoft&apos;s DNSMOS model (CC BY 4.0), run
                here.
            </p>
        </dialog>
    );
}

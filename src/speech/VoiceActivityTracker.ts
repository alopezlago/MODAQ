import { keepAudioContextRunning } from "./AudioContextUtils";

// Lightweight local voice activity detector (VAD) for the moderator scorecard.
// Never records or stores audio: only emits [startMs, endMs, levelDb] speech bursts by polling RMS energy every 40 ms.
// Uses adaptive noise-floor tracking with hysteresis so fans/AC don't latch it on and mid-word dips don't split bursts.

const analysisIntervalInMs = 40;
const floorDb = -100;

// Adaptive noise floor bounds and smoothing rates
const initialNoiseFloorDb = -55;
const minNoiseFloorDb = -85;
const maxNoiseFloorDb = -30;
const floorDownAlpha = 0.08;
const floorUpAlpha = 0.005;

// Speech onset / offset thresholds above noise floor (with absolute minimums)
const onsetMarginDb = 12;
const onsetMinDb = -48;
const offsetMarginDb = 7;
const offsetMinDb = -53;

// Debounce frames: ~80 ms loud to start, ~280 ms quiet to end, drop micro-blips under 120 ms (clicks/taps)
const requiredOnsetFrames = 2;
const requiredOffsetFrames = 7;
const minimumBurstDurationMs = 120;

export type VoiceBurst = [start: number, end: number, levelDb?: number];

/**
 * Pure frame-by-frame voice activity detector over RMS levels (dBFS). Separated from Web Audio so it can be
 * tested deterministically without browser APIs.
 */
export class VadProcessor {
    private readonly onBurst: (burst: VoiceBurst) => void;

    private noiseFloorDb: number;

    private inSpeech: boolean;

    private loudFrames: number;

    private quietFrames: number;

    private candidateStartAt: number;

    private burstStartAt: number;

    private lastLoudAt: number;

    private levelPowerSum: number;

    private levelFrameCount: number;

    constructor(onBurst: (burst: VoiceBurst) => void) {
        this.onBurst = onBurst;
        this.noiseFloorDb = initialNoiseFloorDb;
        this.inSpeech = false;
        this.loudFrames = 0;
        this.quietFrames = 0;
        this.candidateStartAt = 0;
        this.burstStartAt = 0;
        this.lastLoudAt = 0;
        this.levelPowerSum = 0;
        this.levelFrameCount = 0;
    }

    public get isSpeaking(): boolean {
        return this.inSpeech;
    }

    public processFrame(rmsDb: number, now: number): void {
        const db: number = Number.isFinite(rmsDb) ? Math.max(floorDb, Math.min(0, rmsDb)) : floorDb;
        const onsetThreshold: number = Math.max(this.noiseFloorDb + onsetMarginDb, onsetMinDb);
        const offsetThreshold: number = Math.max(this.noiseFloorDb + offsetMarginDb, offsetMinDb);

        if (!this.inSpeech) {
            if (db >= onsetThreshold) {
                if (this.loudFrames === 0) {
                    this.candidateStartAt = now;
                    this.levelPowerSum = 0;
                    this.levelFrameCount = 0;
                }
                this.loudFrames++;
                this.lastLoudAt = now;
                this.levelPowerSum += Math.pow(10, db / 10);
                this.levelFrameCount++;

                if (this.loudFrames >= requiredOnsetFrames) {
                    this.inSpeech = true;
                    this.burstStartAt = this.candidateStartAt;
                    this.quietFrames = 0;
                }
            } else {
                this.loudFrames = 0;
                this.adaptNoiseFloor(db);
            }
            return;
        }

        // Currently in a speech burst
        if (db >= offsetThreshold) {
            this.quietFrames = 0;
            this.lastLoudAt = now;
            this.levelPowerSum += Math.pow(10, db / 10);
            this.levelFrameCount++;
        } else {
            this.quietFrames++;
            if (this.quietFrames >= requiredOffsetFrames) {
                this.emitBurst();
                this.adaptNoiseFloor(db);
            }
        }
    }

    /** Ends any in-progress speech burst (e.g. when changing questions or stopping). */
    public flush(): void {
        if (this.inSpeech) {
            this.emitBurst();
        }
        this.loudFrames = 0;
        this.quietFrames = 0;
    }

    private emitBurst(): void {
        const start: number = this.burstStartAt;
        const end: number = this.lastLoudAt;
        const avgPower: number = this.levelFrameCount > 0 ? this.levelPowerSum / this.levelFrameCount : 0;
        const levelDb: number | undefined =
            avgPower > 0 ? Math.round(Math.max(floorDb, 10 * Math.log10(avgPower)) * 10) / 10 : undefined;

        this.inSpeech = false;
        this.loudFrames = 0;
        this.quietFrames = 0;
        this.levelPowerSum = 0;
        this.levelFrameCount = 0;

        if (end - start >= minimumBurstDurationMs) {
            this.onBurst(levelDb != undefined ? [start, end, levelDb] : [start, end]);
        }
    }

    private adaptNoiseFloor(db: number): void {
        const clamped: number = Math.max(minNoiseFloorDb, Math.min(maxNoiseFloorDb, db));
        const alpha: number = clamped < this.noiseFloorDb ? floorDownAlpha : floorUpAlpha;
        this.noiseFloorDb = this.noiseFloorDb * (1 - alpha) + clamped * alpha;
    }
}

/**
 * Listens passively to the microphone via Web Audio AnalyserNode and emits VoiceBurst spans.
 * Safe to stop immediately if the speech recognizer reports an audio capture conflict (e.g. iOS Safari).
 */
export class VoiceActivityTracker {
    private readonly processor: VadProcessor;

    private active: boolean;

    private mediaStream: MediaStream | undefined;

    private audioContext: AudioContext | undefined;

    private analyser: AnalyserNode | undefined;

    private samples: Float32Array | undefined;

    private intervalId: number | undefined;

    private stopResumingAudioContext: (() => void) | undefined;

    constructor(onBurst: (burst: VoiceBurst) => void) {
        this.processor = new VadProcessor(onBurst);
        this.active = false;
    }

    public static isSupported(): boolean {
        return (
            typeof window !== "undefined" &&
            typeof AudioContext !== "undefined" &&
            navigator.mediaDevices?.getUserMedia != undefined
        );
    }

    public start(): void {
        if (this.active) {
            return;
        }
        this.active = true;
        void this.initialize();
    }

    public flush(): void {
        this.processor.flush();
    }

    public stop(): void {
        this.active = false;
        this.processor.flush();

        if (this.intervalId != undefined) {
            window.clearInterval(this.intervalId);
            this.intervalId = undefined;
        }

        this.analyser = undefined;
        this.samples = undefined;

        this.stopResumingAudioContext?.();
        this.stopResumingAudioContext = undefined;

        if (this.audioContext != undefined) {
            void this.audioContext.close().catch(() => undefined);
            this.audioContext = undefined;
        }

        if (this.mediaStream != undefined) {
            this.mediaStream.getTracks().forEach((track) => track.stop());
            this.mediaStream = undefined;
        }
    }

    private async initialize(): Promise<void> {
        try {
            const mediaStream: MediaStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: false,
                },
            });

            if (!this.active) {
                mediaStream.getTracks().forEach((track) => track.stop());
                return;
            }

            this.mediaStream = mediaStream;
            this.audioContext = new AudioContext();
            this.stopResumingAudioContext = keepAudioContextRunning(this.audioContext);

            const source: MediaStreamAudioSourceNode = this.audioContext.createMediaStreamSource(mediaStream);
            const analyser: AnalyserNode = this.audioContext.createAnalyser();
            analyser.fftSize = 1024;
            source.connect(analyser);
            this.analyser = analyser;
            this.samples = new Float32Array(analyser.fftSize);

            this.intervalId = window.setInterval(() => this.sample(), analysisIntervalInMs);
        } catch {
            // Optional enhancement for the scorecard; never interrupt read-along if capture fails
            this.stop();
        }
    }

    private sample(): void {
        if (this.analyser == undefined || this.samples == undefined) {
            return;
        }

        this.analyser.getFloatTimeDomainData(this.samples);
        let sumSq = 0;
        for (let i = 0; i < this.samples.length; i++) {
            const s: number = this.samples[i];
            sumSq += s * s;
        }
        const rms: number = Math.sqrt(sumSq / this.samples.length);
        const rmsDb: number = rms > 0 ? 20 * Math.log10(rms) : floorDb;
        this.processor.processFrame(rmsDb, Date.now());
    }
}

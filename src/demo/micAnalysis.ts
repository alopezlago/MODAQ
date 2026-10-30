// "How do I sound?": measurements on a short recording of the moderator reading a passage, then a few seconds of
// quiet. Pure functions over raw samples (no DOM, no Web Audio) so they can be tested on files.
//
// Every threshold here was set against test clips made with Windows' text-to-speech voice and altered copies of it
// (quieter, clipped, phone-band, muffled, noisy, humming, reverberant, popping); see the comments on each. They are
// pointers for a moderator, not a lab measurement.

export type MicStatus = "good" | "warn" | "bad" | "info";

export interface IMicCheck {
    id: string;
    label: string;
    value: string;
    status: MicStatus;
    tip?: string;
}

export interface IMicAnalysis {
    heardSpeech: boolean;
    checks: IMicCheck[];
    overall: MicStatus;
    /** Loudness every 10 ms, in dBFS, for drawing the clip */
    envelope: number[];
    noiseDb: number;
    speechDb: number;
    durationSec: number;
    /** Raw numbers behind the checks, for bug reports and tests */
    measures: Record<string, number>;
}

export interface IMicAnalysisOptions {
    /** What the speech recognizer heard while recording, if it ran */
    transcript?: string;
    /** The passage the moderator was asked to read */
    expectedText?: string;
    /** Why the recognizer didn't run, shown instead of a score */
    recognitionSkipped?: string;
    /** Second channel, when the microphone records in stereo */
    secondChannel?: Float32Array;
    /** The browser's automatic volume was on: its limiter keeps peaks near the top without distorting */
    autoGain?: boolean;
}

const hopSec = 0.01;
const windowSec = 0.02;
// MediaRecorder and the browser's gain control both take a moment to settle
const skipStartSec = 0.15;
const floorDb = -120;

const toDb = (power: number): number => (power > 0 ? Math.max(floorDb, 10 * Math.log10(power)) : floorDb);

function percentile(values: number[], p: number): number {
    if (values.length === 0) {
        return floorDb;
    }
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))];
}

function median(values: number[]): number {
    return percentile(values, 0.5);
}

/** Mean power of a run of samples, in dB */
function powerDb(samples: Float32Array, start: number, end: number): number {
    let sum = 0;
    for (let i = start; i < end; i++) {
        sum += samples[i] * samples[i];
    }
    return toDb(sum / Math.max(1, end - start));
}

function frameLevels(samples: Float32Array, sampleRate: number): number[] {
    const hop = Math.round(hopSec * sampleRate);
    const win = Math.round(windowSec * sampleRate);
    const out: number[] = [];
    for (let start = 0; start + win <= samples.length; start += hop) {
        out.push(powerDb(samples, start, start + win));
    }
    return out;
}

// In-place radix-2 FFT
function fft(re: Float64Array, im: Float64Array): void {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) {
            j ^= bit;
        }
        j ^= bit;
        if (i < j) {
            [re[i], re[j]] = [re[j], re[i]];
            [im[i], im[j]] = [im[j], im[i]];
        }
    }
    for (let len = 2; len <= n; len <<= 1) {
        const angle = (-2 * Math.PI) / len;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        for (let i = 0; i < n; i += len) {
            let cr = 1;
            let ci = 0;
            for (let k = 0; k < len / 2; k++) {
                const a = i + k;
                const b = a + len / 2;
                const tr = re[b] * cr - im[b] * ci;
                const ti = re[b] * ci + im[b] * cr;
                re[b] = re[a] - tr;
                im[b] = im[a] - ti;
                re[a] += tr;
                im[a] += ti;
                const ncr = cr * wr - ci * wi;
                ci = cr * wi + ci * wr;
                cr = ncr;
            }
        }
    }
}

/** Average power spectrum of the windows that pass the test, or undefined if none do */
function averageSpectrum(
    samples: Float32Array,
    size: number,
    use: (start: number) => boolean
): Float64Array | undefined {
    const hann = new Float64Array(size);
    for (let i = 0; i < size; i++) {
        hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
    }
    const sum = new Float64Array(size / 2);
    let count = 0;
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let start = 0; start + size <= samples.length; start += size / 2) {
        if (!use(start)) {
            continue;
        }
        for (let i = 0; i < size; i++) {
            re[i] = samples[start + i] * hann[i];
            im[i] = 0;
        }
        fft(re, im);
        for (let k = 0; k < size / 2; k++) {
            sum[k] += re[k] * re[k] + im[k] * im[k];
        }
        count++;
    }
    if (count === 0) {
        return undefined;
    }
    for (let k = 0; k < sum.length; k++) {
        sum[k] /= count;
    }
    return sum;
}

function bandDb(spectrum: Float64Array, sampleRate: number, size: number, lo: number, hi: number): number {
    const k0 = Math.max(1, Math.floor((lo * size) / sampleRate));
    const k1 = Math.min(spectrum.length - 1, Math.ceil((hi * size) / sampleRate));
    let sum = 0;
    for (let k = k0; k <= k1; k++) {
        sum += spectrum[k];
    }
    return toDb(sum / Math.max(1, k1 - k0 + 1));
}

/** Power at one frequency (Goertzel, Hann-windowed), in dB */
function toneDb(samples: Float32Array, start: number, length: number, freq: number, sampleRate: number): number {
    const coeff = 2 * Math.cos((2 * Math.PI * freq) / sampleRate);
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < length; i++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1));
        const s = samples[start + i] * w + coeff * s1 - s2;
        s2 = s1;
        s1 = s;
    }
    const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
    // A full-scale sine comes out near 0 dB
    return toDb((power * 4) / ((length / 2) * (length / 2)) / 2);
}

/** A 4th-order low-pass (two biquads), for finding breath pops */
function lowPass(samples: Float32Array, sampleRate: number, cutoff: number): Float32Array {
    const w0 = (2 * Math.PI * cutoff) / sampleRate;
    const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
    const cos = Math.cos(w0);
    const a0 = 1 + alpha;
    const b0 = (1 - cos) / 2 / a0;
    const b1 = (1 - cos) / a0;
    const a1 = (-2 * cos) / a0;
    const a2 = (1 - alpha) / a0;
    let out = samples;
    for (let pass = 0; pass < 2; pass++) {
        const input = out;
        out = new Float32Array(input.length);
        let x1 = 0;
        let x2 = 0;
        let y1 = 0;
        let y2 = 0;
        for (let i = 0; i < input.length; i++) {
            const x = input[i];
            const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
            x2 = x1;
            x1 = x;
            y2 = y1;
            y1 = y;
            out[i] = y;
        }
    }
    return out;
}

export function normalizeWords(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[’']/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .split(" ")
        .filter((w) => w.length > 0)
        .map((w) => (w === "10" ? "ten" : w));
}

/** How many of the expected words the transcript has, in order (longest common subsequence) */
export function matchedWords(expected: string[], heard: string[]): number {
    const row = new Array<number>(heard.length + 1).fill(0);
    for (let i = 1; i <= expected.length; i++) {
        let diag = 0;
        for (let j = 1; j <= heard.length; j++) {
            const up = row[j];
            row[j] = expected[i - 1] === heard[j - 1] ? diag + 1 : Math.max(row[j], row[j - 1]);
            diag = up;
        }
    }
    return row[heard.length];
}

const fmtDb = (db: number): string => `${Math.round(db)} dB`;

export function analyzeClip(samples: Float32Array, sampleRate: number, options: IMicAnalysisOptions = {}): IMicAnalysis {
    const durationSec = samples.length / sampleRate;
    const envelope = frameLevels(samples, sampleRate);
    const firstFrame = Math.min(envelope.length, Math.round(skipStartSec / hopSec));
    const usable = envelope.slice(firstFrame);

    const noiseDb = percentile(usable, 0.1);
    const threshold = Math.max(noiseDb + 10, -60);
    const active = envelope.map((db, i) => i >= firstFrame && db > threshold);
    const activeCount = active.filter(Boolean).length;
    let speechPower = 0;
    envelope.forEach((db, i) => {
        if (active[i]) {
            speechPower += Math.pow(10, db / 10);
        }
    });
    const speechDb = toDb(speechPower / Math.max(1, activeCount));
    const activeSec = activeCount * hopSec;
    const heardSpeech = activeSec >= 1 && speechDb - noiseDb >= 12;

    const checks: IMicCheck[] = [];
    const measures: Record<string, number> = {};
    if (!heardSpeech) {
        checks.push({
            id: "heard",
            label: "Your voice",
            value: "Not heard",
            status: "bad",
            tip:
                speechDb < -60
                    ? "The microphone sent near silence. Check the mute switch on your headset, or pick another microphone above."
                    : "Only steady sound came through. Read the passage out loud, close to the microphone.",
        });
        return { heardSpeech, checks, overall: "bad", envelope, noiseDb, speechDb, durationSec, measures };
    }

    // Loudness while speaking. Call apps and their gain control like speech around -25 to -15 dBFS.
    const level: IMicCheck = { id: "level", label: "Volume", value: fmtDb(speechDb), status: "good" };
    if (speechDb < -40) {
        level.status = "bad";
        level.value += ", very quiet";
        level.tip = "Turn the microphone up in your system's sound settings, or move it closer.";
    } else if (speechDb < -32) {
        level.status = "warn";
        level.value += ", quiet";
        level.tip = "A little more volume would help. Move closer or raise the microphone level.";
    } else if (speechDb > -8) {
        level.status = "warn";
        level.value += ", loud";
        level.tip = "Turn the microphone down a little so loud words don't distort.";
    }
    checks.push(level);

    // Distortion: samples pinned at full scale. Lossy encoding rounds the flat tops, so count near-full samples.
    // A few short hits are as audible as a long one, so also count separate flat tops (runs of samples at full
    // scale, 20 ms apart). A real laptop clip crackled with 9 of them in 9 s, flat for up to 17 samples, while its
    // near-full share stayed under the limit. The browser's level control alone touches full scale too, but only
    // for 3 samples or fewer (0 and 1 runs of 4+ on the test voice), so a top must stay flat for ~0.08 ms.
    let nearFull = 0;
    let peak = 0;
    let hits = 0;
    let run = 0;
    let lastHit = -Infinity;
    const minRun = Math.max(2, Math.round((4 * sampleRate) / 48000));
    const hitGap = 0.02 * sampleRate;
    for (let i = 0; i < samples.length; i++) {
        const a = Math.abs(samples[i]);
        peak = Math.max(peak, a);
        if (a >= 0.97) {
            nearFull++;
        }
        run = a >= 0.995 ? run + 1 : 0;
        if (run === minRun) {
            if (i - lastHit > hitGap) {
                hits++;
            }
            lastHit = i;
        }
    }
    measures.clipHits = hits;
    const clipShare = nearFull / Math.max(1, activeCount * hopSec * sampleRate);
    const clip: IMicCheck = { id: "clip", label: "Distortion", value: "None", status: "good" };
    if (clipShare > 0.0005) {
        clip.status = "bad";
        clip.value = "Clipping";
        clip.tip = "Your loudest words hit the ceiling and crackle. Turn the microphone level down.";
    } else if (hits >= 3) {
        clip.status = "warn";
        clip.value = `Clips ${hits} times`;
        clip.tip =
            "Your loudest syllables hit the ceiling and crackle. Turn the microphone level down, or sit a little further back.";
    } else if (peak >= 0.97 && !options.autoGain) {
        clip.status = "warn";
        clip.value = "Close to clipping";
        clip.tip = "A shout or a laugh may crackle. Turn the microphone down a notch.";
    }
    checks.push(clip);

    // Background noise: the gap between speaking and the quietest tenth of the clip.
    const snr = speechDb - noiseDb;
    const noise: IMicCheck = {
        id: "noise",
        label: "Background noise",
        value: `${fmtDb(snr)} below your voice`,
        status: "good",
    };
    if (snr < 20) {
        noise.status = "bad";
        noise.tip = "Players will hear the room. Turn off fans, close the window, or turn on noise suppression.";
    } else if (snr < 30) {
        noise.status = "warn";
        noise.tip = "Some background noise comes through. A fan, a computer or traffic is the usual cause.";
    }
    checks.push(noise);

    // Mains hum in the quiet: a tone at 50/60 Hz or a harmonic that stands well above the frequencies beside it.
    // Looked for in the longest quiet stretch, so speech isn't mistaken for it.
    let bestStart = -1;
    let bestLen = 0;
    for (let i = firstFrame, runStart = -1; i <= envelope.length; i++) {
        const quiet = i < envelope.length && envelope[i] <= noiseDb + 4;
        if (quiet && runStart < 0) {
            runStart = i;
        } else if (!quiet && runStart >= 0) {
            if (i - runStart > bestLen) {
                bestLen = i - runStart;
                bestStart = runStart;
            }
            runStart = -1;
        }
    }
    const quietSec = bestLen * hopSec;
    if (quietSec >= 0.4 && noiseDb > -85) {
        const start = Math.round(bestStart * hopSec * sampleRate);
        const length = Math.min(Math.round(quietSec * sampleRate), Math.round(2 * sampleRate));
        let humAt = 0;
        let humRise = 0;
        for (const f of [50, 60, 100, 120, 150, 180]) {
            const at = toneDb(samples, start, length, f, sampleRate);
            const beside = (toneDb(samples, start, length, f - 8, sampleRate) + toneDb(samples, start, length, f + 8, sampleRate)) / 2;
            if (at > -75 && at - beside > humRise) {
                humRise = at - beside;
                humAt = f;
            }
        }
        const hum: IMicCheck = { id: "hum", label: "Hum", value: "None", status: "good" };
        if (humRise >= 15) {
            hum.status = "warn";
            hum.value = `${humAt % 50 === 0 ? 50 : 60} Hz hum`;
            hum.tip = "An electrical hum. Unplug the laptop charger, move the cable away from power leads, or try another USB port.";
        }
        checks.push(hum);
    }

    // Frequency range while speaking. A Bluetooth headset in call mode, or a phone line, stops near 4 kHz; a
    // full-range microphone carries speech well past 8 kHz.
    const size = sampleRate >= 32000 ? 2048 : 1024;
    const windowLevel = (start: number): number => powerDb(samples, start, start + size);
    const speechSpectrum = averageSpectrum(samples, size, (s) => s >= skipStartSec * sampleRate && windowLevel(s) > threshold);
    const noiseSpectrum = averageSpectrum(samples, size, (s) => s >= skipStartSec * sampleRate && windowLevel(s) <= noiseDb + 4);
    if (speechSpectrum) {
        const binHz = sampleRate / size;
        const smooth = (spec: Float64Array, k: number): number => {
            let sum = 0;
            let n = 0;
            for (let j = Math.max(1, k - 3); j <= Math.min(spec.length - 1, k + 3); j++) {
                sum += spec[j];
                n++;
            }
            return toDb(sum / n);
        };
        let ref = floorDb;
        for (let k = Math.ceil(200 / binHz); k <= Math.floor(4000 / binHz); k++) {
            ref = Math.max(ref, smooth(speechSpectrum, k));
        }
        let cutoff = 1000;
        for (let k = Math.ceil(1000 / binHz); k < speechSpectrum.length; k++) {
            const s = smooth(speechSpectrum, k);
            const n = noiseSpectrum ? smooth(noiseSpectrum, k) : floorDb;
            if (s > ref - 50 && s > n + 10) {
                cutoff = k * binHz;
            }
        }
        const tilt = bandDb(speechSpectrum, sampleRate, size, 2000, 5000) - bandDb(speechSpectrum, sampleRate, size, 300, 2000);
        const edge = smooth(speechSpectrum, Math.round((cutoff - 1000) / binHz)) - ref;
        measures.tilt = tilt;
        measures.edge = edge;
        measures.cutoff = cutoff;
        // Two kinds of dull. A Bluetooth headset or phone line cuts off hard: just below the cutoff, speech is still
        // within ~30 dB of its peak. A covered or turned-away microphone fades out gradually, and its 2-5 kHz
        // consonant band sits far below the vowel band (the tilt; about -13 dB for clear speech).
        const hardEdge = edge > -35;
        const kHz = (cutoff / 1000).toFixed(cutoff < 10000 ? 1 : 0);
        const range: IMicCheck = { id: "range", label: "Clarity", value: `Sound up to ${kHz} kHz`, status: "good" };
        if (snr < 25) {
            range.status = "info";
            range.value = "Hard to judge over the noise";
        } else if (hardEdge && cutoff < 5000) {
            range.status = "bad";
            range.value += ", phone quality";
            range.tip =
                "This is what a Bluetooth headset sounds like in call mode. S, F and TH run together. Use a wired headset or a USB microphone.";
        } else if (hardEdge && cutoff < 7000) {
            // Wideband headsets stop near 7.5-8 kHz and still sound clear (a real one rated well above a laptop
            // microphone that reached 13 kHz), so only a cutoff below that is worth a word.
            range.status = "warn";
            range.value += ", a little dull";
            range.tip = "Some crispness is missing. Bluetooth and cheap headset microphones do this. A wired microphone is clearer.";
        } else if (tilt < -25) {
            range.status = "warn";
            range.value = "Muffled";
            range.tip =
                "Consonants are soft, as if something covers the microphone or it points away from you. Check the foam, your collar, or the angle.";
        }
        checks.push(range);
    }

    // Breath pops: bursts of very low sound (P and B into the microphone). A 4th-order low-pass at 60 Hz keeps
    // only the thump; even a deep voice's pitch sits above it. A pop is nearly as loud as speech down there,
    // where a voice reaches 10 dB or more below it. The filter lags, so compare with the level around the frame.
    {
        const low = lowPass(samples, sampleRate, 60);
        const hop = Math.round(hopSec * sampleRate);
        const win = Math.round(windowSec * sampleRate);
        let pops = 0;
        let lastPop = -100;
        for (let f = firstFrame, start = firstFrame * hop; start + win <= samples.length; f++, start += hop) {
            const lowDb = powerDb(low, start, start + win);
            let around = floorDb;
            for (let j = Math.max(0, f - 5); j <= Math.min(envelope.length - 1, f + 5); j++) {
                around = Math.max(around, envelope[j]);
            }
            if (lowDb > speechDb - 6 && lowDb > around - 6 && lowDb > -40) {
                if (f - lastPop > 15) {
                    pops++;
                }
                lastPop = f;
            }
        }
        const pop: IMicCheck = { id: "pops", label: "Breath pops", value: pops === 0 ? "None" : String(pops), status: "good" };
        if (pops >= 2) {
            pop.status = "warn";
            pop.tip = "P and B thump into the microphone. Move it slightly to the side of your mouth, or use a foam cover.";
        }
        checks.push(pop);
    }

    // Room echo: how long the sound takes to die away when you stop. From each loud moment, follow the level down
    // until it is 25 dB lower, giving up if it rises again (the next word). The 5-to-25 dB stretch, scaled to the
    // usual 60 dB reverberation time, is the decay. The pause after the passage always gives one; gaps between
    // words add more in a dry room. Dry speech comes out near 0.1-0.3 s, a bare room a second or more.
    {
        const decays: number[] = [];
        for (let t = firstFrame + 1; t < envelope.length - 1; t++) {
            const top = envelope[t];
            if (!active[t] || top < envelope[t - 1] || top < envelope[t + 1] || top - 25 < noiseDb + 4) {
                continue;
            }
            let from = -1;
            let low = top;
            let j = t + 1;
            for (; j < Math.min(envelope.length, t + 300); j++) {
                if (envelope[j] > low + 6) {
                    break;
                }
                low = Math.min(low, envelope[j]);
                if (from < 0 && envelope[j] <= top - 5) {
                    from = j;
                }
                if (envelope[j] <= top - 25) {
                    decays.push((j - from) * hopSec * 3);
                    break;
                }
            }
            t = j;
        }
        if (decays.length >= 1) {
            const rt = median(decays);
            const echo: IMicCheck = { id: "echo", label: "Room echo", value: `About ${rt.toFixed(1)} s`, status: "good" };
            if (rt > 0.9) {
                echo.status = "warn";
                echo.value += ", echoey";
                echo.tip = "The room rings after each phrase. Soft furnishings help, or sit closer to the microphone.";
            }
            checks.push(echo);
        }
    }

    // A stereo microphone with one dead side gets halved when a call app mixes it down.
    if (options.secondChannel && options.secondChannel.length === samples.length) {
        const a = powerDb(samples, 0, samples.length);
        const b = powerDb(options.secondChannel, 0, samples.length);
        if (Math.abs(a - b) > 20) {
            checks.push({
                id: "stereo",
                label: "Stereo",
                value: "One side silent",
                status: "warn",
                tip: "Your microphone sends sound on one side only. Set it to mono in your system's sound settings.",
            });
        }
    }

    // Speech recognition: the same kind of recognizer read-along uses. How much of the passage it caught.
    if (options.expectedText) {
        const expected = normalizeWords(options.expectedText);
        if (options.transcript != undefined) {
            const heard = normalizeWords(options.transcript);
            const share = matchedWords(expected, heard) / expected.length;
            const rec: IMicCheck = {
                id: "recognition",
                label: "Read-along",
                value: `Heard ${Math.round(share * 100)}% of the words`,
                status: "good",
            };
            if (share < 0.65) {
                rec.status = "bad";
                rec.tip = "Read-along will lose its place. Fix anything flagged above, then read at an even pace.";
            } else if (share < 0.85) {
                rec.status = "warn";
                rec.tip = "Read-along may drift. Clear speech and a steady pace help it most.";
            }
            checks.push(rec);
        } else if (options.recognitionSkipped) {
            checks.push({ id: "recognition", label: "Read-along", value: options.recognitionSkipped, status: "info" });
        }

        // Pace, from first to last word spoken
        const first = active.indexOf(true);
        const last = active.lastIndexOf(true);
        const spokenSec = (last - first) * hopSec;
        if (spokenSec > 3) {
            const heardWords = options.transcript != undefined ? normalizeWords(options.transcript).length : expected.length;
            const words = Math.min(expected.length, Math.max(heardWords, Math.round(expected.length * 0.5)));
            const wpm = Math.round(words / (spokenSec / 60) / 5) * 5;
            const pace: IMicCheck = { id: "pace", label: "Pace", value: `About ${wpm} words a minute`, status: "info" };
            if (wpm > 220) {
                pace.status = "warn";
                pace.tip = "Fast for a call. Audio reaches players with a delay and loses a little detail on the way.";
            }
            checks.push(pace);
        }
    }

    return { heardSpeech, checks, overall: worstStatus(checks), envelope, noiseDb, speechDb, durationSec, measures };
}

export function worstStatus(checks: IMicCheck[]): MicStatus {
    const order: MicStatus[] = ["bad", "warn", "good"];
    return order.find((s) => checks.some((c) => c.status === s)) ?? "good";
}

/** DNSMOS P.835 scores, 1-5: the voice itself, the background, and overall. */
export interface IMicQuality {
    sig: number;
    bak: number;
    ovrl: number;
}

// What a listener panel would make of the clip, from Microsoft's DNSMOS model (see micQuality.ts). It hears what
// the signal checks can't name: noise suppression chewing on a voice, a microphone too far away, a cheap capsule.
// Clean read speech tops out near 3.5, so the number itself would mislead ("3.5 out of 5" for a fine microphone);
// the row shows a grade. Real clips: a laptop's built-in microphone that every signal check passed, 2.85, sounded
// poor; a headset, 3.46, good; a desk microphone, 3.53, clearly best. The model only hears up to 8 kHz, so it can't
// tell that last one's 14 kHz from the headset's 7.4 kHz, which is much of what made it better: "Excellent" also
// needs the sound to reach past 11 kHz (cutoffHz, from the Clarity check). Test voice ~3.1, echo 2.1, noise 2.2.
export function qualityCheck(q: IMicQuality, cutoffHz?: number): IMicCheck {
    const check: IMicCheck = { id: "mos", label: "Overall sound", value: "Good", status: "good" };
    if (q.ovrl >= 3.4 && cutoffHz !== undefined && cutoffHz >= 11000) {
        check.value = "Excellent";
        return check;
    }
    if (q.ovrl >= 3.25) {
        return check;
    }
    check.status = q.ovrl >= 3 ? "warn" : "bad";
    check.value = q.ovrl >= 3 ? "Fair" : "Poor";
    // Which half lost the points: the voice (SIG; the laptop scored 3.27, the headset 3.69) or the background
    // (BAK; 3.65 and 4.12).
    check.tip =
        q.sig < 3.4
            ? "Your voice sounds thin, processed or far away. A headset or a microphone close to your mouth will sound much better than a laptop's built-in one."
            : "Background noise, or the browser's effort to remove it, is noticeable. Find a quieter spot or move the microphone closer.";
    return check;
}

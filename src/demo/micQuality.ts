import { IMicQuality } from "./micAnalysis";

// Runs Microsoft's DNSMOS P.835 model (CC BY 4.0, github.com/microsoft/DNS-Challenge) on a mic-check clip, in the
// browser. Klaxon serves the model and the onnxruntime-web build that runs it from /vendor/mos/ (fetched at image
// build; see Klaxon's scripts/fetch-mic-model.mjs). Elsewhere, or if they're missing, scoring rejects and the panel
// leaves the score out. Nothing is loaded until a clip is scored.

const base = "/vendor/mos/";
const rate = 16000;
const windowSamples = 144160; // 9.01 s, the model's fixed input
const maxWindows = 3;

// The model's raw outputs, mapped to the listener scale (DNS-Challenge dnsmos_local.py, non-personalized).
const poly = (c: [number, number, number]) => (x: number) => c[0] * x * x + c[1] * x + c[2];
const toSig = poly([-0.08397278, 1.22083953, 0.0052439]);
const toBak = poly([-0.13166888, 1.60915514, -0.39604546]);
const toOvrl = poly([-0.06766283, 1.11546468, 0.04602535]);

interface ITensor {
    data: Float32Array;
}
interface ISession {
    inputNames: string[];
    outputNames: string[];
    run(feeds: Record<string, unknown>): Promise<Record<string, ITensor>>;
}
interface IOrt {
    env: { wasm: { wasmPaths: string; numThreads: number } };
    Tensor: new (type: "float32", data: Float32Array, dims: number[]) => unknown;
    InferenceSession: { create(url: string, options: Record<string, unknown>): Promise<ISession> };
}

let loading: Promise<{ ort: IOrt; session: ISession }> | undefined;

function load(): Promise<{ ort: IOrt; session: ISession }> {
    if (!loading) {
        loading = (async () => {
            const ort = (await import(/* @vite-ignore */ base + "ort.wasm.min.mjs")) as IOrt;
            ort.env.wasm.wasmPaths = base;
            ort.env.wasm.numThreads = 1;
            const session = await ort.InferenceSession.create(base + "sig_bak_ovr.onnx", {
                executionProviders: ["wasm"],
            });
            return { ort, session };
        })();
        loading.catch(() => (loading = undefined));
    }
    return loading;
}

async function resample(samples: Float32Array, sampleRate: number): Promise<Float32Array> {
    if (sampleRate === rate) {
        return samples;
    }
    const context = new OfflineAudioContext(1, Math.ceil((samples.length * rate) / sampleRate), rate);
    const buffer = context.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
    return (await context.startRendering()).getChannelData(0);
}

export async function scoreQuality(samples: Float32Array, sampleRate: number): Promise<IMicQuality> {
    const [{ ort, session }, audio] = await Promise.all([load(), resample(samples, sampleRate)]);
    // A short clip is repeated to fill the window, as the reference scorer does
    let input = audio;
    if (input.length < windowSamples) {
        input = new Float32Array(windowSamples);
        for (let at = 0; at < windowSamples; at += audio.length) {
            input.set(audio.subarray(0, Math.min(audio.length, windowSamples - at)), at);
        }
    }
    // Windows one second apart, averaged (the reference scorer's hop), capped to keep it quick
    const windows = Math.min(maxWindows, Math.floor((input.length - windowSamples) / rate) + 1);
    let sig = 0;
    let bak = 0;
    let ovrl = 0;
    for (let w = 0; w < windows; w++) {
        const chunk = input.slice(w * rate, w * rate + windowSamples);
        const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", chunk, [1, windowSamples]) });
        const [s, b, o] = out[session.outputNames[0]].data;
        sig += toSig(s);
        bak += toBak(b);
        ovrl += toOvrl(o);
    }
    return { sig: sig / windows, bak: bak / windows, ovrl: ovrl / windows };
}

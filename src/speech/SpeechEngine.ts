/**
 * A source of speech transcripts from the microphone. Implementations wrap a specific recognition technology
 * (the native Web Speech API, or a WASM recognizer for browsers without one).
 *
 * An engine keeps listening across tossups; only its vocabulary hint changes. Restarting recognition for every
 * tossup loses the first words read, since recognizers take a moment to start.
 */
export interface ISpeechEngine {
    /** Human-readable name shown in the debug window */
    readonly name: string;

    start(): void;

    stop(): void;

    /**
     * Hints the words the speaker is likely to say (the current tossup), so engines that support it can bias
     * recognition toward them. Optional to honor; engines that can't bias just ignore it.
     */
    setVocabulary(words: string[]): void;

    /**
     * Optional: starts a fresh recognition session if nothing has been heard for `idleMs`. Recognizers sometimes
     * stop delivering results without reporting an error, and a new tossup is the cheapest moment to find out.
     * Returns whether it restarted.
     */
    restartIfIdle?(idleMs: number): boolean;

    /**
     * Optional: the reader is done with a question, so drop whatever the recognizer is still working through and
     * start a fresh session, if the current one has run long enough to have a backlog. Online recognizers can fall
     * minutes behind the reader, and what they deliver then belongs to questions already over. Returns whether it
     * restarted.
     */
    restartForNextQuestion?(): boolean;
}

export interface ISpeechEngineCallbacks {
    /**
     * Called with the latest (possibly growing or revised) transcript of the utterance identified by
     * `utteranceKey`.
     */
    onPartialTranscript(utteranceKey: string, transcript: string): void;

    /** Called with the complete transcript when the utterance identified by `utteranceKey` ends. */
    onFinalTranscript(utteranceKey: string, transcript: string): void;

    /** Called when the engine's state changes; purely informational (shown in the debug window). */
    onStatusChanged(status: string): void;

    /** Called when the engine can't keep running (e.g. microphone access was denied). */
    onPermanentError(message: string): void;

    /** Optional: called when the engine couldn't capture audio from the microphone; it will retry. */
    onAudioCaptureError?(): void;

    /**
     * Optional: called (instead of onPermanentError) when the engine's recognition service can't be used at all, so
     * the caller can switch to another engine. The engine has already stopped.
     */
    onServiceUnavailable?(): void;
}

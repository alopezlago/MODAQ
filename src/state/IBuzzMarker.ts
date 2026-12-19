import { IPlayer } from "./TeamState";

export interface IBuzzMarker {
    isLastWord?: boolean;
    position: number;
    player: IPlayer;

    // This is just a snapshot of how much the question was worth when it was scored. For the true point value, we
    // should rely on Tossup.getPointsAtPosition with the position field passed in.
    // TODO: We may want to change this to "isCorrect" to simplify the logic in some places
    points: number;

    // The moderator's own value for this buzz ("Fix points"), when the one worked out from the question is wrong: a power
    // mark missing from the packet, or in the wrong place. It's always one of the format's values, and never changes
    // whether the buzz was right (points still says that).
    overridePoints?: number;

    // The reader marked the buzz without saying where it was, so position is only a stand-in (the end of the question)
    isPositionAssumed?: boolean;
}

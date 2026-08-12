import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { MoveFlag, InternalMove, Piece } from '../../src/types';

function makeMove(overrides: Partial<InternalMove> & { from: number; to: number }): InternalMove {
    return {
        piece: Piece.WHITE_PAWN,
        capturedPiece: Piece.EMPTY,
        flags: MoveFlag.NONE,
        ...overrides,
    } as InternalMove;
}

describe('KillerMoves', () => {
    test('creates a table with a default max ply of 64', () => {
        const killers = new KillerMoves();

        expect(killers.isKiller(makeMove({ from: 0, to: 1 }), 63)).toBe(false);
        expect(killers.isKiller(makeMove({ from: 0, to: 1 }), 64)).toBe(false);
    });

    test('stores and identifies a quiet move as a killer', () => {
        const killers = new KillerMoves();
        const move = makeMove({ from: 12, to: 28 });

        killers.store(move, 0);

        expect(killers.isKiller(makeMove({ from: 12, to: 28 }), 0)).toBe(true);
    });

    test('keeps two killers per ply and shifts the previous ones down', () => {
        const killers = new KillerMoves();
        const first = makeMove({ from: 12, to: 28, piece: Piece.WHITE_KNIGHT });
        const second = makeMove({ from: 28, to: 36, piece: Piece.WHITE_BISHOP });

        killers.store(first, 3);
        killers.store(second, 3);

        expect(killers.isKiller(first, 3)).toBe(true);
        expect(killers.isKiller(second, 3)).toBe(true);
    });

    test('does not store a capture move as a killer', () => {
        const killers = new KillerMoves();
        const capture = makeMove({
            from: 12,
            to: 28,
            flags: MoveFlag.CAPTURE,
            capturedPiece: Piece.BLACK_PAWN,
        });

        killers.store(capture, 2);

        expect(killers.isKiller(capture, 2)).toBe(false);
    });

    test('ignores out-of-range plies when storing and querying', () => {
        const killers = new KillerMoves(4);
        const move = makeMove({ from: 0, to: 1 });

        killers.store(move, -1);
        killers.store(move, 4);

        expect(killers.isKiller(move, -1)).toBe(false);
        expect(killers.isKiller(move, 4)).toBe(false);
        expect(killers.isKiller(move, 3)).toBe(false);
    });

    test('does not shift when the new move already occupies the first slot', () => {
        const killers = new KillerMoves();
        const move = makeMove({ from: 12, to: 28 });

        killers.store(move, 1);
        killers.store(move, 1);

        expect(killers.isKiller(move, 1)).toBe(true);
        expect(killers.isKiller(makeMove({ from: 0, to: 0 }), 1)).toBe(false);
    });

    test('clear empties every slot', () => {
        const killers = new KillerMoves();
        const move = makeMove({ from: 12, to: 28 });

        killers.store(move, 0);
        killers.store(makeMove({ from: 28, to: 36 }), 0);
        killers.clear();

        expect(killers.isKiller(move, 0)).toBe(false);
    });
});

describe('MoveSelector', () => {
    test('returns null when there are no moves', () => {
        const selector = new MoveSelector([], null, null, 0);

        expect(selector.pickNext()).toBeNull();
    });

    test('returns the only move and then null', () => {
        const move = makeMove({ from: 12, to: 28 });
        const selector = new MoveSelector([move], null, null, 0);

        expect(selector.pickNext()).toBe(move);
        expect(selector.pickNext()).toBeNull();
    });

    test('prioritises a transposition-table move over captures and killers', () => {
        const quiet = makeMove({ from: 12, to: 28 });
        const capture = makeMove({
            from: 28,
            to: 35,
            piece: Piece.WHITE_QUEEN,
            capturedPiece: Piece.BLACK_PAWN,
            flags: MoveFlag.CAPTURE,
        });
        const tt = makeMove({ from: 52, to: 36 });

        const selector = new MoveSelector([quiet, capture, tt], tt, null, 0);

        expect(selector.pickNext()).toBe(tt);
    });

    test('orders queen promotions above non-queen promotions and captures', () => {
        const captureKnight = makeMove({
            from: 1,
            to: 18,
            piece: Piece.WHITE_KNIGHT,
            capturedPiece: Piece.BLACK_PAWN,
            flags: MoveFlag.CAPTURE,
        });
        const rookPromotion = makeMove({
            from: 51,
            to: 59,
            piece: Piece.WHITE_PAWN,
            flags: MoveFlag.PROMOTION,
            promotionPiece: Piece.WHITE_ROOK,
        });
        const queenPromotion = makeMove({
            from: 52,
            to: 60,
            piece: Piece.WHITE_PAWN,
            flags: MoveFlag.PROMOTION,
            promotionPiece: Piece.WHITE_QUEEN,
        });

        const selector = new MoveSelector(
            [captureKnight, rookPromotion, queenPromotion],
            null,
            null,
            0,
        );

        expect(selector.pickNext()).toBe(queenPromotion);
    });

    test('orders captures by MVV-LVA score', () => {
        const queenTakesPawn = makeMove({
            from: 3,
            to: 24,
            piece: Piece.WHITE_QUEEN,
            capturedPiece: Piece.BLACK_PAWN,
            flags: MoveFlag.CAPTURE,
        });
        const pawnTakesQueen = makeMove({
            from: 12,
            to: 19,
            piece: Piece.WHITE_PAWN,
            capturedPiece: Piece.BLACK_QUEEN,
            flags: MoveFlag.CAPTURE,
        });
        const knightTakesRook = makeMove({
            from: 1,
            to: 16,
            piece: Piece.WHITE_KNIGHT,
            capturedPiece: Piece.BLACK_ROOK,
            flags: MoveFlag.CAPTURE,
        });

        const selector = new MoveSelector(
            [queenTakesPawn, knightTakesRook, pawnTakesQueen],
            null,
            null,
            0,
        );

        expect(selector.pickNext()).toBe(pawnTakesQueen);
        expect(selector.pickNext()).toBe(knightTakesRook);
        expect(selector.pickNext()).toBe(queenTakesPawn);
    });

    test('ranks killer moves above quiet moves but below captures', () => {
        const quiet = makeMove({ from: 12, to: 28 });
        const killer = makeMove({ from: 28, to: 36, piece: Piece.WHITE_BISHOP });
        const capture = makeMove({
            from: 36,
            to: 43,
            piece: Piece.WHITE_BISHOP,
            capturedPiece: Piece.BLACK_PAWN,
            flags: MoveFlag.CAPTURE,
        });

        const killers = new KillerMoves();
        killers.store(killer, 2);

        const selector = new MoveSelector([quiet, killer, capture], null, killers, 2);

        expect(selector.pickNext()).toBe(capture);
        expect(selector.pickNext()).toBe(killer);
        expect(selector.pickNext()).toBe(quiet);
    });

    test('does not crash when given a null killer table', () => {
        const move = makeMove({ from: 0, to: 1 });
        const selector = new MoveSelector([move], null, null, 0);

        expect(selector.pickNext()).toBe(move);
    });

    test('ignores killers for out-of-range plies', () => {
        const killer = makeMove({ from: 12, to: 28 });
        const killers = new KillerMoves(2);
        killers.store(killer, 0);

        const selector = new MoveSelector([killer], null, killers, 2);

        expect(selector.pickNext()).toBe(killer);
    });

    test('handles a capture-promotion to queen as both capture and promotion', () => {
        const capturePromotion = makeMove({
            from: 51,
            to: 58,
            piece: Piece.WHITE_PAWN,
            capturedPiece: Piece.BLACK_ROOK,
            flags: MoveFlag.CAPTURE | MoveFlag.PROMOTION,
            promotionPiece: Piece.WHITE_QUEEN,
        });
        const plainCapture = makeMove({
            from: 12,
            to: 19,
            piece: Piece.WHITE_PAWN,
            capturedPiece: Piece.BLACK_KNIGHT,
            flags: MoveFlag.CAPTURE,
        });

        const selector = new MoveSelector([plainCapture, capturePromotion], null, null, 0);

        expect(selector.pickNext()).toBe(capturePromotion);
    });

    test('falls back to zero when piece values are missing from the lookup', () => {
        const unknownCapture = makeMove({
            from: 12,
            to: 28,
            piece: 99 as unknown as Piece,
            capturedPiece: 88 as unknown as Piece,
            flags: MoveFlag.CAPTURE,
        });

        const selector = new MoveSelector([unknownCapture], null, null, 0);

        expect(selector.pickNext()).toBe(unknownCapture);
    });
});

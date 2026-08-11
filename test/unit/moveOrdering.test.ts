import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { InternalMove, MoveFlag, Piece } from '../../src/types';

function makeMove(from: number, to: number, overrides: Partial<InternalMove> = {}): InternalMove {
    return {
        piece: Piece.WHITE_PAWN,
        capturedPiece: Piece.EMPTY,
        flags: MoveFlag.NONE,
        ...overrides,
        from,
        to,
    };
}

describe('KillerMoves', () => {
    it('stores a quiet move and recognizes it as a killer', () => {
        const killers = new KillerMoves();
        const move = makeMove(0, 1, { piece: Piece.WHITE_KNIGHT });

        killers.store(move, 0);

        expect(killers.isKiller(move, 0)).toBe(true);
    });

    it('shifts slots when a third distinct quiet move is stored at the same ply', () => {
        const killers = new KillerMoves();
        const m1 = makeMove(0, 1, { piece: Piece.WHITE_KNIGHT });
        const m2 = makeMove(2, 3, { piece: Piece.WHITE_BISHOP });
        const m3 = makeMove(4, 5, { piece: Piece.WHITE_ROOK });

        killers.store(m1, 0);
        killers.store(m2, 0);
        killers.store(m3, 0);

        expect(killers.isKiller(m3, 0)).toBe(true); // most recent move stays in slot 0
        expect(killers.isKiller(m2, 0)).toBe(true); // previous primary moves to slot 1
        expect(killers.isKiller(m1, 0)).toBe(false); // oldest move is evicted
    });

    it('does not store capture moves as killers', () => {
        const killers = new KillerMoves();
        const quiet = makeMove(0, 1, { piece: Piece.WHITE_KNIGHT });
        const capture = makeMove(2, 3, {
            piece: Piece.WHITE_PAWN,
            capturedPiece: Piece.BLACK_PAWN,
            flags: MoveFlag.CAPTURE,
        });

        killers.store(quiet, 0);
        killers.store(capture, 0);

        expect(killers.isKiller(capture, 0)).toBe(false);
        expect(killers.isKiller(quiet, 0)).toBe(true);
    });

    it('does not shift slots when storing the same move that is already the primary killer', () => {
        const killers = new KillerMoves();
        const m1 = makeMove(0, 1, { piece: Piece.WHITE_KNIGHT });
        const m2 = makeMove(2, 3, { piece: Piece.WHITE_BISHOP });

        killers.store(m1, 0);
        killers.store(m2, 0);
        expect(killers.isKiller(m1, 0)).toBe(true); // m1 was moved to slot 1

        killers.store(m2, 0); // m2 is already primary killer, so nothing should shift
        expect(killers.isKiller(m2, 0)).toBe(true);
        expect(killers.isKiller(m1, 0)).toBe(true); // m1 should still be in slot 1
    });

    it('ignores out-of-range plies when storing and probing', () => {
        const killers = new KillerMoves(4);
        const move = makeMove(0, 1, { piece: Piece.WHITE_KNIGHT });

        killers.store(move, 0);

        expect(killers.isKiller(move, -1)).toBe(false);
        expect(killers.isKiller(move, 4)).toBe(false);

        // Storing on an invalid ply should not crash or corrupt the valid slot.
        killers.store(move, -1);
        killers.store(move, 100);
        expect(killers.isKiller(move, 0)).toBe(true);
    });

    it('clears all stored killers', () => {
        const killers = new KillerMoves();
        const move = makeMove(0, 1, { piece: Piece.WHITE_KNIGHT });

        killers.store(move, 0);
        expect(killers.isKiller(move, 0)).toBe(true);

        killers.clear();
        expect(killers.isKiller(move, 0)).toBe(false);
    });
});

describe('MVV-LVA capture ordering', () => {
    it('orders capture moves by victim value first and attacker value second', () => {
        // Pawn takes queen (low attacker, high victim) should be picked first.
        const queenTakesPawn = makeMove(0, 1, {
            piece: Piece.WHITE_QUEEN,
            capturedPiece: Piece.BLACK_PAWN,
            flags: MoveFlag.CAPTURE,
        });
        const knightTakesBishop = makeMove(2, 3, {
            piece: Piece.WHITE_KNIGHT,
            capturedPiece: Piece.BLACK_BISHOP,
            flags: MoveFlag.CAPTURE,
        });
        const pawnTakesQueen = makeMove(4, 5, {
            piece: Piece.WHITE_PAWN,
            capturedPiece: Piece.BLACK_QUEEN,
            flags: MoveFlag.CAPTURE,
        });

        const selector = new MoveSelector([queenTakesPawn, knightTakesBishop, pawnTakesQueen], null, null, 0);

        expect(selector.pickNext()).toBe(pawnTakesQueen);
        expect(selector.pickNext()).toBe(knightTakesBishop);
        expect(selector.pickNext()).toBe(queenTakesPawn);
        expect(selector.pickNext()).toBeNull();
    });
});

describe('MoveSelector', () => {
    it('returns null when constructed with no moves', () => {
        const selector = new MoveSelector([], null, null, 0);

        expect(selector.pickNext()).toBeNull();
    });

    it('returns null after every move has been consumed', () => {
        const move = makeMove(0, 1);
        const selector = new MoveSelector([move], null, null, 0);

        expect(selector.pickNext()).toBe(move);
        expect(selector.pickNext()).toBeNull();
    });

    it('picks moves in descending score order: TT > queen promotion > capture > killer > quiet', () => {
        const killers = new KillerMoves();
        const ttMove = makeMove(10, 11, { piece: Piece.WHITE_KING });
        const ttMatch = makeMove(10, 11, { piece: Piece.WHITE_PAWN });
        const promotion = makeMove(20, 21, {
            piece: Piece.WHITE_PAWN,
            flags: MoveFlag.PROMOTION,
            promotionPiece: Piece.WHITE_QUEEN,
        });
        const capture = makeMove(30, 31, {
            piece: Piece.WHITE_PAWN,
            capturedPiece: Piece.BLACK_QUEEN,
            flags: MoveFlag.CAPTURE,
        });
        const killerMove = makeMove(40, 41, { piece: Piece.WHITE_KNIGHT });
        const quiet = makeMove(50, 51, { piece: Piece.WHITE_BISHOP });

        killers.store(killerMove, 0);

        const selector = new MoveSelector(
            [quiet, killerMove, capture, promotion, ttMatch],
            ttMove,
            killers,
            0,
        );

        expect(selector.pickNext()).toBe(ttMatch);
        expect(selector.pickNext()).toBe(promotion);
        expect(selector.pickNext()).toBe(capture);
        expect(selector.pickNext()).toBe(killerMove);
        expect(selector.pickNext()).toBe(quiet);
        expect(selector.pickNext()).toBeNull();
    });
});

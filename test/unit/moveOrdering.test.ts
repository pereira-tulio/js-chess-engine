/**
 * Unit tests for src/ai/MoveOrdering.ts
 */

import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { InternalMove, MoveFlag, Piece } from '../../src/types';

function makeMove(
    from: number,
    to: number,
    piece: Piece,
    capturedPiece: Piece = Piece.EMPTY,
    flags: MoveFlag = MoveFlag.NONE,
    promotionPiece?: Piece,
): InternalMove {
    return { from, to, piece, capturedPiece, flags, promotionPiece };
}

describe('KillerMoves', () => {
    describe('constructor', () => {
        it('should create a table with the default max ply', () => {
            const killers = new KillerMoves();
            expect(killers.isKiller(makeMove(0, 1, Piece.WHITE_PAWN), 63)).toBe(false);
            expect(killers.isKiller(makeMove(0, 1, Piece.WHITE_PAWN), 64)).toBe(false);
        });

        it('should support a custom max ply', () => {
            const killers = new KillerMoves(4);
            expect(killers.isKiller(makeMove(0, 1, Piece.WHITE_PAWN), 3)).toBe(false);
            expect(killers.isKiller(makeMove(0, 1, Piece.WHITE_PAWN), 4)).toBe(false);
            expect(killers.isKiller(makeMove(0, 1, Piece.WHITE_PAWN), -1)).toBe(false);
        });
    });

    describe('clear', () => {
        it('should reset all slots', () => {
            const killers = new KillerMoves(4);
            const move = makeMove(0, 1, Piece.WHITE_PAWN);
            killers.store(move, 0);
            expect(killers.isKiller(move, 0)).toBe(true);

            killers.clear();
            expect(killers.isKiller(move, 0)).toBe(false);
        });
    });

    describe('store', () => {
        it('should store a quiet move as the first killer', () => {
            const killers = new KillerMoves();
            const move = makeMove(0, 1, Piece.WHITE_PAWN);

            killers.store(move, 0);

            expect(killers.isKiller(move, 0)).toBe(true);
        });

        it('should shift the previous first killer to the second slot', () => {
            const killers = new KillerMoves();
            const first = makeMove(0, 1, Piece.WHITE_PAWN);
            const second = makeMove(2, 3, Piece.WHITE_KNIGHT);

            killers.store(first, 0);
            killers.store(second, 0);

            expect(killers.isKiller(first, 0)).toBe(true);
            expect(killers.isKiller(second, 0)).toBe(true);
        });

        it('should not duplicate the first killer', () => {
            const killers = new KillerMoves();
            const move = makeMove(0, 1, Piece.WHITE_PAWN);

            killers.store(move, 0);
            killers.store(move, 0);

            expect(killers.isKiller(move, 0)).toBe(true);
            // A different move at the same ply should not find two stored killers.
            expect(killers.isKiller(makeMove(2, 3, Piece.WHITE_KNIGHT), 0)).toBe(false);
        });

        it('should not store captures', () => {
            const killers = new KillerMoves();
            const capture = makeMove(0, 1, Piece.WHITE_PAWN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

            killers.store(capture, 0);

            expect(killers.isKiller(capture, 0)).toBe(false);
        });

        it('should ignore out-of-bounds plies', () => {
            const killers = new KillerMoves(4);
            const move = makeMove(0, 1, Piece.WHITE_PAWN);

            killers.store(move, -1);
            killers.store(move, 4);

            expect(killers.isKiller(move, -1)).toBe(false);
            expect(killers.isKiller(move, 4)).toBe(false);
        });

        it('should keep slots independent per ply', () => {
            const killers = new KillerMoves();
            const move = makeMove(0, 1, Piece.WHITE_PAWN);

            killers.store(move, 2);

            expect(killers.isKiller(move, 2)).toBe(true);
            expect(killers.isKiller(move, 3)).toBe(false);
        });
    });

    describe('isKiller', () => {
        it('should return false when no killers are stored', () => {
            const killers = new KillerMoves();
            expect(killers.isKiller(makeMove(0, 1, Piece.WHITE_PAWN), 0)).toBe(false);
        });

        it('should match both killer slots', () => {
            const killers = new KillerMoves();
            const first = makeMove(0, 1, Piece.WHITE_PAWN);
            const second = makeMove(2, 3, Piece.WHITE_KNIGHT);
            const third = makeMove(4, 5, Piece.WHITE_BISHOP);

            killers.store(first, 0);
            killers.store(second, 0);

            expect(killers.isKiller(first, 0)).toBe(true);
            expect(killers.isKiller(second, 0)).toBe(true);
            expect(killers.isKiller(third, 0)).toBe(false);
        });
    });
});

describe('MoveSelector', () => {
    it('should return null immediately when there are no moves', () => {
        const selector = new MoveSelector([], null, null, 0);
        expect(selector.pickNext()).toBeNull();
    });

    it('should yield a single move then null', () => {
        const move = makeMove(0, 1, Piece.WHITE_PAWN);
        const selector = new MoveSelector([move], null, null, 0);

        expect(selector.pickNext()).toBe(move);
        expect(selector.pickNext()).toBeNull();
    });

    it('should prioritize the transposition-table move', () => {
        const quiet1 = makeMove(0, 1, Piece.WHITE_PAWN);
        const quiet2 = makeMove(2, 3, Piece.WHITE_KNIGHT);
        const ttMove = makeMove(4, 5, Piece.WHITE_BISHOP);

        const selector = new MoveSelector([quiet1, quiet2, ttMove], ttMove, null, 0);

        expect(selector.pickNext()).toBe(ttMove);
    });

    it('should prioritize queen promotions over captures and quiet moves', () => {
        const quiet = makeMove(0, 1, Piece.WHITE_PAWN);
        const capture = makeMove(2, 3, Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const promotion = makeMove(4, 5, Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_QUEEN);

        // Vary array order to ensure scoring decides the order.
        const selector = new MoveSelector([capture, quiet, promotion], null, null, 0);

        expect(selector.pickNext()).toBe(promotion);
        expect(selector.pickNext()).toBe(capture);
        expect(selector.pickNext()).toBe(quiet);
    });

    it('should support black queen promotions', () => {
        const blackPromotion = makeMove(4, 5, Piece.BLACK_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.BLACK_QUEEN);
        const quiet = makeMove(0, 1, Piece.BLACK_PAWN);

        const selector = new MoveSelector([quiet, blackPromotion], null, null, 0);

        expect(selector.pickNext()).toBe(blackPromotion);
    });

    it('should not prioritize non-queen promotions', () => {
        const queenPromo = makeMove(0, 1, Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
        const knightPromo = makeMove(2, 3, Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_KNIGHT);

        const selector = new MoveSelector([knightPromo, queenPromo], null, null, 0);

        expect(selector.pickNext()).toBe(queenPromo);
    });

    it('should order captures by MVV-LVA', () => {
        // Pawn takes queen is better than knight takes queen (less valuable aggressor).
        // Knight takes queen is better than bishop takes pawn (more valuable victim).
        const bishopTakesPawn = makeMove(0, 1, Piece.WHITE_BISHOP, Piece.BLACK_PAWN, MoveFlag.CAPTURE);
        const knightTakesQueen = makeMove(2, 3, Piece.WHITE_KNIGHT, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const pawnTakesQueen = makeMove(4, 5, Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);

        const selector = new MoveSelector([bishopTakesPawn, knightTakesQueen, pawnTakesQueen], null, null, 0);

        expect(selector.pickNext()).toBe(pawnTakesQueen);
        expect(selector.pickNext()).toBe(knightTakesQueen);
        expect(selector.pickNext()).toBe(bishopTakesPawn);
    });

    it('should treat an invalid captured piece value as 0 when scoring captures', () => {
        const missingVictim = { ...makeMove(0, 1, Piece.WHITE_PAWN, 99 as Piece, MoveFlag.CAPTURE) };

        const selector = new MoveSelector([missingVictim], null, null, 0);

        expect(selector.pickNext()).toBe(missingVictim);
    });

    it('should treat an invalid attacker piece value as 0 when scoring captures', () => {
        const invalidAttacker = { ...makeMove(0, 1, 99 as Piece, Piece.BLACK_QUEEN, MoveFlag.CAPTURE) };
        const bishopTakesPawn = makeMove(2, 3, Piece.WHITE_BISHOP, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

        const selector = new MoveSelector([bishopTakesPawn, invalidAttacker], null, null, 0);

        // Missing attacker value (0) makes the capture more valuable than bishop takes pawn.
        expect(selector.pickNext()).toBe(invalidAttacker);
        expect(selector.pickNext()).toBe(bishopTakesPawn);
    });

    it('should give quiet killer moves a bonus over non-killer quiet moves', () => {
        const nonKiller = makeMove(0, 1, Piece.WHITE_PAWN);
        const killer = makeMove(2, 3, Piece.WHITE_KNIGHT);
        const killers = new KillerMoves();
        killers.store(killer, 0);

        const selector = new MoveSelector([nonKiller, killer], null, killers, 0);

        expect(selector.pickNext()).toBe(killer);
    });

    it('should combine all priority bonuses', () => {
        const quiet = makeMove(0, 1, Piece.WHITE_PAWN);
        const killerMove = makeMove(2, 3, Piece.WHITE_KNIGHT);
        const captureLow = makeMove(4, 5, Piece.WHITE_BISHOP, Piece.BLACK_PAWN, MoveFlag.CAPTURE);
        const captureHigh = makeMove(6, 7, Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const promotionCapture = makeMove(8, 9, Piece.WHITE_PAWN, Piece.BLACK_ROOK, MoveFlag.CAPTURE | MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
        const ttMove = makeMove(10, 11, Piece.WHITE_ROOK);

        const killers = new KillerMoves();
        killers.store(killerMove, 0);

        // Intentionally scrambled order.
        const moves: InternalMove[] = [quiet, captureLow, promotionCapture, captureHigh, killerMove, ttMove];
        const selector = new MoveSelector(moves, ttMove, killers, 0);

        // A queen-promotion capture is scored higher than the TT move (9M + capture vs 10M).
        expect(selector.pickNext()).toBe(promotionCapture);
        expect(selector.pickNext()).toBe(ttMove);
        expect(selector.pickNext()).toBe(captureHigh);
        expect(selector.pickNext()).toBe(captureLow);
        expect(selector.pickNext()).toBe(killerMove);
        expect(selector.pickNext()).toBe(quiet);
        expect(selector.pickNext()).toBeNull();
    });

    it('should mutate the moves array in place while consuming', () => {
        const m1 = makeMove(0, 1, Piece.WHITE_PAWN);
        const m2 = makeMove(2, 3, Piece.WHITE_KNIGHT, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const m3 = makeMove(4, 5, Piece.WHITE_BISHOP, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

        const moves = [m1, m2, m3];
        const selector = new MoveSelector(moves, null, null, 0);

        selector.pickNext();
        selector.pickNext();
        selector.pickNext();

        // After consuming all moves, the first slot should hold the highest-priority move.
        expect(moves[0]).toBe(m2);
        expect(moves[1]).toBe(m3);
        expect(moves[2]).toBe(m1);
    });

    it('should stop after all moves are returned', () => {
        const moves = [
            makeMove(0, 1, Piece.WHITE_PAWN),
            makeMove(2, 3, Piece.WHITE_KNIGHT),
        ];
        const selector = new MoveSelector(moves, null, null, 0);

        expect(selector.pickNext()).not.toBeNull();
        expect(selector.pickNext()).not.toBeNull();
        expect(selector.pickNext()).toBeNull();
        expect(selector.pickNext()).toBeNull();
    });
});

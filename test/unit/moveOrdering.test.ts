/**
 * Unit tests for move ordering helpers.
 */

import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { Piece, MoveFlag, InternalMove } from '../../src/types';

const makeMove = (
    from: number,
    to: number,
    piece: Piece = Piece.WHITE_PAWN,
    capturedPiece: Piece = Piece.EMPTY,
    flags: MoveFlag = MoveFlag.NONE,
    promotionPiece?: Piece,
): InternalMove => ({ from, to, piece, capturedPiece, flags, promotionPiece });

describe('KillerMoves', () => {
    it('stores a quiet move and recognizes it as a killer', () => {
        const killers = new KillerMoves();
        const move = makeMove(12, 28);

        killers.store(move, 0);

        expect(killers.isKiller(move, 0)).toBe(true);
    });

    it('does not treat an unstored move as a killer', () => {
        const killers = new KillerMoves();
        const stored = makeMove(12, 28);
        const other = makeMove(12, 29);

        killers.store(stored, 0);

        expect(killers.isKiller(other, 0)).toBe(false);
    });

    it('ignores out-of-bounds ply values', () => {
        const killers = new KillerMoves(2);
        const move = makeMove(12, 28);

        killers.store(move, -1);
        killers.store(move, 2);

        expect(killers.isKiller(move, -1)).toBe(false);
        expect(killers.isKiller(move, 2)).toBe(false);
    });

    it('shifts the first slot to the second slot when storing a new killer', () => {
        const killers = new KillerMoves();
        const first = makeMove(12, 28);
        const second = makeMove(13, 29);

        killers.store(first, 0);
        killers.store(second, 0);

        expect(killers.isKiller(second, 0)).toBe(true);
        expect(killers.isKiller(first, 0)).toBe(true);
    });

    it('drops the older killer when a third quiet move is stored at the same ply', () => {
        const killers = new KillerMoves();
        const oldest = makeMove(12, 28);
        const previous = makeMove(13, 29);
        const newest = makeMove(14, 30);

        killers.store(oldest, 0);
        killers.store(previous, 0);
        killers.store(newest, 0);

        expect(killers.isKiller(newest, 0)).toBe(true);
        expect(killers.isKiller(previous, 0)).toBe(true);
        expect(killers.isKiller(oldest, 0)).toBe(false);
    });

    it('does not shift slots when the newest move already occupies the first slot', () => {
        const killers = new KillerMoves();
        const first = makeMove(12, 28);
        const second = makeMove(13, 29);

        killers.store(first, 0);
        killers.store(second, 0);
        killers.store(second, 0);

        expect(killers.isKiller(second, 0)).toBe(true);
        expect(killers.isKiller(first, 0)).toBe(true);
    });

    it('ignores capture moves when storing', () => {
        const killers = new KillerMoves();
        const capture = makeMove(12, 28, Piece.WHITE_PAWN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

        killers.store(capture, 0);

        expect(killers.isKiller(capture, 0)).toBe(false);
    });
});

describe('MVV-LVA ordering', () => {
    it('orders captures by victim value first, then by cheaper attacker', () => {
        const knightTakesQueen = makeMove(0, 1, Piece.WHITE_KNIGHT, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const queenTakesRook = makeMove(2, 3, Piece.WHITE_QUEEN, Piece.BLACK_ROOK, MoveFlag.CAPTURE);
        const pawnTakesQueen = makeMove(4, 5, Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const kingTakesPawn = makeMove(6, 7, Piece.WHITE_KING, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

        const selector = new MoveSelector(
            [kingTakesPawn, pawnTakesQueen, knightTakesQueen, queenTakesRook],
            null,
            null,
            0,
        );

        const ordered = [
            selector.pickNext(),
            selector.pickNext(),
            selector.pickNext(),
            selector.pickNext(),
        ];

        // MVV-LVA: capturing a queen with a pawn is best, then with a knight,
        // then queen-takes-rook; king-takes-pawn is worst because the king is
        // the most expensive attacker for the least valuable victim.
        expect(ordered[0]).toBe(pawnTakesQueen);
        expect(ordered[1]).toBe(knightTakesQueen);
        expect(ordered[2]).toBe(queenTakesRook);
        expect(ordered[3]).toBe(kingTakesPawn);
    });

    it('treats pawn-versus-pawn trades as better than a king capturing a pawn', () => {
        const pawnTakesPawn = makeMove(0, 1, Piece.WHITE_PAWN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);
        const kingTakesPawn = makeMove(2, 3, Piece.WHITE_KING, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

        const selector = new MoveSelector([kingTakesPawn, pawnTakesPawn], null, null, 0);

        expect(selector.pickNext()).toBe(pawnTakesPawn);
        expect(selector.pickNext()).toBe(kingTakesPawn);
    });
});

describe('MoveSelector', () => {
    it('returns null immediately when given an empty move list', () => {
        const selector = new MoveSelector([], null, null, 0);

        expect(selector.pickNext()).toBeNull();
    });

    it('returns null after all moves have been picked', () => {
        const move = makeMove(12, 28);
        const selector = new MoveSelector([move], null, null, 0);

        expect(selector.pickNext()).toBe(move);
        expect(selector.pickNext()).toBeNull();
    });

    it('picks the transposition-table move before any other move', () => {
        const ttMove = makeMove(12, 28);
        const otherMove = makeMove(13, 29);

        const selector = new MoveSelector([otherMove, ttMove], ttMove, null, 0);

        expect(selector.pickNext()).toBe(ttMove);
        expect(selector.pickNext()).toBe(otherMove);
    });

    it('picks a queen promotion before a quiet move', () => {
        const promotion = makeMove(12, 28, Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
        const quiet = makeMove(13, 29);

        const selector = new MoveSelector([quiet, promotion], null, null, 0);

        expect(selector.pickNext()).toBe(promotion);
        expect(selector.pickNext()).toBe(quiet);
    });

    it('ranks killer moves above normal quiet moves', () => {
        const killerMove = makeMove(12, 28);
        const quietMove = makeMove(13, 29);
        const killers = new KillerMoves();
        killers.store(killerMove, 0);

        const selector = new MoveSelector([quietMove, killerMove], null, killers, 0);

        expect(selector.pickNext()).toBe(killerMove);
        expect(selector.pickNext()).toBe(quietMove);
    });
});

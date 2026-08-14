import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { Piece, MoveFlag, InternalMove } from '../../src/types';
import { squareToIndex } from '../../src/utils/conversion';

function sq(square: string): number {
    return squareToIndex(square);
}

function makeMove(
    from: string,
    to: string,
    piece: Piece,
    capturedPiece: Piece = Piece.EMPTY,
    flags: MoveFlag = MoveFlag.NONE,
    promotionPiece?: Piece,
): InternalMove {
    return {
        from: sq(from),
        to: sq(to),
        piece,
        capturedPiece,
        flags,
        promotionPiece,
    };
}

describe('KillerMoves', () => {
    it('stores and retrieves a quiet killer move', () => {
        const killers = new KillerMoves();
        const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

        killers.store(move, 0);

        expect(killers.isKiller(move, 0)).toBe(true);
    });

    it('ignores captures and out-of-range plies when storing', () => {
        const killers = new KillerMoves();
        const capture = makeMove('E2', 'D3', Piece.WHITE_PAWN, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE);
        const quiet = makeMove('G1', 'F3', Piece.WHITE_KNIGHT);

        killers.store(capture, 0);
        killers.store(quiet, 0);

        expect(killers.isKiller(capture, 0)).toBe(false);
        expect(killers.isKiller(quiet, 0)).toBe(true);
    });

    it('does not consider a killer stored at a different ply', () => {
        const killers = new KillerMoves();
        const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

        killers.store(move, 1);

        expect(killers.isKiller(move, 0)).toBe(false);
        expect(killers.isKiller(move, 1)).toBe(true);
    });

    it('respects the configured maximum ply', () => {
        const killers = new KillerMoves(4);
        const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

        killers.store(move, 3);
        killers.store(move, 4);

        expect(killers.isKiller(move, 3)).toBe(true);
        expect(killers.isKiller(move, 4)).toBe(false);
    });

    it('clears all stored killers', () => {
        const killers = new KillerMoves();
        const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

        killers.store(move, 0);
        killers.clear();

        expect(killers.isKiller(move, 0)).toBe(false);
    });

    it('maintains two distinct killer slots per ply', () => {
        const killers = new KillerMoves();
        const first = makeMove('E2', 'E4', Piece.WHITE_PAWN);
        const second = makeMove('D2', 'D4', Piece.WHITE_PAWN);

        killers.store(first, 0);
        killers.store(second, 0);

        expect(killers.isKiller(first, 0)).toBe(true);
        expect(killers.isKiller(second, 0)).toBe(true);
    });

    it('keeps the first killer as primary when it is stored again', () => {
        const killers = new KillerMoves();
        const first = makeMove('E2', 'E4', Piece.WHITE_PAWN);
        const second = makeMove('D2', 'D4', Piece.WHITE_PAWN);

        killers.store(first, 0);
        killers.store(first, 0);
        killers.store(second, 0);

        expect(killers.isKiller(first, 0)).toBe(true);
        expect(killers.isKiller(second, 0)).toBe(true);
    });

    it('shifts the previous primary killer to the second slot', () => {
        const killers = new KillerMoves();
        const k1 = makeMove('E2', 'E4', Piece.WHITE_PAWN);
        const k2 = makeMove('D2', 'D4', Piece.WHITE_PAWN);
        const k3 = makeMove('C2', 'C4', Piece.WHITE_PAWN);

        killers.store(k1, 0);
        killers.store(k2, 0);
        killers.store(k3, 0);

        expect(killers.isKiller(k3, 0)).toBe(true);
        expect(killers.isKiller(k2, 0)).toBe(true);
        expect(killers.isKiller(k1, 0)).toBe(false);
    });

    it('rejects out-of-range plies in isKiller', () => {
        const killers = new KillerMoves();
        const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

        expect(killers.isKiller(move, -1)).toBe(false);
        expect(killers.isKiller(move, 64)).toBe(false);
    });
});

describe('MoveSelector', () => {
    it('returns null for an empty move list', () => {
        const selector = new MoveSelector([], null, null, 0);

        expect(selector.pickNext()).toBeNull();
    });

    it('returns the only move and then null', () => {
        const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);
        const selector = new MoveSelector([move], null, null, 0);

        expect(selector.pickNext()).toBe(move);
        expect(selector.pickNext()).toBeNull();
    });

    it('picks the transposition-table move first', () => {
        const ttMove = makeMove('A1', 'A8', Piece.WHITE_ROOK);
        const other = makeMove('E2', 'E4', Piece.WHITE_PAWN);
        const selector = new MoveSelector([other, ttMove], ttMove, null, 0);

        expect(selector.pickNext()).toBe(ttMove);
    });

    it('orders a queen promotion above captures and quiet moves', () => {
        const promotion = makeMove('A7', 'A8', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
        const capture = makeMove('B2', 'B8', Piece.WHITE_KNIGHT, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const quiet = makeMove('E2', 'E4', Piece.WHITE_PAWN);
        const selector = new MoveSelector([quiet, capture, promotion], null, null, 0);

        expect(selector.pickNext()).toBe(promotion);
        expect(selector.pickNext()).toBe(capture);
        expect(selector.pickNext()).toBe(quiet);
        expect(selector.pickNext()).toBeNull();
    });

    it('orders black-queen promotions the same as white-queen promotions', () => {
        const blackPromotion = makeMove('A2', 'A1', Piece.BLACK_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.BLACK_QUEEN);
        const quiet = makeMove('E7', 'E5', Piece.BLACK_PAWN);
        const selector = new MoveSelector([quiet, blackPromotion], null, null, 0);

        expect(selector.pickNext()).toBe(blackPromotion);
        expect(selector.pickNext()).toBe(quiet);
    });

    it('does not give a promotion bonus to under-promotions', () => {
        const queenPromoCapture = makeMove('A7', 'B8', Piece.WHITE_PAWN, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE | MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
        const knightPromoCapture = makeMove('C7', 'D8', Piece.WHITE_PAWN, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE | MoveFlag.PROMOTION, Piece.WHITE_KNIGHT);
        const selector = new MoveSelector([knightPromoCapture, queenPromoCapture], null, null, 0);

        expect(selector.pickNext()).toBe(queenPromoCapture);
        expect(selector.pickNext()).toBe(knightPromoCapture);
    });

    it('orders captures by MVV-LVA without involving the king', () => {
        const pawnTakesQueen = makeMove('A2', 'A8', Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const knightTakesQueen = makeMove('C2', 'A1', Piece.WHITE_KNIGHT, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const queenTakesPawn = makeMove('B2', 'A3', Piece.WHITE_QUEEN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);
        const selector = new MoveSelector([queenTakesPawn, knightTakesQueen, pawnTakesQueen], null, null, 0);

        expect(selector.pickNext()).toBe(pawnTakesQueen);
        expect(selector.pickNext()).toBe(knightTakesQueen);
        expect(selector.pickNext()).toBe(queenTakesPawn);
    });

    it('orders killer moves above quiet moves', () => {
        const killer = makeMove('E2', 'E4', Piece.WHITE_PAWN);
        const quiet = makeMove('D2', 'D4', Piece.WHITE_PAWN);
        const killers = new KillerMoves();

        killers.store(killer, 2);
        const selector = new MoveSelector([quiet, killer], null, killers, 2);

        expect(selector.pickNext()).toBe(killer);
        expect(selector.pickNext()).toBe(quiet);
    });

    it('combines all ordering bonuses correctly', () => {
        const ttMove = makeMove('A1', 'A8', Piece.WHITE_ROOK);
        const promotion = makeMove('A7', 'A8', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
        const capture = makeMove('B2', 'B8', Piece.WHITE_KNIGHT, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const killer = makeMove('E2', 'E4', Piece.WHITE_PAWN);
        const quiet = makeMove('G1', 'F3', Piece.WHITE_KNIGHT);
        const killers = new KillerMoves();

        killers.store(killer, 0);
        const selector = new MoveSelector([quiet, capture, killer, promotion, ttMove], ttMove, killers, 0);

        expect(selector.pickNext()).toBe(ttMove);
        expect(selector.pickNext()).toBe(promotion);
        expect(selector.pickNext()).toBe(capture);
        expect(selector.pickNext()).toBe(killer);
        expect(selector.pickNext()).toBe(quiet);
        expect(selector.pickNext()).toBeNull();
    });

    it('keeps input order for moves with equal scores', () => {
        const a = makeMove('A2', 'A4', Piece.WHITE_PAWN);
        const b = makeMove('B2', 'B4', Piece.WHITE_PAWN);
        const c = makeMove('C2', 'C4', Piece.WHITE_PAWN);
        const selector = new MoveSelector([a, b, c], null, null, 0);

        expect(selector.pickNext()).toBe(a);
        expect(selector.pickNext()).toBe(b);
        expect(selector.pickNext()).toBe(c);
    });

    it('falls back to zero for unknown piece values in capture scoring', () => {
        const unknownPiece = 123 as unknown as Piece;
        const unknownCapture = makeMove('A2', 'A8', unknownPiece, unknownPiece, MoveFlag.CAPTURE);
        const quiet = makeMove('B2', 'B4', Piece.WHITE_PAWN);
        const selector = new MoveSelector([quiet, unknownCapture], null, null, 0);

        expect(selector.pickNext()).toBe(unknownCapture);
        expect(selector.pickNext()).toBe(quiet);
    });
});

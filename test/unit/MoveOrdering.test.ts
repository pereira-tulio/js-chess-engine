import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { Piece, MoveFlag, InternalMove } from '../../src/types';

const quietMove = (from: number, to: number, piece = Piece.WHITE_PAWN): InternalMove => ({
    from,
    to,
    piece,
    capturedPiece: Piece.EMPTY,
    flags: MoveFlag.NONE,
});

const captureMove = (
    from: number,
    to: number,
    attacker: Piece,
    victim: Piece,
): InternalMove => ({
    from,
    to,
    piece: attacker,
    capturedPiece: victim,
    flags: MoveFlag.CAPTURE,
});

const promotionMove = (from: number, to: number, promotionPiece: Piece): InternalMove => ({
    from,
    to,
    piece: Piece.WHITE_PAWN,
    capturedPiece: Piece.EMPTY,
    flags: MoveFlag.PROMOTION,
    promotionPiece,
});

describe('KillerMoves', () => {
    it('ignores storage and lookup for ply outside the configured range', () => {
        const killers = new KillerMoves(2);
        const move = quietMove(8, 16);

        killers.store(move, -1);
        killers.store(move, 2); // equal to maxPly
        expect(killers.isKiller(move, -1)).toBe(false);
        expect(killers.isKiller(move, 2)).toBe(false);
    });

    it('stores a quiet move and later recognises it as a killer', () => {
        const killers = new KillerMoves();
        const move = quietMove(8, 16);

        expect(killers.isKiller(move, 0)).toBe(false);
        killers.store(move, 0);
        expect(killers.isKiller(move, 0)).toBe(true);
    });

    it('does not store captures as killers because captures are ordered separately', () => {
        const killers = new KillerMoves();
        const move = captureMove(8, 16, Piece.WHITE_PAWN, Piece.BLACK_KNIGHT);

        killers.store(move, 0);
        expect(killers.isKiller(move, 0)).toBe(false);
    });

    it('shifts the previous primary killer to the secondary slot on a new store', () => {
        const killers = new KillerMoves();
        const first = quietMove(8, 16);
        const second = quietMove(1, 18);

        killers.store(first, 0);
        killers.store(second, 0);

        expect(killers.isKiller(second, 0)).toBe(true);
        expect(killers.isKiller(first, 0)).toBe(true);
    });

    it('does not duplicate the primary killer when the same move is stored twice', () => {
        const killers = new KillerMoves();
        const move = quietMove(8, 16);
        const other = quietMove(1, 18);

        killers.store(move, 0);
        killers.store(move, 0); // should be ignored because it matches k1
        killers.store(other, 0);

        expect(killers.isKiller(other, 0)).toBe(true);
        expect(killers.isKiller(move, 0)).toBe(true); // demoted to secondary
    });

    it('clears all stored killers', () => {
        const killers = new KillerMoves();
        const move = quietMove(8, 16);

        killers.store(move, 0);
        expect(killers.isKiller(move, 0)).toBe(true);

        killers.clear();
        expect(killers.isKiller(move, 0)).toBe(false);
    });


});

describe('MoveSelector', () => {
    it('returns null immediately when constructed with an empty move list', () => {
        const selector = new MoveSelector([], null, null, 0);
        expect(selector.pickNext()).toBeNull();
    });

    it('returns each move once and then null when only one move exists', () => {
        const move = quietMove(8, 16);
        const selector = new MoveSelector([move], null, null, 0);

        expect(selector.pickNext()).toEqual(move);
        expect(selector.pickNext()).toBeNull();
        expect(selector.pickNext()).toBeNull();
    });

    it('orders transposition-table moves before all other moves', () => {
        const tt = quietMove(8, 16);
        const quiet = quietMove(9, 17);
        const capture = captureMove(10, 18, Piece.WHITE_PAWN, Piece.BLACK_QUEEN);

        const selector = new MoveSelector([quiet, capture, tt], tt, null, 0);
        expect(selector.pickNext()).toEqual(tt);
    });

    it('orders queen promotions ahead of captures and other quiet moves', () => {
        const queenPromotion = promotionMove(8, 16, Piece.WHITE_QUEEN);
        const capture = captureMove(10, 18, Piece.WHITE_PAWN, Piece.BLACK_QUEEN);
        const quiet = quietMove(1, 18);

        const selector = new MoveSelector([quiet, capture, queenPromotion], null, null, 0);
        expect(selector.pickNext()).toEqual(queenPromotion);
        expect(selector.pickNext()).toEqual(capture);
    });

    it('does not give a queen-promotion bonus when the promotion piece is missing', () => {
        const promotionWithoutPiece: InternalMove = {
            from: 8,
            to: 16,
            piece: Piece.WHITE_PAWN,
            capturedPiece: Piece.EMPTY,
            flags: MoveFlag.PROMOTION,
        };
        const capture = captureMove(0, 1, Piece.WHITE_PAWN, Piece.BLACK_KNIGHT);

        const selector = new MoveSelector([promotionWithoutPiece, capture], null, null, 0);
        expect(selector.pickNext()).toEqual(capture);
    });

    it('does not give a special ordering bonus to non-queen promotions', () => {
        const knightPromotion = promotionMove(8, 16, Piece.WHITE_KNIGHT);
        const queenPromotion = promotionMove(9, 17, Piece.WHITE_QUEEN);

        const selector = new MoveSelector([knightPromotion, queenPromotion], null, null, 0);
        const picked: InternalMove[] = [];
        let move: InternalMove | null;
        while ((move = selector.pickNext()) !== null) picked.push(move);

        expect(picked[0]).toEqual(queenPromotion);
        expect(picked).toHaveLength(2);
    });

    it('orders captures using MVV-LVA, preferring valuable victims and cheap attackers', () => {
        const pawnTakesQueen = captureMove(0, 1, Piece.WHITE_PAWN, Piece.BLACK_QUEEN);
        const queenTakesPawn = captureMove(2, 3, Piece.WHITE_QUEEN, Piece.BLACK_PAWN);
        const knightTakesKnight = captureMove(4, 5, Piece.WHITE_KNIGHT, Piece.BLACK_KNIGHT);

        const selector = new MoveSelector([queenTakesPawn, knightTakesKnight, pawnTakesQueen], null, null, 0);
        expect(selector.pickNext()).toEqual(pawnTakesQueen);
        expect(selector.pickNext()).toEqual(knightTakesKnight);
        expect(selector.pickNext()).toEqual(queenTakesPawn);
    });

    it('falls back to a zero MVV-LVA score for capture piece values outside the lookup table', () => {
        const validCapture = captureMove(0, 1, Piece.WHITE_PAWN, Piece.BLACK_QUEEN);
        const unknownCapture: InternalMove = {
            from: 2,
            to: 3,
            piece: 999 as any as Piece,
            capturedPiece: 999 as any as Piece,
            flags: MoveFlag.CAPTURE,
        };
        const quiet = quietMove(4, 5);

        const selector = new MoveSelector([quiet, unknownCapture, validCapture], null, null, 0);
        expect(selector.pickNext()).toEqual(validCapture);
        expect(selector.pickNext()).toEqual(unknownCapture);
        expect(selector.pickNext()).toEqual(quiet);
    });

    it('places killer moves ahead of ordinary quiet moves', () => {
        const killers = new KillerMoves();
        const killer = quietMove(8, 16);
        const quiet = quietMove(1, 18);

        killers.store(killer, 0);
        const selector = new MoveSelector([quiet, killer], null, killers, 0);

        expect(selector.pickNext()).toEqual(killer);
    });

    it('exhausts all moves from the selection in descending priority', () => {
        const killers = new KillerMoves();
        const tt = quietMove(0, 1);
        const killer = quietMove(2, 3);
        const capture = captureMove(4, 5, Piece.WHITE_KNIGHT, Piece.BLACK_BISHOP);
        const quiet = quietMove(6, 7);

        killers.store(killer, 0);
        const selector = new MoveSelector([quiet, killer, capture, tt], tt, killers, 0);

        const picked: InternalMove[] = [];
        let move: InternalMove | null;
        while ((move = selector.pickNext()) !== null) picked.push(move);

        expect(picked).toHaveLength(4);
        expect(picked[0]).toEqual(tt);
        expect(picked[1]).toEqual(capture);
        expect(picked[2]).toEqual(killer);
        expect(picked[3]).toEqual(quiet);
    });
});

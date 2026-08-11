import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { InternalMove, MoveFlag, Piece } from '../../src/types';

const move = (
    from: number,
    to: number,
    piece: Piece = Piece.WHITE_PAWN,
    capturedPiece: Piece = Piece.EMPTY,
    flags: MoveFlag = MoveFlag.NONE,
    promotionPiece?: Piece,
): InternalMove => ({
    from,
    to,
    piece,
    capturedPiece,
    flags,
    promotionPiece,
});

const pair = (selectedMove: InternalMove): string => `${selectedMove.from}-${selectedMove.to}`;

describe('KillerMoves', () => {
    it('recognizes stored moves by from and to squares', () => {
        const killers = new KillerMoves();
        const stored = move(10, 20);

        killers.store(stored, 4);

        expect(killers.isKiller(move(10, 20, Piece.BLACK_KNIGHT), 4)).toBe(true);
        expect(killers.isKiller(move(10, 21), 4)).toBe(false);
    });

    it('keeps the two most recently stored distinct moves', () => {
        const killers = new KillerMoves();
        const first = move(1, 2);
        const second = move(3, 4);
        const third = move(5, 6);

        killers.store(first, 2);
        killers.store(second, 2);
        killers.store(third, 2);

        expect(killers.isKiller(third, 2)).toBe(true);
        expect(killers.isKiller(second, 2)).toBe(true);
        expect(killers.isKiller(first, 2)).toBe(false);
    });

    it('does not duplicate a move already in slot zero', () => {
        const killers = new KillerMoves();
        const first = move(1, 2);
        const second = move(3, 4);

        killers.store(first, 2);
        killers.store(second, 2);
        killers.store(second, 2);

        expect(killers.isKiller(first, 2)).toBe(true);
        expect(killers.isKiller(second, 2)).toBe(true);
    });

    it('does not store capture moves', () => {
        const killers = new KillerMoves();
        const capture = move(1, 2, Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);

        killers.store(capture, 2);

        expect(killers.isKiller(capture, 2)).toBe(false);
    });

    it('ignores negative and out-of-range plies', () => {
        const killers = new KillerMoves(2);
        const negativePlyMove = move(1, 2);
        const outOfRangeMove = move(3, 4);

        killers.store(negativePlyMove, -1);
        killers.store(outOfRangeMove, 2);

        expect(killers.isKiller(negativePlyMove, -1)).toBe(false);
        expect(killers.isKiller(outOfRangeMove, 2)).toBe(false);
    });

    it('clears all stored killers', () => {
        const killers = new KillerMoves();
        const first = move(1, 2);
        const second = move(3, 4);

        killers.store(first, 2);
        killers.store(second, 2);
        killers.clear();

        expect(killers.isKiller(first, 2)).toBe(false);
        expect(killers.isKiller(second, 2)).toBe(false);
    });
});

describe('MoveSelector', () => {
    it('orders captures by MVV-LVA score', () => {
        const pawnTakesQueen = move(1, 2, Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
        const queenTakesRook = move(3, 4, Piece.WHITE_QUEEN, Piece.BLACK_ROOK, MoveFlag.CAPTURE);
        const rookTakesPawn = move(5, 6, Piece.WHITE_ROOK, Piece.BLACK_PAWN, MoveFlag.CAPTURE);
        const selector = new MoveSelector([rookTakesPawn, queenTakesRook, pawnTakesQueen], null, null, 0);

        expect(selector.pickNext()).toBe(pawnTakesQueen);
        expect(selector.pickNext()).toBe(queenTakesRook);
        expect(selector.pickNext()).toBe(rookTakesPawn);
    });

    it('prefers the cheaper attacker against the same victim', () => {
        const pawnTakesKnight = move(1, 2, Piece.WHITE_PAWN, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE);
        const rookTakesKnight = move(3, 4, Piece.WHITE_ROOK, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE);
        const selector = new MoveSelector([rookTakesKnight, pawnTakesKnight], null, null, 0);

        expect(selector.pickNext()).toBe(pawnTakesKnight);
        expect(selector.pickNext()).toBe(rookTakesKnight);
    });

    it('keeps an empty-victim capture ahead of a quiet move', () => {
        const capture = move(1, 2, Piece.WHITE_QUEEN, Piece.EMPTY, MoveFlag.CAPTURE);
        const quiet = move(3, 4);
        const selector = new MoveSelector([quiet, capture], null, null, 0);

        expect(selector.pickNext()).toBe(capture);
        expect(selector.pickNext()).toBe(quiet);
    });

    it('returns every move once and then returns null', () => {
        const moves = [move(1, 2), move(3, 4), move(5, 6)];
        const selector = new MoveSelector([...moves], null, null, 0);
        const selected = [selector.pickNext(), selector.pickNext(), selector.pickNext()];

        expect(selected).toHaveLength(3);
        expect(new Set(selected.filter((selectedMove): selectedMove is InternalMove => selectedMove !== null).map(pair))).toEqual(
            new Set(['1-2', '3-4', '5-6']),
        );
        expect(selector.pickNext()).toBe(null);
    });

    it('prioritizes tt moves, queen promotions, captures, killers, and quiet moves', () => {
        const ttMove = move(1, 2);
        const queenPromotion = move(3, 4, Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
        const capture = move(5, 6, Piece.WHITE_PAWN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);
        const killer = move(7, 8);
        const quiet = move(9, 10);
        const killers = new KillerMoves();
        killers.store(killer, 0);
        const selector = new MoveSelector([quiet, killer, capture, queenPromotion, ttMove], ttMove, killers, 0);

        expect([selector.pickNext(), selector.pickNext(), selector.pickNext(), selector.pickNext(), selector.pickNext()].map(
            (selectedMove) => selectedMove && pair(selectedMove),
        )).toEqual(['1-2', '3-4', '5-6', '7-8', '9-10']);
    });

    it('does not bonus a non-queen promotion', () => {
        const quiet = move(1, 2);
        const rookPromotion = move(3, 4, Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_ROOK);
        const selector = new MoveSelector([quiet, rookPromotion], null, null, 0);

        expect(selector.pickNext()).toBe(quiet);
        expect(selector.pickNext()).toBe(rookPromotion);
    });

    it('works without a tt move or killer moves', () => {
        const first = move(1, 2);
        const second = move(3, 4);
        const selector = new MoveSelector([first, second], null, null, 0);

        expect(selector.pickNext()).toBe(first);
        expect(selector.pickNext()).toBe(second);
        expect(selector.pickNext()).toBe(null);
    });

    it('returns null for an empty move list', () => {
        const selector = new MoveSelector([], null, null, 0);

        expect(selector.pickNext()).toBe(null);
    });
});

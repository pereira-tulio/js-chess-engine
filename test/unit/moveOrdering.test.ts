/**
 * Unit tests for move ordering heuristics
 */

import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { squareToIndex } from '../../src/utils/conversion';
import { MoveFlag, Piece, type InternalMove } from '../../src/types';

function makeMove(
    from: string,
    to: string,
    piece: Piece,
    capturedPiece: Piece = Piece.EMPTY,
    flags: MoveFlag = MoveFlag.NONE,
    promotionPiece?: Piece,
): InternalMove {
    return {
        from: squareToIndex(from),
        to: squareToIndex(to),
        piece,
        capturedPiece,
        flags,
        promotionPiece,
    };
}

describe('KillerMoves', () => {
    describe('constructor', () => {
        it('should create a table with no stored killers', () => {
            const killers = new KillerMoves();
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            expect(killers.isKiller(move, 0)).toBe(false);
        });

        it('should accept a custom max ply', () => {
            const killers = new KillerMoves(4);
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, 3);
            expect(killers.isKiller(move, 3)).toBe(true);
            expect(killers.isKiller(move, 4)).toBe(false);
        });
    });

    describe('store', () => {
        it('should store a non-capture move and recognise it as a killer', () => {
            const killers = new KillerMoves();
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PAWN_DOUBLE_PUSH);

            killers.store(move, 0);

            expect(killers.isKiller(move, 0)).toBe(true);
        });

        it('should ignore captures when storing killers', () => {
            const killers = new KillerMoves();
            const capture = makeMove('E5', 'D6', Piece.WHITE_PAWN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

            killers.store(capture, 0);

            expect(killers.isKiller(capture, 0)).toBe(false);
        });

        it('should ignore out-of-range plies when storing', () => {
            const killers = new KillerMoves(8);
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, -1);
            killers.store(move, 8);

            expect(killers.isKiller(move, -1)).toBe(false);
            expect(killers.isKiller(move, 8)).toBe(false);
        });

        it('should keep two killers per ply, shifting the previous one', () => {
            const killers = new KillerMoves();
            const first = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const second = makeMove('G1', 'F3', Piece.WHITE_KNIGHT);

            killers.store(first, 2);
            killers.store(second, 2);

            expect(killers.isKiller(first, 2)).toBe(true);
            expect(killers.isKiller(second, 2)).toBe(true);
        });

        it('should not duplicate a move already in slot one', () => {
            const killers = new KillerMoves();
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, 2);
            killers.store(move, 2);

            expect(killers.isKiller(move, 2)).toBe(true);
            expect(killers.isKiller(makeMove('G1', 'F3', Piece.WHITE_KNIGHT), 2)).toBe(false);
        });

        it('should evict the second slot when a new killer is stored', () => {
            const killers = new KillerMoves();
            const first = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const second = makeMove('G1', 'F3', Piece.WHITE_KNIGHT);
            const third = makeMove('D2', 'D4', Piece.WHITE_PAWN);

            killers.store(first, 2);
            killers.store(second, 2);
            killers.store(third, 2);

            expect(killers.isKiller(third, 2)).toBe(true);
            expect(killers.isKiller(first, 2)).toBe(false);
            expect(killers.isKiller(second, 2)).toBe(true);
        });
    });

    describe('isKiller', () => {
        it('should return false for plies outside the configured range', () => {
            const killers = new KillerMoves(2);
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, 0);

            expect(killers.isKiller(move, -1)).toBe(false);
            expect(killers.isKiller(move, 2)).toBe(false);
        });

        it('should distinguish moves by from and to squares', () => {
            const killers = new KillerMoves();
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const differentSquare = makeMove('E2', 'E3', Piece.WHITE_PAWN);

            killers.store(move, 3);

            expect(killers.isKiller(differentSquare, 3)).toBe(false);
        });
    });

    describe('clear', () => {
        it('should remove all stored killers', () => {
            const killers = new KillerMoves();
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, 0);
            killers.clear();

            expect(killers.isKiller(move, 0)).toBe(false);
        });
    });
});

describe('MoveSelector', () => {
    describe('empty move list', () => {
        it('should return null immediately when there are no moves', () => {
            const selector = new MoveSelector([], null, null, 0);

            expect(selector.pickNext()).toBeNull();
        });
    });

    describe('TT move priority', () => {
        it('should return the transposition-table move first', () => {
            const quiet = makeMove('E2', 'E3', Piece.WHITE_PAWN);
            const tt = makeMove('E2', 'E4', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PAWN_DOUBLE_PUSH);
            const selector = new MoveSelector([quiet, tt], tt, null, 0);

            expect(selector.pickNext()).toBe(tt);
            expect(selector.pickNext()).toBe(quiet);
            expect(selector.pickNext()).toBeNull();
        });

        it('should only match TT moves by from and to squares', () => {
            const sameFromOtherTo = makeMove('E2', 'E3', Piece.WHITE_KNIGHT);
            const tt = makeMove('E2', 'E4', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PAWN_DOUBLE_PUSH);
            const selector = new MoveSelector([sameFromOtherTo, tt], tt, null, 0);

            expect(selector.pickNext()).toBe(tt);
            expect(selector.pickNext()).toBe(sameFromOtherTo);
        });
    });

    describe('promotion ordering', () => {
        it('should prioritise queen promotions over captures and quiet moves', () => {
            const quiet = makeMove('E2', 'E3', Piece.WHITE_PAWN);
            const capture = makeMove('D5', 'E6', Piece.WHITE_PAWN, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE);
            const promotion = makeMove('G7', 'G8', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
            const selector = new MoveSelector([quiet, capture, promotion], null, null, 0);

            expect(selector.pickNext()).toBe(promotion);
        });

        it('should not give a promotion bonus to non-queen promotions', () => {
            const knightPromo = makeMove('G7', 'G8', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_KNIGHT);
            const quiet = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const selector = new MoveSelector([knightPromo, quiet], null, null, 0);

            // Without a bonus, both moves tie; the first supplied move should remain first.
            const first = selector.pickNext();
            expect(first).toBe(knightPromo);
            expect(selector.pickNext()).toBe(quiet);
            expect(selector.pickNext()).toBeNull();
        });
    });

    describe('capture ordering', () => {
        it('should order captures higher than quiet moves and killers', () => {
            const quiet = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const capture = makeMove('D4', 'E5', Piece.WHITE_PAWN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

            // Make the quiet move a killer so it still scores lower than a capture.
            const killers = new KillerMoves();
            killers.store(quiet, 0);

            const selector = new MoveSelector([quiet, capture], null, killers, 0);

            expect(selector.pickNext()).toBe(capture);
            expect(selector.pickNext()).toBe(quiet);
        });

        it('should order winning captures by MVV-LVA: pawn takes queen beats queen takes pawn', () => {
            const pawnTakesQueen = makeMove('D5', 'E6', Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
            const queenTakesPawn = makeMove('D1', 'D5', Piece.WHITE_QUEEN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);
            const selector = new MoveSelector([queenTakesPawn, pawnTakesQueen], null, null, 0);

            expect(selector.pickNext()).toBe(pawnTakesQueen);
            expect(selector.pickNext()).toBe(queenTakesPawn);
            expect(selector.pickNext()).toBeNull();
        });

        it('should favour capturing a higher-value victim over a lower-value victim', () => {
            const takesRook = makeMove('D4', 'E5', Piece.WHITE_PAWN, Piece.BLACK_ROOK, MoveFlag.CAPTURE);
            const takesKnight = makeMove('D4', 'C5', Piece.WHITE_PAWN, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE);
            const selector = new MoveSelector([takesKnight, takesRook], null, null, 0);

            expect(selector.pickNext()).toBe(takesRook);
            expect(selector.pickNext()).toBe(takesKnight);
        });

        it('should handle unknown piece values defensively in MVV-LVA scoring', () => {
            const unknownPiecesCapture = makeMove(
                'A1',
                'A2',
                99 as unknown as Piece,
                99 as unknown as Piece,
                MoveFlag.CAPTURE,
            );
            const pawnTakesQueen = makeMove('D5', 'E6', Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
            const selector = new MoveSelector([unknownPiecesCapture, pawnTakesQueen], null, null, 0);

            expect(selector.pickNext()).toBe(pawnTakesQueen);
            expect(selector.pickNext()).toBe(unknownPiecesCapture);
        });
    });

    describe('killer ordering', () => {
        it('should order killer moves above other quiet moves', () => {
            const killerMove = makeMove('E2', 'E4', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PAWN_DOUBLE_PUSH);
            const quiet = makeMove('G1', 'F3', Piece.WHITE_KNIGHT);
            const killers = new KillerMoves();

            killers.store(killerMove, 3);

            const selector = new MoveSelector([quiet, killerMove], null, killers, 3);

            expect(selector.pickNext()).toBe(killerMove);
            expect(selector.pickNext()).toBe(quiet);
            expect(selector.pickNext()).toBeNull();
        });

        it('should not score a killer that is a capture as a killer', () => {
            const capture = makeMove('D5', 'E6', Piece.WHITE_PAWN, Piece.BLACK_PAWN, MoveFlag.CAPTURE);
            const killers = new KillerMoves();
            const quiet = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            // Store attempt should be ignored because the move is a capture.
            killers.store(capture, 0);

            const selector = new MoveSelector([quiet, capture], null, killers, 0);

            // Capture still ordered first by its capture bonus, not because it is a killer.
            expect(selector.pickNext()).toBe(capture);
            expect(selector.pickNext()).toBe(quiet);
        });
    });

    describe('exhausting the selector', () => {
        it('should return every move exactly once, then null', () => {
            const a = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const b = makeMove('G1', 'F3', Piece.WHITE_KNIGHT);
            const c = makeMove('D2', 'D4', Piece.WHITE_PAWN);
            const selector = new MoveSelector([a, b, c], null, null, 0);

            const results: (InternalMove | null)[] = [];
            for (let i = 0; i < 4; i++) {
                results.push(selector.pickNext());
            }

            expect(results.slice(0, 3)).toEqual(expect.arrayContaining([a, b, c]));
            expect(results[3]).toBeNull();
        });
    });

    describe('combined priorities', () => {
        it('should return TT move, then queen promotion, then capture, then killer, then quiet', () => {
            const quiet = makeMove('E2', 'E3', Piece.WHITE_PAWN);
            const killerMove = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const capture = makeMove('D5', 'E6', Piece.WHITE_PAWN, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE);
            const promotion = makeMove('G7', 'G8', Piece.WHITE_PAWN, Piece.EMPTY, MoveFlag.PROMOTION, Piece.WHITE_QUEEN);
            const tt = makeMove('D2', 'D4', Piece.WHITE_PAWN);

            const killers = new KillerMoves();
            killers.store(killerMove, 0);

            const selector = new MoveSelector([quiet, killerMove, capture, promotion, tt], tt, killers, 0);

            expect(selector.pickNext()).toBe(tt);
            expect(selector.pickNext()).toBe(promotion);
            expect(selector.pickNext()).toBe(capture);
            expect(selector.pickNext()).toBe(killerMove);
            expect(selector.pickNext()).toBe(quiet);
            expect(selector.pickNext()).toBeNull();
        });
    });
});

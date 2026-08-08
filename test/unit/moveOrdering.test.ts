/**
 * Unit tests for move ordering heuristics.
 */

import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering';
import { InternalMove, MoveFlag, Piece } from '../../src/types';
import { squareToIndex } from '../../src/utils/conversion';

const makeMove = (
    from: string,
    to: string,
    piece: Piece,
    capturedPiece: Piece = Piece.EMPTY,
    flags: MoveFlag = MoveFlag.NONE,
    promotionPiece?: Piece,
): InternalMove => ({
    from: squareToIndex(from),
    to: squareToIndex(to),
    piece,
    capturedPiece,
    flags,
    promotionPiece,
});

describe('MoveOrdering', () => {
    describe('KillerMoves', () => {
        it('stores a quiet move and reports it as a killer', () => {
            const killers = new KillerMoves();
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, 0);

            expect(killers.isKiller(move, 0)).toBe(true);
        });

        it('does not store captures as killers', () => {
            const killers = new KillerMoves();
            const capture = makeMove(
                'E4',
                'D5',
                Piece.WHITE_PAWN,
                Piece.BLACK_PAWN,
                MoveFlag.CAPTURE,
            );

            killers.store(capture, 0);

            expect(killers.isKiller(capture, 0)).toBe(false);
        });

        it('ignores plies outside the configured range', () => {
            const killers = new KillerMoves(2);
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, -1);
            killers.store(move, 2);

            expect(killers.isKiller(move, -1)).toBe(false);
            expect(killers.isKiller(move, 2)).toBe(false);
        });

        it('evicts the oldest killer when a third distinct move is stored at the same ply', () => {
            const killers = new KillerMoves();
            const first = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const second = makeMove('D2', 'D4', Piece.WHITE_PAWN);
            const third = makeMove('G1', 'F3', Piece.WHITE_KNIGHT);

            killers.store(first, 3);
            killers.store(second, 3);
            expect(killers.isKiller(first, 3)).toBe(true);
            expect(killers.isKiller(second, 3)).toBe(true);

            killers.store(third, 3);

            expect(killers.isKiller(third, 3)).toBe(true);
            expect(killers.isKiller(second, 3)).toBe(true);
            expect(killers.isKiller(first, 3)).toBe(false);
        });

        it('keeps killer slots independent per ply', () => {
            const killers = new KillerMoves();
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, 5);

            expect(killers.isKiller(move, 4)).toBe(false);
            expect(killers.isKiller(move, 6)).toBe(false);
        });

        it('clears all stored killers', () => {
            const killers = new KillerMoves();
            const move = makeMove('E2', 'E4', Piece.WHITE_PAWN);

            killers.store(move, 0);
            killers.clear();

            expect(killers.isKiller(move, 0)).toBe(false);
        });
    });

    describe('mvvLva ordering', () => {
        it('orders captures by MVV-LVA and returns null after exhaustion', () => {
            const pxq = makeMove('E4', 'D8', Piece.WHITE_PAWN, Piece.BLACK_QUEEN, MoveFlag.CAPTURE);
            const nxr = makeMove('E4', 'F6', Piece.WHITE_KNIGHT, Piece.BLACK_ROOK, MoveFlag.CAPTURE);
            const pxn = makeMove('E4', 'F6', Piece.WHITE_PAWN, Piece.BLACK_KNIGHT, MoveFlag.CAPTURE);
            const rxp = makeMove('E4', 'D5', Piece.WHITE_ROOK, Piece.BLACK_PAWN, MoveFlag.CAPTURE);

            const selector = new MoveSelector([pxq, nxr, pxn, rxp], null, null, 0);

            expect(selector.pickNext()).toBe(pxq);
            expect(selector.pickNext()).toBe(nxr);
            expect(selector.pickNext()).toBe(pxn);
            expect(selector.pickNext()).toBe(rxp);
            expect(selector.pickNext()).toBe(null);
        });
    });

    describe('MoveSelector', () => {
        it('prioritises TT move > queen promotion > captures > killers > quiet moves', () => {
            const ttMove = makeMove('E2', 'E4', Piece.WHITE_PAWN);
            const promotion = makeMove(
                'E7',
                'E8',
                Piece.WHITE_PAWN,
                Piece.EMPTY,
                MoveFlag.PROMOTION,
                Piece.WHITE_QUEEN,
            );
            const capture = makeMove(
                'E4',
                'D5',
                Piece.WHITE_PAWN,
                Piece.BLACK_QUEEN,
                MoveFlag.CAPTURE,
            );
            const killer = makeMove('G1', 'F3', Piece.WHITE_KNIGHT);
            const quiet = makeMove('E2', 'E3', Piece.WHITE_PAWN);

            const killers = new KillerMoves();
            killers.store(killer, 2);

            const selector = new MoveSelector(
                [quiet, capture, promotion, killer, ttMove],
                ttMove,
                killers,
                2,
            );

            expect(selector.pickNext()).toBe(ttMove);
            expect(selector.pickNext()).toBe(promotion);
            expect(selector.pickNext()).toBe(capture);
            expect(selector.pickNext()).toBe(killer);
            expect(selector.pickNext()).toBe(quiet);
            expect(selector.pickNext()).toBe(null);
        });

        it('returns null immediately for an empty move list', () => {
            const selector = new MoveSelector([], null, null, 0);

            expect(selector.pickNext()).toBe(null);
        });
    });
});

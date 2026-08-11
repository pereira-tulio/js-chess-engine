/**
 * Unit tests for Evaluator.
 */

import { createEmptyBoard, setPiece } from '../../src/core/Board';
import { Piece, InternalColor } from '../../src/types';
import { Evaluator, SCORE_MIN, SCORE_MAX } from '../../src/ai/Evaluator';

describe('Evaluator', () => {
    describe('material sum in centipawns', () => {
        it('empty board scores 0 for both sides', () => {
            const board = createEmptyBoard();

            expect(Evaluator.evaluate(board, InternalColor.WHITE)).toBe(0);
            // JavaScript negation produces -0 on the Black side for a zero score.
            expect(Evaluator.evaluate(board, InternalColor.BLACK) === 0).toBe(true);
        });

        it('equal material with symmetric piece placement scores 0', () => {
            const board = createEmptyBoard();
            setPiece(board, 3, Piece.WHITE_QUEEN); // D1
            setPiece(board, 59, Piece.BLACK_QUEEN); // D8

            expect(Evaluator.evaluate(board, InternalColor.WHITE)).toBe(0);
            expect(Evaluator.evaluate(board, InternalColor.BLACK) === 0).toBe(true);
        });

        it('extra material is reflected from the player perspective', () => {
            const board = createEmptyBoard();
            setPiece(board, 3, Piece.WHITE_QUEEN); // D1: 900 + PST(D1 mirrored) = 898

            expect(Evaluator.evaluate(board, InternalColor.WHITE)).toBe(898);
            expect(Evaluator.evaluate(board, InternalColor.BLACK)).toBe(-898);
        });

        it('sums multiple pieces in centipawns', () => {
            const board = createEmptyBoard();
            setPiece(board, 0, Piece.WHITE_ROOK); // A1
            setPiece(board, 7, Piece.WHITE_ROOK); // H1
            setPiece(board, 56, Piece.BLACK_ROOK); // A8

            // 500 + 500 - 500
            expect(Evaluator.evaluate(board, InternalColor.WHITE)).toBe(500);
        });
    });

    describe('piece-square table contribution', () => {
        it('white pawn value changes with the square', () => {
            const boardE4 = createEmptyBoard();
            setPiece(boardE4, 28, Piece.WHITE_PAWN); // E4

            const boardE5 = createEmptyBoard();
            setPiece(boardE5, 36, Piece.WHITE_PAWN); // E5

            expect(Evaluator.evaluate(boardE4, InternalColor.WHITE)).toBe(106);
            expect(Evaluator.evaluate(boardE5, InternalColor.WHITE)).toBe(108);
        });

        it('black pawn value changes with the square', () => {
            const boardE4 = createEmptyBoard();
            setPiece(boardE4, 28, Piece.BLACK_PAWN); // E4

            const boardE5 = createEmptyBoard();
            setPiece(boardE5, 36, Piece.BLACK_PAWN); // E5

            expect(Evaluator.evaluate(boardE4, InternalColor.BLACK)).toBe(108);
            expect(Evaluator.evaluate(boardE5, InternalColor.BLACK)).toBe(106);
        });

        it('kings contribute their PST despite zero material value', () => {
            const boardA1 = createEmptyBoard();
            setPiece(boardA1, 0, Piece.WHITE_KING); // A1

            expect(Evaluator.evaluate(boardA1, InternalColor.WHITE)).toBe(20);
        });

        it('knights and bishops use their own PSTs', () => {
            const boardKnight = createEmptyBoard();
            setPiece(boardKnight, 1, Piece.WHITE_KNIGHT); // B1

            const boardBishop = createEmptyBoard();
            setPiece(boardBishop, 2, Piece.WHITE_BISHOP); // C1

            expect(Evaluator.evaluate(boardKnight, InternalColor.WHITE)).toBe(310);
            expect(Evaluator.evaluate(boardBishop, InternalColor.WHITE)).toBe(315);
        });
    });

    describe('mirrorSquare', () => {
        it('mirrored squares produce symmetric cross-color evaluations', () => {
            const whiteA2 = createEmptyBoard();
            setPiece(whiteA2, 8, Piece.WHITE_PAWN); // A2

            const blackA7 = createEmptyBoard();
            setPiece(blackA7, 48, Piece.BLACK_PAWN); // A7

            expect(Evaluator.evaluate(whiteA2, InternalColor.WHITE)).toBe(101);
            expect(Evaluator.evaluate(blackA7, InternalColor.BLACK)).toBe(101);

            const whiteA7 = createEmptyBoard();
            setPiece(whiteA7, 48, Piece.WHITE_PAWN); // A7

            const blackA2 = createEmptyBoard();
            setPiece(blackA2, 8, Piece.BLACK_PAWN); // A2

            expect(Evaluator.evaluate(whiteA7, InternalColor.WHITE)).toBe(110);
            expect(Evaluator.evaluate(blackA2, InternalColor.BLACK)).toBe(110);
        });

        it('central mirrored squares E4/E5 swap the PST bonus between colors', () => {
            const whiteE4 = createEmptyBoard();
            setPiece(whiteE4, 28, Piece.WHITE_PAWN);

            const blackE5 = createEmptyBoard();
            setPiece(blackE5, 36, Piece.BLACK_PAWN);

            expect(Evaluator.evaluate(whiteE4, InternalColor.WHITE)).toBe(106);
            expect(Evaluator.evaluate(blackE5, InternalColor.BLACK)).toBe(106);

            const whiteE5 = createEmptyBoard();
            setPiece(whiteE5, 36, Piece.WHITE_PAWN);

            const blackE4 = createEmptyBoard();
            setPiece(blackE4, 28, Piece.BLACK_PAWN);

            expect(Evaluator.evaluate(whiteE5, InternalColor.WHITE)).toBe(108);
            expect(Evaluator.evaluate(blackE4, InternalColor.BLACK)).toBe(108);
        });
    });

    describe('mate bounds adjusted by plyFromRoot', () => {
        it('losing checkmate returns SCORE_MIN plus plyFromRoot', () => {
            const board = createEmptyBoard();
            board.isCheckmate = true;
            board.turn = InternalColor.WHITE;

            expect(Evaluator.evaluate(board, InternalColor.WHITE, 0)).toBe(SCORE_MIN);
            expect(Evaluator.evaluate(board, InternalColor.WHITE, 5)).toBe(SCORE_MIN + 5);
            expect(Evaluator.evaluate(board, InternalColor.WHITE, 100)).toBe(SCORE_MIN + 100);
        });

        it('winning checkmate returns SCORE_MAX minus plyFromRoot', () => {
            const board = createEmptyBoard();
            board.isCheckmate = true;
            board.turn = InternalColor.WHITE;

            expect(Evaluator.evaluate(board, InternalColor.BLACK, 0)).toBe(SCORE_MAX);
            expect(Evaluator.evaluate(board, InternalColor.BLACK, 7)).toBe(SCORE_MAX - 7);
        });

        it('ply adjustment works for both colors', () => {
            const board = createEmptyBoard();
            board.isCheckmate = true;
            board.turn = InternalColor.BLACK;

            expect(Evaluator.evaluate(board, InternalColor.WHITE, 10)).toBe(SCORE_MAX - 10);
            expect(Evaluator.evaluate(board, InternalColor.BLACK, 10)).toBe(SCORE_MIN + 10);
        });

        it('stalemate is scored as 0 regardless of ply or player', () => {
            const board = createEmptyBoard();
            board.isStalemate = true;

            expect(Evaluator.evaluate(board, InternalColor.WHITE, 7)).toBe(0);
            expect(Evaluator.evaluate(board, InternalColor.BLACK, 7)).toBe(0);
        });
    });
});

/**
 * Unit tests for the AI difficulty orchestration layer.
 *
 * These tests focus on how AIEngine translates public options into the
 * parameters passed to the underlying Search class. The Search dependency
 * is spied so the tests stay fast and deterministic while still exercising
 * AIEngine's level mapping, depth adaptation, randomness, analysis and
 * transposition-table management.
 */

import { AIEngine } from '../../src/ai/AIEngine';
import { Search } from '../../src/ai/Search';
import { createStartingBoard } from '../../src/core/Board';
import { parseFEN } from '../../src/utils/fen';
import { Piece, InternalMove, SearchResult } from '../../src/types';

const fakeMove: InternalMove = {
    from: 12, // E2
    to: 28,   // E4
    piece: Piece.WHITE_PAWN,
    capturedPiece: Piece.EMPTY,
    flags: 0,
};

const fakeResult: SearchResult = {
    move: fakeMove,
    score: 42,
    depth: 1,
    nodesSearched: 7,
};

describe('AIEngine', () => {
    let engine: AIEngine;
    let findBestMoveSpy: jest.SpyInstance;

    beforeAll(() => {
        findBestMoveSpy = jest
            .spyOn(Search.prototype, 'findBestMove')
            .mockReturnValue(fakeResult);
    });

    beforeEach(() => {
        findBestMoveSpy.mockClear();
        findBestMoveSpy.mockReturnValue(fakeResult);
        engine = new AIEngine();
    });

    afterAll(() => {
        findBestMoveSpy.mockRestore();
    });

    describe('constructor', () => {
        it('should create an engine that delegates to Search', () => {
            const board = createStartingBoard();
            engine.findBestMoveDetailed(board);
            expect(findBestMoveSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('findBestMove', () => {
        it('should return the move from the search result', () => {
            const board = createStartingBoard();
            const move = engine.findBestMove(board, 1);
            expect(move).toEqual(fakeMove);
        });

        it('should return null when the search does not produce a move', () => {
            findBestMoveSpy.mockReturnValue(null);
            const board = createStartingBoard();
            const move = engine.findBestMove(board, 1);
            expect(move).toBeNull();
        });

        it('should forward level and transposition-table size to findBestMoveDetailed', () => {
            const board = createStartingBoard();
            engine.findBestMove(board, 1, 0.25);
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                1,      // effective depth for level 1
                0,      // quiescence depth
                false,  // check extension
                expect.objectContaining({ analysis: false, randomness: 5 })
            );
            expect(engine['currentTTSize']).toBe(0.25);
        });
    });

    describe('findBestMoveDetailed defaults', () => {
        it('should use level 3 and inject opening randomness on the first move', () => {
            const board = createStartingBoard();
            engine.findBestMoveDetailed(board);
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                2,     // base depth for level 3
                1,     // quiescence depth for level 3
                true,  // check extension for level 3
                expect.objectContaining({ analysis: false, randomness: 5 })
            );
        });

        it('should not inject opening randomness after the first full move', () => {
            const board = parseFEN(
                'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
            );
            engine.findBestMoveDetailed(board);
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                2,
                1,
                true,
                expect.objectContaining({ analysis: false, randomness: 0 })
            );
        });
    });

    describe('findBestMoveDetailed options', () => {
        it('should pass explicit randomness through to Search', () => {
            const board = createStartingBoard();
            engine.findBestMoveDetailed(board, { randomness: 80 });
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                expect.any(Number),
                expect.any(Number),
                expect.any(Boolean),
                expect.objectContaining({ randomness: 80 })
            );
        });

        it('should pass the analysis flag through to Search', () => {
            const board = createStartingBoard();
            engine.findBestMoveDetailed(board, { analysis: true });
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                expect.any(Number),
                expect.any(Number),
                expect.any(Boolean),
                expect.objectContaining({ analysis: true })
            );
        });

        it('should apply depth overrides over the level defaults', () => {
            const board = createStartingBoard();
            engine.findBestMoveDetailed(board, {
                level: 1,
                depth: {
                    base: 3,
                    extended: 2,
                    check: true,
                    quiescence: 4,
                },
            });
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                3,     // overridden base depth
                4,     // overridden quiescence depth
                true,  // overridden check extension
                expect.objectContaining({ analysis: false, randomness: 5 })
            );
        });

        it('should return the raw Search result', () => {
            const board = createStartingBoard();
            const result = engine.findBestMoveDetailed(board, { level: 1 });
            expect(result).toEqual(fakeResult);
        });
    });

    describe('getLevelDepth', () => {
        it('should return the configured depth and extension settings for each level', () => {
            expect(AIEngine.getLevelDepth(1)).toEqual({
                baseDepth: 1,
                extendedDepth: 0,
                checkExtension: false,
                qMaxDepth: 0,
            });
            expect(AIEngine.getLevelDepth(2)).toEqual({
                baseDepth: 2,
                extendedDepth: 0,
                checkExtension: true,
                qMaxDepth: 0,
            });
            expect(AIEngine.getLevelDepth(3)).toEqual({
                baseDepth: 2,
                extendedDepth: 1,
                checkExtension: true,
                qMaxDepth: 1,
            });
            expect(AIEngine.getLevelDepth(4)).toEqual({
                baseDepth: 3,
                extendedDepth: 2,
                checkExtension: true,
                qMaxDepth: 2,
            });
            expect(AIEngine.getLevelDepth(5)).toEqual({
                baseDepth: 4,
                extendedDepth: 3,
                checkExtension: true,
                qMaxDepth: 4,
            });
        });
    });

    describe('getAdaptiveDepth', () => {
        it('should keep at least the requested depth when extended search is disabled', () => {
            const board = createStartingBoard();
            engine.findBestMoveDetailed(board, {
                level: 1,
                depth: { base: 0 },
            });
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                1, // clamped to 1 even when base is 0
                expect.any(Number),
                expect.any(Boolean),
                expect.any(Object)
            );
        });

        it('should search deeper in simplified endgames, capping at max extended depth', () => {
            // White queen + king vs black king, 3 pieces total.
            const board = parseFEN('8/8/3k4/8/4Q3/8/5K2/8 w - - 0 1');
            engine.findBestMoveDetailed(board, { level: 3 }); // base 2, extended 1
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                3, // 2 + 2 for <=10 pieces, capped by max depth 3
                expect.any(Number),
                expect.any(Boolean),
                expect.any(Object)
            );
        });

        it('should add one ply in positions with an average amount of material', () => {
            // 16 pieces on the board, more than 12 legal moves.
            const board = parseFEN(
                'r3k2r/pp3ppp/8/8/8/8/PP3PPP/R3K2R w KQkq - 0 1'
            );
            engine.findBestMoveDetailed(board, { level: 3 }); // base 2, extended 1
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                3, // 2 + 1 for 11..18 pieces, capped by max depth 3
                expect.any(Number),
                expect.any(Boolean),
                expect.any(Object)
            );
        });

        it('should add one ply when the position is constrained', () => {
            // White king on h1, black king on f2: only Kh2 is legal.
            const board = parseFEN('8/8/8/8/8/8/5k2/7K w - - 0 1');
            engine.findBestMoveDetailed(board, {
                level: 5,
                depth: { base: 1, quiescence: 0 },
            });
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                4, // 1 + 2 for <=10 pieces + 1 for <=12 root moves, capped at max depth 4
                0,
                expect.any(Boolean),
                expect.any(Object)
            );
        });

        it('should clamp depth to a positive value when base depth is zero and extensions are enabled', () => {
            const board = createStartingBoard();
            engine.findBestMoveDetailed(board, {
                level: 3,
                depth: { base: 0 },
            });
            expect(findBestMoveSpy).toHaveBeenCalledWith(
                expect.anything(),
                1, // 0 would otherwise be passed, but is clamped to 1
                expect.any(Number),
                expect.any(Boolean),
                expect.any(Object)
            );
        });
    });
});

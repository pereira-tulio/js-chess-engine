import { AIEngine } from '../../src/ai/AIEngine';
import { SCORE_MIN } from '../../src/ai/Evaluator';
import { generateLegalMoves } from '../../src/core/MoveGenerator';
import { Search } from '../../src/ai/Search';
import { Piece } from '../../src/types';
import { parseFEN } from '../../src/utils/fen';
import { indexToSquare } from '../../src/utils/conversion';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MATE_IN_ONE_FEN = '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1';
const CHECKMATE_FEN = '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1';
const STALEMATE_FEN = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
const SIMPLE_ENDGAME_FEN = '4k3/8/8/8/8/8/8/3QK3 w - - 0 1';
// Synthetic position chosen to exercise the 11-18-piece adaptive-depth branch.
const MIDGAME_SIMPLIFIED_FEN = '4k3/pppppp2/8/8/8/8/PPPPPPP1/3QK3 w - - 0 1';
// Synthetic, unreachable position with 16 black pawns, chosen for the constrained branch.
const CONSTRAINED_FEN = '4k3/8/pppppppp/8/pppppppp/8/PPPPPPPP/RNBQKBNR w - - 0 1';

function moveKey(move: { from: number; to: number; flags: number }): string {
    return `${move.from}:${move.to}:${move.flags}`;
}

function squareMoveKey(move: { from: number; to: number }): string {
    return `${indexToSquare(move.from)}-${indexToSquare(move.to)}`;
}

describe('AIEngine level configuration', () => {
    test.each([
        [1, { baseDepth: 1, extendedDepth: 0, checkExtension: false, qMaxDepth: 0 }],
        [2, { baseDepth: 2, extendedDepth: 0, checkExtension: true, qMaxDepth: 0 }],
        [3, { baseDepth: 2, extendedDepth: 1, checkExtension: true, qMaxDepth: 1 }],
        [4, { baseDepth: 3, extendedDepth: 2, checkExtension: true, qMaxDepth: 2 }],
        [5, { baseDepth: 4, extendedDepth: 3, checkExtension: true, qMaxDepth: 4 }],
    ])('returns the exact configuration for level %i', (level, config) => {
        expect(AIEngine.getLevelDepth(level as 1 | 2 | 3 | 4 | 5)).toEqual(config);
    });
});

describe('AIEngine move selection', () => {
    test('uses the default level and adaptive depth when no options are provided', () => {
        const result = new AIEngine().findBestMoveDetailed(parseFEN(STARTING_FEN));

        expect(result!.depth).toBe(2);
    });

    test('finds a legal move with all findBestMove arguments omitted', () => {
        const board = parseFEN(STARTING_FEN);
        const result = new AIEngine().findBestMove(board);
        const legalMoves = generateLegalMoves(board);

        expect(result).not.toBeNull();
        expect(legalMoves.some(move => moveKey(move) === moveKey(result!))).toBe(true);
    });

    test('returns a legal starting-position move at level 1', () => {
        const board = parseFEN(STARTING_FEN);
        const result = new AIEngine().findBestMove(board, 1, 16, undefined, 0);
        const legalMoves = generateLegalMoves(board);

        expect(result).not.toBeNull();
        expect(legalMoves.some(move => moveKey(move) === moveKey(result!))).toBe(true);
    });

    test('finds the back-rank mate in one at level 2', () => {
        const board = parseFEN(MATE_IN_ONE_FEN);
        const result = new AIEngine().findBestMove(board, 2, 16, undefined, 0);

        expect(result).not.toBeNull();
        expect(squareMoveKey(result!)).toBe('A1-A8');
    });

    test('documents that level 1 does not search deeply enough to detect mate', () => {
        const board = parseFEN(MATE_IN_ONE_FEN);
        const engine = new AIEngine();
        const levelOneMove = engine.findBestMove(board, 1, 16, undefined, 0);
        const levelTwoMove = engine.findBestMove(board, 2, 16, undefined, 0);

        expect(squareMoveKey(levelOneMove!)).not.toBe('A1-A8');
        expect(squareMoveKey(levelTwoMove!)).toBe('A1-A8');
    });

    test.each([
        ['checkmate', CHECKMATE_FEN],
        ['stalemate', STALEMATE_FEN],
    ])('returns null from findBestMove for %s', (_name, fen) => {
        expect(new AIEngine().findBestMove(parseFEN(fen), 1, 16, undefined, 0)).toBeNull();
    });

    test('reports exact terminal scores and depth in detailed results', () => {
        const engine = new AIEngine();
        const checkmate = engine.findBestMoveDetailed(parseFEN(CHECKMATE_FEN), {
            level: 1,
            randomness: 0,
        });
        const stalemate = engine.findBestMoveDetailed(parseFEN(STALEMATE_FEN), {
            level: 1,
            randomness: 0,
        });

        expect(checkmate).not.toBeNull();
        expect(checkmate!.move).toBeNull();
        expect(checkmate!.depth).toBe(0);
        expect(checkmate!.score).toBe(SCORE_MIN);
        expect(stalemate).not.toBeNull();
        expect(stalemate!.move).toBeNull();
        expect(stalemate!.depth).toBe(0);
        expect(stalemate!.score).toBe(0);
    });
});

describe('AIEngine adaptive depth', () => {
    test('uses level 1 depth for the starting position', () => {
        const result = new AIEngine().findBestMoveDetailed(parseFEN(STARTING_FEN), {
            level: 1,
            randomness: 0,
        });

        expect(result!.depth).toBe(1);
    });

    test('does not extend level 3 depth in the starting position', () => {
        const result = new AIEngine().findBestMoveDetailed(parseFEN(STARTING_FEN), {
            level: 3,
            randomness: 0,
        });

        expect(result!.depth).toBe(2);
    });

    test('extends and clamps level 3 depth in a simplified endgame', () => {
        const result = new AIEngine().findBestMoveDetailed(parseFEN(SIMPLE_ENDGAME_FEN), {
            level: 3,
            randomness: 0,
        });

        expect(result!.depth).toBe(3);
    });

    test('extends level 3 depth for 11-18 pieces with more than 12 root moves', () => {
        const board = parseFEN(MIDGAME_SIMPLIFIED_FEN);
        expect([...board.mailbox].filter(piece => piece !== Piece.EMPTY)).toHaveLength(16);
        expect(generateLegalMoves(board)).toHaveLength(18);

        const result = new AIEngine().findBestMoveDetailed(board, {
            level: 3,
            randomness: 0,
        });

        expect(result!.depth).toBe(3);
    });

    test('extends level 3 depth for constrained positions with more than 18 pieces', () => {
        const board = parseFEN(CONSTRAINED_FEN);
        expect([...board.mailbox].filter(piece => piece !== Piece.EMPTY)).toHaveLength(33);
        expect(generateLegalMoves(board)).toHaveLength(12);

        const result = new AIEngine().findBestMoveDetailed(board, {
            level: 3,
            randomness: 0,
        });

        expect(result!.depth).toBe(3);
    });

    test('depth overrides take precedence over the level configuration', () => {
        const result = new AIEngine().findBestMoveDetailed(parseFEN(STARTING_FEN), {
            level: 5,
            depth: { base: 1, extended: 0, check: false, quiescence: 0 },
            randomness: 0,
        });

        expect(result!.depth).toBe(1);
    });
});

describe('AIEngine analysis and randomness', () => {
    test('returns sorted root scores only when analysis is enabled', () => {
        const board = parseFEN(STARTING_FEN);
        const engine = new AIEngine();
        const analyzed = engine.findBestMoveDetailed(board, {
            level: 3,
            analysis: true,
            randomness: 0,
        });
        const withoutAnalysis = engine.findBestMoveDetailed(board, {
            level: 3,
            randomness: 0,
        });
        const nonQueenPromotions = generateLegalMoves(board).filter(
            move => !move.promotionPiece
                || move.promotionPiece === Piece.WHITE_QUEEN
                || move.promotionPiece === Piece.BLACK_QUEEN
        );

        expect(nonQueenPromotions).toHaveLength(20);
        expect(analyzed!.scoredMoves).toHaveLength(20);
        expect(analyzed!.scoredMoves!.map(entry => entry.score)).toEqual(
            [...analyzed!.scoredMoves!].map(entry => entry.score).sort((a, b) => b - a)
        );
        expect(moveKey(analyzed!.scoredMoves![0].move)).toBe(moveKey(analyzed!.move!));
        expect(withoutAnalysis!.scoredMoves).toBeUndefined();
    });

    test('explicit randomness zero suppresses opening randomness', () => {
        const board = parseFEN(STARTING_FEN);
        const engine = new AIEngine();
        const first = engine.findBestMove(board, 1, 16, undefined, 0);
        const second = engine.findBestMove(board, 1, 16, undefined, 0);

        expect(moveKey(first!)).toBe(moveKey(second!));
    });

    test('applies opening randomness when randomness is omitted on move 1', () => {
        const board = parseFEN(STARTING_FEN);
        const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0);
        const result = new AIEngine().findBestMoveDetailed(board, { analysis: true });
        randomSpy.mockRestore();

        expect(squareMoveKey(result!.move!)).toBe('B1-C3');
    });

    test('uses deterministic zero randomness after the opening when randomness is omitted', () => {
        const board = parseFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 2');
        const engine = new AIEngine();
        const first = engine.findBestMove(board);
        const second = engine.findBestMove(board);
        const explicitZero = engine.findBestMoveDetailed(board, { randomness: 0 });

        expect(moveKey(first!)).toBe(moveKey(second!));
        expect(moveKey(first!)).toBe(moveKey(explicitZero!.move!));
    });

    test('randomness picks the first eligible scored candidate when Math.random is zero', () => {
        const board = parseFEN(STARTING_FEN);
        const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0);
        const result = new AIEngine().findBestMoveDetailed(board, {
            level: 3,
            analysis: true,
            randomness: 5,
        });
        randomSpy.mockRestore();

        expect(squareMoveKey(result!.move!)).toBe('B1-C3');
    });
});

describe('AIEngine transposition table sizing', () => {
    test('reuses the search for the same TT size and recreates it for a new size', () => {
        const engine = new AIEngine();
        const board = parseFEN(STARTING_FEN);
        const firstSearch = (engine as any).search as Search;

        engine.findBestMove(board, 1, 16, undefined, 0);
        const sameSizeSearch = (engine as any).search as Search;
        engine.findBestMove(board, 1, 8, undefined, 0);
        const newSizeSearch = (engine as any).search as Search;

        expect(sameSizeSearch).toBe(firstSearch);
        expect(newSizeSearch).not.toBe(firstSearch);
        expect((engine as any).currentTTSize).toBe(8);
    });

    test('disables the transposition table at size zero while finding a legal move', () => {
        const engine = new AIEngine();
        const result = engine.findBestMove(parseFEN(STARTING_FEN), 1, 0, undefined, 0);
        const search = (engine as any).search as Search;

        expect((search as any).transpositionTable).toBeNull();
        expect(result).not.toBeNull();
        expect(generateLegalMoves(parseFEN(STARTING_FEN)).some(move => moveKey(move) === moveKey(result!))).toBe(true);
    });
});

import { KillerMoves, MoveSelector } from '../../src/ai/MoveOrdering'
import { InternalMove, MoveFlag, Piece } from '../../src/types'

function makeMove(overrides: Partial<InternalMove> & Pick<InternalMove, 'from' | 'to' | 'piece'>): InternalMove {
    return {
        capturedPiece: Piece.EMPTY,
        flags: MoveFlag.NONE,
        ...overrides,
    }
}

describe('KillerMoves', () => {
    test('stores a quiet move and reports it as a killer', () => {
        const killers = new KillerMoves()
        const move = makeMove({ from: 12, to: 20, piece: Piece.WHITE_PAWN })

        killers.store(move, 0)

        expect(killers.isKiller(move, 0)).toBe(true)
    })

    test('keeps two distinct killer moves per ply, shifting the older one to second slot', () => {
        const killers = new KillerMoves()
        const first = makeMove({ from: 12, to: 20, piece: Piece.WHITE_PAWN })
        const second = makeMove({ from: 1, to: 18, piece: Piece.WHITE_KNIGHT })

        killers.store(first, 0)
        killers.store(second, 0)

        expect(killers.isKiller(second, 0)).toBe(true)
        expect(killers.isKiller(first, 0)).toBe(true)
    })

    test('does not shift a move that is already the primary killer', () => {
        const killers = new KillerMoves()
        const move = makeMove({ from: 12, to: 20, piece: Piece.WHITE_PAWN })

        killers.store(move, 0)
        const before = killers.isKiller(move, 0)
        killers.store(move, 0)
        const after = killers.isKiller(move, 0)

        expect(before).toBe(true)
        expect(after).toBe(true)
    })

    test('ignores captures, which are ordered separately', () => {
        const killers = new KillerMoves()
        const capture = makeMove({
            from: 12,
            to: 20,
            piece: Piece.WHITE_PAWN,
            flags: MoveFlag.CAPTURE,
            capturedPiece: Piece.BLACK_PAWN,
        })

        killers.store(capture, 0)

        expect(killers.isKiller(capture, 0)).toBe(false)
    })

    test('clears all stored killers', () => {
        const killers = new KillerMoves()
        const move = makeMove({ from: 12, to: 20, piece: Piece.WHITE_PAWN })

        killers.store(move, 0)
        killers.clear()

        expect(killers.isKiller(move, 0)).toBe(false)
    })

    test.each([
        [-1],
        [64],
    ])('does not store or match killers for out-of-bounds ply %p', (ply) => {
        const killers = new KillerMoves()
        const move = makeMove({ from: 12, to: 20, piece: Piece.WHITE_PAWN })

        killers.store(move, ply)

        expect(killers.isKiller(move, ply)).toBe(false)
    })

    test('matches a killer in the secondary slot', () => {
        const killers = new KillerMoves()
        const primary = makeMove({ from: 12, to: 20, piece: Piece.WHITE_PAWN })
        const secondary = makeMove({ from: 1, to: 18, piece: Piece.WHITE_KNIGHT })

        killers.store(primary, 0)
        killers.store(secondary, 0)
        const tertiary = makeMove({ from: 6, to: 21, piece: Piece.WHITE_KNIGHT })

        killers.store(tertiary, 0)

        expect(killers.isKiller(secondary, 0)).toBe(true)
    })
})

describe('MoveSelector', () => {
    test('returns null when there are no moves', () => {
        const selector = new MoveSelector([], null, null, 0)

        expect(selector.pickNext()).toBeNull()
    })

    test('returns the single move and then null', () => {
        const move = makeMove({ from: 0, to: 1, piece: Piece.WHITE_ROOK })
        const selector = new MoveSelector([move], null, null, 0)

        expect(selector.pickNext()).toBe(move)
        expect(selector.pickNext()).toBeNull()
    })

    test('prioritises the transposition-table move above everything else', () => {
        const quiet = makeMove({ from: 0, to: 1, piece: Piece.WHITE_PAWN })
        const ttMove = makeMove({ from: 12, to: 20, piece: Piece.WHITE_PAWN })
        const capture = makeMove({
            from: 6,
            to: 21,
            piece: Piece.WHITE_KNIGHT,
            flags: MoveFlag.CAPTURE,
            capturedPiece: Piece.BLACK_QUEEN,
        })

        const selector = new MoveSelector([quiet, capture, ttMove], ttMove, null, 0)

        expect(selector.pickNext()).toBe(ttMove)
    })

    test('orders queen promotions above captures and quiet moves', () => {
        const quiet = makeMove({ from: 0, to: 1, piece: Piece.WHITE_PAWN })
        const capture = makeMove({
            from: 6,
            to: 21,
            piece: Piece.WHITE_KNIGHT,
            flags: MoveFlag.CAPTURE,
            capturedPiece: Piece.BLACK_QUEEN,
        })
        const promotion = makeMove({
            from: 51,
            to: 59,
            piece: Piece.WHITE_PAWN,
            flags: MoveFlag.PROMOTION,
            promotionPiece: Piece.WHITE_QUEEN,
        })

        const selector = new MoveSelector([quiet, capture, promotion], null, null, 0)

        expect(selector.pickNext()).toBe(promotion)
    })

    test('non-queen promotions do not receive the queen-promotion bonus', () => {
        const rookPromotion = makeMove({
            from: 51,
            to: 59,
            piece: Piece.WHITE_PAWN,
            flags: MoveFlag.PROMOTION,
            promotionPiece: Piece.WHITE_ROOK,
        })
        const queenPromotion = makeMove({
            from: 52,
            to: 60,
            piece: Piece.WHITE_PAWN,
            flags: MoveFlag.PROMOTION,
            promotionPiece: Piece.WHITE_QUEEN,
        })

        const selector = new MoveSelector([rookPromotion, queenPromotion], null, null, 0)

        expect(selector.pickNext()).toBe(queenPromotion)
    })

    test('orders captures by MVV-LVA', () => {
        const pawnTakesQueen = makeMove({
            from: 52,
            to: 61,
            piece: Piece.WHITE_PAWN,
            flags: MoveFlag.CAPTURE,
            capturedPiece: Piece.BLACK_QUEEN,
        })
        const queenTakesQueen = makeMove({
            from: 3,
            to: 11,
            piece: Piece.WHITE_QUEEN,
            flags: MoveFlag.CAPTURE,
            capturedPiece: Piece.BLACK_QUEEN,
        })
        const knightTakesPawn = makeMove({
            from: 1,
            to: 16,
            piece: Piece.WHITE_KNIGHT,
            flags: MoveFlag.CAPTURE,
            capturedPiece: Piece.BLACK_PAWN,
        })

        const selector = new MoveSelector([knightTakesPawn, queenTakesQueen, pawnTakesQueen], null, null, 0)

        expect(selector.pickNext()).toBe(pawnTakesQueen)
        expect(selector.pickNext()).toBe(queenTakesQueen)
        expect(selector.pickNext()).toBe(knightTakesPawn)
    })

    test('falls back to zero for unknown piece values in MVV-LVA', () => {
        const unknown = makeMove({
            from: 0,
            to: 1,
            piece: 99 as unknown as Piece,
            flags: MoveFlag.CAPTURE,
            capturedPiece: 99 as unknown as Piece,
        })
        const quiet = makeMove({ from: 8, to: 16, piece: Piece.WHITE_PAWN })

        const selector = new MoveSelector([quiet, unknown], null, null, 0)

        expect(selector.pickNext()).toBe(unknown)
    })

    test('prioritises killer moves over quiet moves', () => {
        const killerMove = makeMove({ from: 1, to: 18, piece: Piece.WHITE_KNIGHT })
        const quiet = makeMove({ from: 6, to: 21, piece: Piece.WHITE_KNIGHT })
        const killers = new KillerMoves()
        killers.store(killerMove, 0)

        const selector = new MoveSelector([quiet, killerMove], null, killers, 0)

        expect(selector.pickNext()).toBe(killerMove)
    })

    test('does not apply a killer bonus when no killer table is provided', () => {
        const move = makeMove({ from: 1, to: 18, piece: Piece.WHITE_KNIGHT })
        const quiet = makeMove({ from: 6, to: 21, piece: Piece.WHITE_KNIGHT })
        const selector = new MoveSelector([quiet, move], null, null, 0)

        expect(selector.pickNext()).toBe(quiet)
    })

    test.each([
        [-1],
        [64],
    ])('does not apply a killer bonus for out-of-bounds ply %p', (ply) => {
        const killerMove = makeMove({ from: 1, to: 18, piece: Piece.WHITE_KNIGHT })
        const quiet = makeMove({ from: 6, to: 21, piece: Piece.WHITE_KNIGHT })
        const killers = new KillerMoves()
        killers.store(killerMove, ply)

        const selector = new MoveSelector([quiet, killerMove], null, killers, ply)

        expect(selector.pickNext()).toBe(quiet)
    })

    test('keeps equal-scoring moves in their original order', () => {
        const a = makeMove({ from: 0, to: 1, piece: Piece.WHITE_PAWN })
        const b = makeMove({ from: 8, to: 9, piece: Piece.WHITE_PAWN })
        const c = makeMove({ from: 16, to: 17, piece: Piece.WHITE_PAWN })
        const selector = new MoveSelector([a, b, c], null, null, 0)

        expect(selector.pickNext()).toBe(a)
        expect(selector.pickNext()).toBe(b)
        expect(selector.pickNext()).toBe(c)
        expect(selector.pickNext()).toBeNull()
    })

    test('exhausts every move exactly once', () => {
        const moves = [
            makeMove({ from: 0, to: 1, piece: Piece.WHITE_PAWN }),
            makeMove({ from: 8, to: 16, piece: Piece.WHITE_PAWN }),
            makeMove({ from: 1, to: 18, piece: Piece.WHITE_KNIGHT }),
        ]
        const selector = new MoveSelector(moves, null, null, 0)

        const picked = []
        while (true) {
            const move = selector.pickNext()
            if (move === null) break
            picked.push(move)
        }

        expect(picked).toHaveLength(3)
        expect(new Set(picked).size).toBe(3)
    })
})

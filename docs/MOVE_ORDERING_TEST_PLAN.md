# Move Ordering Test Plan

## Scope

Cover `src/ai/MoveOrdering.ts` with focused unit tests for the two exported classes:

- `KillerMoves` — small per-ply table of quiet moves that caused beta cutoffs.
- `MoveSelector` — incremental selection-sort based move ordering used by alpha-beta search.

## What is tested

### `KillerMoves`

1. Construction with default and custom `maxPly`.
2. `clear()` resets all slots.
3. `store()`
   - Stores quiet moves as the first killer.
   - Shifts the previous first killer to the second slot.
   - Does not duplicate the first killer.
   - Ignores captures.
   - Ignores out-of-bounds plies.
   - Keeps each ply independent.
4. `isKiller()`
   - Returns `false` for empty slots.
   - Matches both the first and second killer slots.
   - Returns `false` when the move is not stored.

### `MoveSelector`

1. Empty move list returns `null` immediately.
2. Single move list returns the move then `null`.
3. Priority bonuses, from highest to lowest:
   - Transposition-table move (`+10_000_000`).
   - Queen promotion (`+9_000_000`), including both colors.
   - Captures (`+5_000_000` plus MVV-LVA score).
   - Killer moves (`+3_000_000`).
   - Quiet moves (`0`).
4. MVV-LVA ordering: most valuable victim with least valuable aggressor comes first.
5. Queen promotions are preferred over captures and quiet moves; non-queen promotions get no bonus.
6. Combined ordering with scrambled input.
7. `pickNext()` mutates the input array in place and is exhausted after all moves.

## Notes and observations

- `isKiller` identifies a move strictly by `from`/`to` coordinates. Tests verify this behavior but do **not** assert that captures matching a killer should receive the killer bonus, because the intended treatment there is unclear.
- `mvvLvaScore` uses a `?? 0` fallback for unknown piece values. One test supplies an out-of-range `capturedPiece` to exercise that path.
- No changes are made to `src/ai/MoveOrdering.ts`; tests exercise the existing implementation.

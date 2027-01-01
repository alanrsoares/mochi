# 0339 A search of every state of a model

- **Status:** Accepted
- **Date:** 2027-01-01
- **Extends:** [ADR 0088](0088-table-and-pbt.md)
- **Refs:** #468

## Context

`check` samples random input. It can miss a state that needs a certain list of actions, and it
cannot show that a state is unreachable. Many programs here have a pure step from a state and an
action to a new state, such as the rules of the games. If such a model is finite, a test can visit
each of its states.

## Decision

- `@mochi-lang/test/model` has `checkModel(limit, title, model)`. A model is a record of `start`,
  `actions`, `step` and `invariant`. It is a library, with no change to the language.
- The search is breadth first, so a failure has a shortest list of actions to the broken state.
- A search that sees more than `limit` states fails as incomplete. It is not a pass.
- `search` is the same without a test, and gives `Holds`, `Broken` or `Incomplete`.
- It is written in Mochi. It has its own module, because `test.mochi` has only bindings.

## Consequences

- States are compared by their contents, so a state must have only data.
- A model of a program with no end, such as a score that grows, needs a spec that makes it finite.
  The model of the snake moves the snake back to the same cell after each step.
- The search proves the invariant for that model only. The snake has three cells there, and no dango.
- An invariant is about one state. To check a step, the state must keep what the check needs.
- The actions are the same in each state. An action that does not apply returns the same state.
- The first model found a fault in the rules of the snake: before the start, Up and then Left put
  the head into the neck. The page starts the game at the first turn, so no player could reach it.

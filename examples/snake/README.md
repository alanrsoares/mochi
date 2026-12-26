# Mochi Snake

The snake game, and the snake is a corgi. It eats dango in a garden that has no end, and each
dango makes it one cell longer. Each five dangos make it a little faster, to a limit. It must not run
into itself or into a stone. When it goes on away from a dango that the screen does not show, a soft wind blows to the dango: the trees lean, leaves and
white lines fly, and each gust has its sound.

The eleventh dango brings an Inari shrine, and then each fourth one does. When the corgi goes through
its red gate, it is a fox spirit for six to eight seconds: it goes through stones and through its own
body, and each dango counts double. The two stone foxes at the gate stop it, so the way through goes up or down. The spirit
flickers before its end, and it never ends inside a stone.

Everything is Mochi: the rules, the page and the WebGL 2 shaders. Play it in the
[docs](https://alanrsoares.github.io/mochi/docs/examples/), or run it here:

```bash
bun run example:snake
```

A change to the rules, the scene or a shader shows in the game that runs, and the game keeps its
state (ADR 0320). Another type of the state starts it from the beginning.

| | Turn | Start and pause |
|---|---|---|
| Keys | Arrow keys, or `W` `A` `S` `D` | `Space` |
| Touch | Swipe | Tap |
| Gamepad | Left stick or D-pad | A or Start |

`M` or the button at the top turns the sound off and on. The best score and this choice stay in the
storage of the browser. When the system asks for less motion, the
corgi does not wiggle, and nothing shakes or flies.

| File | Purpose |
|---|---|
| `src/rules.mochi` | The state of a game, and one step of it |
| `src/garden.mochi` | Where the trees and the stones are, in a garden with no end |
| `src/store.mochi` | The [re-reduced](https://github.com/alanrsoares/re-reduced) store: the actions of the player and the clock, and what the page does after them |
| `src/keys.mochi` | What a key, a button or a stick means |
| `src/sound.mochi` | The sounds of the game, each one a list of tones and noises |
| `src/main.mochi` | The page: keys, touches, the best score and the frame loop |
| `src/scene.mochi` | Turns a state into objects: the walk of the corgi, the crash, the trees and the camera |
| `src/look.mochi` | The numbers of an object that the scene and the shaders agree on |
| `src/stage.mochi` | The GPU: all objects go there in one table, and each layer is one draw call |
| `src/shaders/*.mochi` | The look: `garden` is the moss, `body` is the fur along the spine, `things` are the head, the feet, the dango, the stones and the shrine, and `trees` are the crowns, in the light of `light.mochi` |
| `src/*.spec.mochi` | Tests for the rules, the keys, the sounds and the scene |

The body is one band along a smooth line through the cells, so it bends without seams, however
long it is. A crown of a tree becomes clear when the corgi or the dango is below it.

## The music

`public/music.m4a` is "Mossy Garden Walk", made with [Suno](https://suno.com) for this game. The licence
of this repository covers the code and not this file. Do not use the music in other work.

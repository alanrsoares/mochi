# Design

## Existing visual system

Captured from src/index.css, src/ui/ and manual/. Every page follows "The missing case".

## Theme and colors

Use the existing light cream/peach theme and dark cosmic theme, selected by the
reader's system preference or theme control. Colors are OKLCH tokens: paper and
foam for content, peach for chrome, ink and mute for text, line for separators,
fur for selection/actions, and ok for success. The playground uses restrained
accents within these existing themes.

## Typography

Outfit is the app's sans family. Page titles are extra bold, tight and large; section
titles are bold. Labels are in sentence case, with no capitals and no small line above a
title. JetBrains Mono is for code and for what the compiler says, not for labels. Editor
inputs use 16px on phones to avoid focus zoom.

## The missing case

The site shows what is special about Mochi: the compiler names what you forgot. The
landing page starts with a `switch` whose cases the reader can take out. The site build
compiles each choice of cases, so the message is always the compiler's own. In the
manual, a message is below the line that it is about, on a fur plate, and the code that
it is about has a wavy line. Keep fur plates for messages, the main action and the
current page.

In the playground, the bar below the editor always tells what the compiler says: a green
plate when the source compiles, and a fur plate with the first message when it does not.
Select the message to go to its place in the source.

## Components and layout

Reuse native select/button/input controls, lucide icons, and existing focus
styles. Pane tabs use a selected underline. The desktop playground splits source
and result with a draggable divider; mobile switches between them. Avoid nested
cards and full-height centered boxes for small results. Separate controls from
content with space, not with borders; content should use the available width.

Static pages have few boxes. Code is on a flat plate (`bg-slab`) with no border, no
title bar and no shadow, and what the reader can do with it is below it. On the landing
page only the first sample and the compiled output have a plate. A dark plate in a light
page has `data-theme="dark"`, which sets each token.

## State and motion

Use explicit selected, focus, loading, error, empty, and copied states. Retain
short color transitions; no decorative motion or page-load choreography.

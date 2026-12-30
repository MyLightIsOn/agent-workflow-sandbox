# app/about

The About page at `/about`. Its parts are in `components/about/` and its data in `lib/about/`.

## About page

`/about` (`app/about/page.tsx`) is the page to link to from outside: what the app is, shown with its own parts. It is static, calls no API and is the same in the demo build apart from one line under the buttons. The editor stays at `/`.

- The workflow that runs itself in the hero is `components/about/hero-flow.tsx`. It draws with the canvas's `NodeShapeSvg`, `RunningStripesDefs` and `getNodeVisual`, so a change to a node's look shows up there. What it shows at a given moment (node states, edges, console lines) comes from `lib/about/hero-timeline.ts`, a pure function of the time since the cycle began; `tests/lib/about/hero-timeline.test.ts` covers it. It stops while off screen and shows a finished run when motion is reduced.
- `components/about/node-gallery.tsx` lists every type in `NODE_VISUALS`, so a new node type appears there by itself. Its stripes come from the hero's `RunningStripesDefs`.
- The screenshots are guide images (`ABOUT_SCREENS` in `lib/about/screens.ts`, served by `/docs/images`). They share one frame, so `tests/lib/about/screens.test.ts` checks that each exists and is no wider in shape than the frame; retake them with the guide's.
- Styles are in `app/about/about.css`, all under `about-` class names, with every animation turned off under `prefers-reduced-motion`. Sections fade in through `Reveal`, and a `<noscript>` style shows them when no script runs.
- `app/about/opengraph-image.tsx` draws the picture a shared link shows. It needs literal hex colours. Next makes its URL absolute from Vercel's production URL, so there is no `metadataBase` to set.
- The copy states numbers loosely on purpose ("More than 1,300 tests"); correct it if one stops being true.

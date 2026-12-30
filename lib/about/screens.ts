/** The guide screenshots the About page shows, in the order of its switch. Files are in docs/guide/images. */

export interface AboutScreen {
  id: string
  label: string
  /** A file in docs/guide/images, served at /docs/images/<file> */
  file: string
  caption: string
  alt: string
}

/*
 * These are all close to one shape (about 1.7 wide to 1 tall): the page shows
 * them in one frame of that shape and crops what is left over from the bottom.
 */
export const ABOUT_SCREENS: AboutScreen[] = [
  {
    id: 'editor',
    label: 'Editor',
    file: 'editor-overview.png',
    caption: 'Palette on the left, canvas in the middle, the selected node on the right and the console below.',
    alt: 'The editor with a five-node workflow on the canvas',
  },
  {
    id: 'compare',
    label: 'Compare',
    file: 'compare.png',
    caption: 'One workflow, up to four models, one column of console output each.',
    alt: 'Compare Mode with one console column per model',
  },
  {
    id: 'score',
    label: 'Score',
    file: 'score-node.png',
    caption: 'A Score node on the canvas, with its rules and what it gave the last run.',
    alt: 'A workflow with a Score node selected and its rules in the properties panel',
  },
  {
    id: 'history',
    label: 'History',
    file: 'history.png',
    caption: 'Every run is saved with its status, cost, duration and scores.',
    alt: 'The History page with stats, charts and the table of runs',
  },
  {
    id: 'templates',
    label: 'Templates',
    file: 'templates.png',
    caption: 'Eleven built-in workflows to start from, and any you save yourself.',
    alt: 'The template gallery',
  },
]

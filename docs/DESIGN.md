# Design reference: earth.google.com (earth-google)

Source: https://opendesignmd.com/designs/earth-google/DESIGN.md (MIT licensed, copyright and license: https://opendesignmd.com/licenses/)
This file is the design contract for bustcast. The app must follow it.

## Overview
Google Earth Web is an immersive dark application where the map and data share the same stage. Restrained charcoal chrome, compact labels, and a single strong blue action color. Floating panels, edge anchored controls, centered overlays above the map. Black and near black surfaces hold the UI together while the map and data supply the richest color. Small pills, thin borders, low key cards. No dashboard noise.

## Colors (tokens)
| token | value | role | use |
|---|---|---|---|
| action | #1A73E8 | primary action | Main buttons, selected navigation pills, high priority links |
| action-soft | #8AB4F8 | secondary accent | Active chips, secondary highlights, softer selection fills |
| canvas | #000000 | app canvas | Full screen map stage and space around overlays |
| surface | #000000 | base surface | Top bar, chips, quiet control backgrounds |
| surface-raised | #1F1F1F | raised surface | Modal sheets, panels, large cards |
| surface-alt | #26282C | alternate rail | Left sidebar and persistent navigation |
| border | #33363B | divider | Hairline panel edges, card outlines, segmented controls |
| ink | #E8EAED | primary text | Headings, buttons, most readable content |
| muted-ink | #A1A6AD | supporting text | Labels, helper text, secondary metadata |

## Typography
Primary family: Apple system stack (-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif).
Secondary: Times (legal copy only).
| token | family | size | weight | leading | tracking | use |
|---|---|---|---|---|---|---|
| hero-display | system | 1.75rem | 600 | 1.15 | -0.02em | large page titles |
| section-display | system | 1.25rem | 600 | 1.2 | -0.01em | banner titles, major section labels |
| card-heading | system | 1rem | 600 | 1.2 | -0.01em | card headers, panel titles |
| body | system | 1rem | 400 | 1.5 | 0em | supporting copy |
| body-medium | system | 1rem | 500 | 1.5 | 0em | primary buttons, active labels |
| label | system | 0.75rem | 500 | 1.2 | 0.04em | small uppercase labels, status lines |
| navigation | system | 1rem | 500 | 1.25 | 0em | top bar items, rail items, controls |
| legal-copy | Times | 0.75rem | 400 | 1.4 | 0em | fine print, attribution lines |

## Layout
Full viewport stage. Persistent compact top bar with logo, search field (rounded pill), utility actions. Left rail in project views with a wide bright blue selected pill. Main content behaves like floating cards: large banner across top with rounded corners, kicker, headline, supporting line, one or two actions, visual on the right. Below, utilitarian list area: heading, segmented control, filter chips, sparse table. Overlays above dimmed background. Measured, consistent spacing.

## Visual language
Immersion and restraint. Matte charcoal panels, thin gray borders, soft rounded corners. No decorative gradients on chrome, no glossy chrome, no heavy shadows. Depth from layering. Blue guides interaction: filled blue pill = primary target, paler blue = secondary/active segment. Large rounded rectangles for banners/dialogs; smaller pills for filters/tabs; compact icon buttons.

## Components
- Top bar and search: logo, rounded search pill, quiet utility icons.
- Sidebar rail: dark rail slightly lighter than canvas (#26282C), large rounded active pill filled blue (#1A73E8) with white text, inactive muted.
- Banner card: raised charcoal (#1F1F1F) with thin border, kicker in label style, headline section-display, body copy, action pair, visual balancing right side.
- Chips and segmented controls: quiet dark fills with thin borders until selected; selected pills turn blue.
- Cards: dark card surfaces with hairline #33363B outlines, generous padding.

## Responsive behavior
Preserve hierarchy on narrow screens: visual lead first, controls second, supporting content last. Stack columns in clear order. Touch targets need extra breathing room. Selected blue state obvious without relying on tiny outlines.

## Preserve
- Dark enough that map and data supply the color story.
- One saturated blue for primary actions and selected states.
- Quiet floating layers for top bar, rail, cards.
- Large negative space and generous padding inside cards.
- Strong typographic contrast for compact labels.

## Avoid
- Bright white control surfaces.
- Decorative gradients on chrome.
- Heavy shadows; depth comes from layering.
- Too many accent colors.
- Oversized text blocks competing with the map.

## Accessibility
- Every icon only control labeled.
- Strong contrast for white text on charcoal and blue text or fills on dark.
- Selected pills readable without color alone.
- Visible keyboard focus on search, rail items, chips, close buttons, primary actions.
- Legal and attribution text legible at small sizes on black.

## Scope note
Covers desktop globe, projects dashboard, upgrade modal; mobile layouts, motion, exact breakpoints, broader interaction states not included. Measurements are practical adaptation targets.

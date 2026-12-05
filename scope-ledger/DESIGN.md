---
name: ScopeLedger
description: A clear workspace for project boundaries and estimates
colors:
  ink: "#182722"
  muted: "#596861"
  surface: "#ffffff"
  canvas: "#f4f7f5"
  line: "#dce4de"
  accent: "#126a4b"
  accent-soft: "#e6f3eb"
  warning: "#8a4b10"
  rail: "#182d25"
typography:
  headline:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.18
    letterSpacing: "-0.035em"
  body:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
rounded:
  field: "7px"
  button: "8px"
  panel: "12px"
  dialog: "14px"
spacing:
  small: "8px"
  medium: "16px"
  large: "24px"
  section: "36px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.button}"
    padding: "10px 15px"
---

# ScopeLedger design

## Overview

Operate mode. Local app, code-led implementation; no external publication. Product context comes from the supplied implementation brief.

Seven grounded directions considered: client brief typography, architecture practice schedules, editorial contents, project proposal notation, library catalogue hierarchy, exhibition checklist, modern studio workbooks. Seed reference `seed:f73b5394958c0551` assigned candidate 7. The studio workbook becomes a functional app through a quiet dark navigation rail, crisp white work surface, useful ruled task rows and a separately readable estimate. No literal ledger-paper texture.

The catalogue challenger lost task clarity: retain its commitment to dense, consistent rows. The design annual challenger is competitive in typography: preserve readable spacing without its decorative stamps/crosshairs. The transit challenger loses scope clarity: retain explicit inclusion states without a map costume. In this delegated subtask no separate user direction round was conducted; implementation choices remain assumptions from the brief.

## Colors

White working surfaces on a pale green-tinted canvas, dark green navigation and one green action accent. Amber is reserved for missing scope details. Exact token values above come from styles.css.

## Typography

Local DM Sans with readable sans fallback. 16px root body, 14px working labels/descriptions and 12–13px secondary metadata. Tabular numerals for costs/hours. Headline 36px, reduced to32px at smaller widths. No gradient type or display system-font substitution.

## Layout

Desktop 218px navigation rail, flexible tasks and 316px estimate panel; 40px main padding. Below960px navigation becomes horizontal. Below740px the estimate follows the task list; below440px the redundant per-task currency column hides while hours and the full estimate remain visible. Spacing 4/8/12/16/24/32/48px.

## Elevation & Depth

Structural panels have one border, no shadow. Dialog backdrop provides focus separation. No decorative texture, gradients or artificial depth.

## Shapes

Fields 7px, buttons 8px, panels12px and dialogs14px radii. Consistent authored line SVG icons; badges are small metadata, not the page structure.

## Components

Signature behavior: scope inclusion updates the estimate and its line-by-line explanation together. Essential and Complete are useful presets; individual toggles become Custom. A criteria gap is a planning warning, never a false delivery status.

21st reference inspected and source fetched: [ShadcnSpace Project Management Table](https://21st.dev/@shadcnspace/components/table-01). Used as a structural reference for row hierarchy and aligned numeric columns. No source code or dependencies installed or copied.

Keyboard: skip link, native controls, visible focus, native dialog focus containment and Escape, explicit close/cancel, live announcements. Reflow: desktop task/estimate split, tablet collapsed rail and stacked summary, mobile full-width rows with no horizontal page scrolling. Reduced-motion disables transition effects.

## Do's and Don'ts

Keep inclusion, criteria completeness and delivery status distinct. Make every estimate traceable. Use the local palette for focus, selection and form carets. Never add invented clients, earnings, testimonials or delivery results. Do not disguise example data as a customer project.

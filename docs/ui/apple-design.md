# Apple UI Design Guidelines

> This document describes the UI implementation approach for the frontend, based on **Apple's Human Interface Guidelines (HIG)**. All reusable components live in `src/ui/` and should follow the tokens and patterns defined here.

---

## 1. Overview

The Apple design language guides layout, spacing and component behaviour. The **palette and radii are not Apple's**: they are the ADR-0011 navy palette, defined once in CSS variables (ADR-0011 amendment). The former `appleTokens.ts` injector and `lib/design-tokens.ts` module were removed.

---

## 2. Design Tokens

**Single source:** the `:root` block of `apps/web/src/index.css`. `apps/web/tailwind.config.js` only maps Tailwind theme names to those variables. Colour variables hold RGB channels (`--color-primary: 30 58 95;`) so opacity modifiers like `bg-primary/10` work.

| Tailwind name | CSS variable | Use |
|---------------|--------------|-----|
| `primary` / `primary-light` | `--color-primary` / `--color-primary-light` | brand navy: primary buttons, links, headings, focus ring |
| `secondary` | `--color-secondary` | secondary buttons, secondary text |
| `on-primary` | `--color-on-primary` | text/icons on a filled colour background |
| `success`, `error`, `warning`, `info` | `--color-success`… | status; tinted badges use `bg-<tone>/10 text-<tone> border-<tone>/30` |
| `background`, `surface`, `card` | `--color-background`… | page, neutral fill, card/panel background |
| `text`, `muted` | `--color-text`, `--color-muted` | body text, de-emphasised text |
| `border` | `--color-border` | borders and dividers |
| `overlay` | `--color-overlay` | modal backdrop (`bg-overlay/50`) |
| `doc-preto`, `doc-vermelho-escuro`, `doc-azul-escuro`, `doc-verde-escuro` | `--color-doc-preto`… | texto formatado palette only (`fields/textoFormatado.ts`): same values as `CORES` in `services/texto_formatado.py`, which saves and prints them; not for UI chrome |

Font sizes `text-doc-pequeno`, `text-doc-grande`, `text-doc-titulo` (`0.82em`, `1.24em`, `1.44em`, in `tailwind.config.js` `fontSize`) are the texto formatado sizes relative to the editor's "Normal" text (8, 12 and 14 pt against 9.7 pt in the PDF); like the `doc-*` colours, use them only inside the texto formatado editor.

Radii: `rounded-sm`, `rounded`, `rounded-md`, `rounded-lg`, `rounded-xl` map to `--radius-sm`, `--radius`, `--radius-md`, `--radius-lg`, `--radius-xl`.

To change the palette (e.g. for the redesign or a dark mode), edit only `index.css`.

---

## 3. Component Documentation

All reusable UI components are located under `src/ui/`. Each component page contains:

1. **Component purpose**
2. **Apple‑styled JSX example** (imports tokens via CSS variables)
3. **Relative markdown link** to the source file
4. **Import snippet** (e.g., `import { Button } from "../../ui/Button"`)
5. **Brief accessibility notes** (see section 5)

### Component list

- `Badge`
- `Button`: variants `primary`, `secondary`, `outline`, `ghost`, `danger` (red destructive action, e.g. Excluir) and `subtle` (low-emphasis action, e.g. Limpar filtros). Colours come only from the variant: a colour class passed in `className` loses to the variant's in Tailwind's output, so add a variant instead.
- `Card`
- `Chip`
- `ClearFiltersButton`: the "Limpar filtros" button of every list with filters (`type="button"`, so it never submits the filter form)
- `Combobox`
- `DataTable`
- `DescriptionList`
- `EmptyState`
- `FilterChip`
- `Input`
- `ListToolbar`
- `Modal`
- `SearchInput`
- `Skeleton`
- `Tabs`
- `Toast`
- `useConfirm`

*(Add more as the UI grows.)*

---

## 4. Usage Guidelines

- **Styling**: use the Tailwind theme names above (`bg-primary text-on-primary rounded-md`). Never use arbitrary `[var(--…)]` classes, raw palette classes (`zinc-*`, `rose-*`, `blue-900`, `white`, `black`…) or hex values.
- **Theming**: dark mode can override the same CSS variables inside a `.dark` selector.
- **New tokens**: add the variable to `index.css` and its name to `tailwind.config.js`; new colours need an architecture decision (ADR).

---

## 5. Accessibility (High‑level checklist)

- **VoiceOver support** – ensure all interactive elements have accessible `aria-label`/`role`.
- **Dynamic Type** – respect the user's font‑size settings; avoid fixed `px` sizes for text when possible (use `rem` tied to `--font-size-*`).
- **Contrast** – Apple’s system colors already meet AA contrast; verify custom brand colors do the same.
- **Tap target** – minimum 44 × 44 pt; use the spacing tokens to guarantee sufficient padding.
- **Per‑component notes**:
  - **Button** – `role="button"`, focus outline visible, `:focus-visible` styling.
  - **Modal** – trap focus within the dialog, restore focus on close.
  - **Input** – associate `<label>` via `htmlFor`, provide `aria-invalid` when validation fails.

---

## 6. References

- Apple Human Interface Guidelines – <https://developer.apple.com/design/human-interface-guidelines/>
- Apple Design Tokens (official spec) – <https://developer.apple.com/design/human-interface-guidelines/ios/visual-design/color/> (or any up‑to‑date token list you prefer)

---

*This file is intentionally kept up‑to‑date with the `src/ui/` folder. When new reusable components are added, extend section 3 accordingly.*

# Apple UI Design Guidelines

> This document describes the UI implementation approach for the frontend, based on **Apple's Human Interface Guidelines (HIG)**. All reusable components live in `components/ui/` and should follow the tokens and patterns defined here.

---

## 1. Overview

The project adopts the Apple design language for a clean, consistent, and accessible experience. We map Apple’s design‑tokens (colors, typography, spacing, elevation, corner radius) to CSS variables that can be used alongside the existing Tailwind setup.

---

## 2. Design Tokens

### 2.1 Colors

The **system color palette** mirrors Apple HIG. Tokens are exported from `apps/web/src/theme/appleTokens.ts` and exposed as CSS variables (`--color-<name>`). Example values are placeholders; replace them with the exact Apple palette as needed.

| Token | CSS Variable | Example Value |
|-------|--------------|---------------|
| `systemBackground` | `--color-systemBackground` | `#FFFFFF` |
| `systemFill` | `--color-systemFill` | `#F2F2F2` |
| `label` | `--color-label` | `#000000` |
| `secondaryLabel` | `--color-secondaryLabel` | `#3C3C43` |
| `tertiaryLabel` | `--color-tertiaryLabel` | `#6E6E73` |
| `quaternaryLabel` | `--color-quaternaryLabel` | `#C7C7CC` |
| `systemBlue` | `--color-systemBlue` | `#0A84FF` |
| `systemRed` | `--color-systemRed` | `#FF3B30` |
| `systemGreen` | `--color-systemGreen` | `#32D74B` |
| `systemGray` | `--color-systemGray` | `#8E8E93` |
| **Semantic** | | |
| `primary` | `--color-primary` | `#0A84FF` |
| `secondary` | `--color-secondary` | `#5856D6` |
| `accent` | `--color-accent` | `#FF9500` |
| `error` | `--color-error` | `#FF3B30` |
| `warning` | `--color-warning` | `#FFCC00` |
| `success` | `--color-success` | `#32D74B` |

*Add any **custom overrides** later directly in `appleTokens.ts`.*

### 2.2 Typography

| Token | CSS Variable | Example Value |
|-------|--------------|---------------|
| `fontFamilySystem` | `--font-family-system` | `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif` |
| `size-xs` | `--font-size-xs` | `12px` |
| `size-sm` | `--font-size-sm` | `14px` |
| `size-md` | `--font-size-md` | `17px` |
| `size-lg` | `--font-size-lg` | `20px` |
| `size-xl` | `--font-size-xl` | `28px` |
| `weight-regular` | `--font-weight-regular` | `400` |
| `weight-medium` | `--font-weight-medium` | `500` |
| `weight-bold` | `--font-weight-bold` | `700` |

### 2.3 Spacing (8‑point grid)

```css
:root {
  --space-0: 0px;
  --space-4: 4px;
  --space-8: 8px;
  --space-12: 12px;
  --space-16: 16px;
  --space-24: 24px;
  --space-32: 32px;
  --space-40: 40px;
  --space-48: 48px;
  --space-64: 64px;
  --space-80: 80px;
  --space-96: 96px;
}
```

### 2.4 Elevation / Shadow

| Token | CSS Variable | Example `box-shadow` |
|-------|--------------|----------------------|
| `elevation1` | `--shadow-elevation1` | `0px 1px 3px rgba(0,0,0,0.12)` |
| `elevation2` | `--shadow-elevation2` | `0px 4px 6px rgba(0,0,0,0.16)` |
| `elevation3` | `--shadow-elevation3` | `0px 10px 20px rgba(0,0,0,0.20)` |

### 2.5 Corner Radius

| Token | CSS Variable | Example Value |
|-------|--------------|---------------|
| `radiusSmall` | `--radius-small` | `4px` |
| `radiusMedium` | `--radius-medium` | `8px` |
| `radiusLarge` | `--radius-large` | `12px` |

---

## 3. Component Documentation

All reusable UI components are located under `components/ui/`. Each component page contains:

1. **Component purpose**
2. **Apple‑styled JSX example** (imports tokens via CSS variables)
3. **Relative markdown link** to the source file
4. **Import snippet** (e.g., `import { Button } from "@/components/ui/Button"`)
5. **Brief accessibility notes** (see section 5)

### Component list

- `Button`
- `Card`
- `Chip`
- `EmptyState`
- `FilterChip`
- `Input`
- `ListToolbar`
- `Modal`
- `SearchInput`
- `Skeleton`
- `Tabs`
- `Toast`

*(Add more as the UI grows.)*

---

## 4. Usage Guidelines

- **Styling**: Prefer Tailwind utility classes for layout. For color, spacing, shadow, or radius, use the CSS variables defined above (e.g., `class="bg-[var(--color-systemBackground)] rounded-[var(--radius-medium)]"`).
- **Theming**: Switching to a dark mode can be done by overriding the same CSS variables inside a `.dark` selector.
- **Consistency**: Always use the tokens rather than hard‑coding hex/rgb values.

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

*This file is intentionally kept up‑to‑date with the `components/ui/` folder. When new reusable components are added, extend section 3 accordingly.*

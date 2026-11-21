# SmartPower Commercial Design System

## 1. Design Philosophy & Commercial Benchmarks

SmartPower is engineered to match the visual clarity, emotional confidence, and responsiveness of **Apple Home**, **Samsung SmartThings**, **Philips Hue**, and **Google Home**:
- **Elevated Slate-Navy Dark Mode**: Replaces heavy pure-black/muddy-gray backgrounds with a layered Slate-Navy palette (`#0F141C` canvas, `#1A2230` card surface, `#232D3F` elevated interactive surface) that maximizes legibility and depth.
- **Calm, State-Driven Feedback (Zero Toast Spam)**: Routine outlet toggles, switch flips, filter selections, and language changes never spam toast notifications. Feedback is delivered through tactile spring physics, illuminated LED channel filaments, animated socket schematics, and haptics. Toasts are reserved strictly for schedule creation/deletion, account identity updates, device pairing, and error alerts.
- **Honest Hardware Telemetry**: Clear visual differentiation between `Online`, `Offline`, `Syncing`, `Reconnecting`, and `Error` states, with zero fabricated electrical power/wattage metrics.

---

## 2. Arabic-First Typography System ([`theme/typography.ts`](./theme/typography.ts))

### Preferred Arabic Font Stack
1. **IBM Plex Sans Arabic**
2. **Cairo**
3. **Tajawal**

### Strict Type Hierarchy
| Variant | Size / Weight | Line Height | Usage |
| :--- | :--- | :--- | :--- |
| **`display`** | `32px / Bold (700)` | `42px` | Hero headers, schedule trigger times |
| **`title`** | `28px / Bold (700)` | `38px` | Page titles |
| **`sectionTitle`** | `22px / SemiBold (600)` | `30px` | Section headers |
| **`headline`** | `18px / SemiBold (600)` | `26px` | Card titles, outlet names |
| **`subheadline`** | `16px / SemiBold (600)` | `24px` | Interactive control titles, buttons |
| **`body` / `bodyMedium`** | `15px / Normal (400/500)` | `23px` | Primary body copy |
| **`small`** | `13px / Regular (400)` | `19px` | Small descriptions, helper copy |
| **`caption`** | `12px / Medium (500)` | `18px` | Badges, compact metadata |
| **`overline`** | `12px / SemiBold (600)` | `18px` | Form field headers |
| **`mono` / `monoLarge`** | `12px–14px / SemiBold` | `17px–20px` | Tabular numerals (`tabular-nums`), IP, serial, channel codes |

*RTL Android Ligature Safeguard*: `Typography.tsx` enforces `letterSpacing: 0` when `isRTL === true` so connected Arabic glyphs never separate.

---

## 3. WCAG AA Color System ([`theme/colors.ts`](./theme/colors.ts))

| Token | Dark Mode (Default) | Light Mode | Contrast / Role |
| :--- | :--- | :--- | :--- |
| `canvas` | `#0F141C` | `#F4F6F9` | Rich slate background (never pure `#000000`) |
| `surfaceRecessed` | `#141B26` | `#E9EEF5` | Inset socket wells, segmented tracks |
| `surface` | `#1A2230` | `#FFFFFF` | Primary card and module container |
| `surfaceElevated` | `#232D3F` | `#FFFFFF` | Elevated interactive controls, modals |
| `textPrimary` | `#F8FAFC` | `#0F172A` | WCAG AAA (`> 14:1` contrast) |
| `textSecondary` | `#B8C4D8` | `#475569` | WCAG AA (`> 7.2:1` contrast) |
| `textTertiary` | `#8A9BB5` | `#64748B` | WCAG AA (`>= 4.6:1` contrast) |
| `borderSubtle` | `#253042` | `#E2E8F0` | Hairline dividers |
| `borderDefault` | `#313F57` | `#CBD5E1` | Standard card border |
| `borderStrong` | `#455878` | `#94A3B8` | Active focus / actuator border |

---

## 4. Standardized 8pt Spatial & Radius System

- **8pt Spacing Grid ([`theme/spacing.ts`](./theme/spacing.ts))**: `xxs: 4`, `xs: 8`, `sm: 12`, `md: 16`, `lg: 24`, `xl: 32`, `xxl: 40`, `xxxl: 48`.
- **Corner Radii ([`theme/radii.ts`](./theme/radii.ts))**: `xs: 8`, `sm: 12`, `md: 16`, `lg: 20`, `xl: 24`, `pill: 9999`.
- **Accessible Touch Targets**: Minimum `48x48dp` interactive hit area enforced across switches, actuator buttons, disclosure headers, and action buttons.

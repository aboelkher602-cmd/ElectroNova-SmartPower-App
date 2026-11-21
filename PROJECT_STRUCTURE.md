# SmartPower Project Structure

```text
SmartPowerStripMobile/
├── app/                                # Expo Router file-based navigation
│   ├── _layout.tsx                     # Root Stack layout, hydration gate, font loader, ToastOverlay
│   ├── onboarding.tsx                  # 3-step consumer onboarding with interactive power strip
│   ├── about.tsx                       # About SmartPower (safety, privacy, product story)
│   ├── release-notes.tsx               # What's New / Release Notes (v1.0.0 consumer highlights)
│   ├── diagnostics.tsx                 # Interactive Connection & Safety Health Check Center
│   ├── (tabs)/                         # Main 5-tab bottom navigator
│   │   ├── _layout.tsx                 # Bottom tab bar (المقابس, الروتين, النشاط, المظهر, الإعدادات)
│   │   ├── index.tsx                   # Main Outlets Dashboard + Trust & Live Activity Timeline
│   │   ├── automation.tsx              # 2-Second Scannable Daily Routines (Preview)
│   │   ├── activity.tsx                # Home Activity Timeline (Live Strip vs. Demo Mode)
│   │   ├── customize.tsx               # Style & Outlet Setup (names, icons, order, theme)
│   │   └── settings.tsx                # Account & Home Profile, Language, Pairing & Support
│   └── outlet/
│       └── [id].tsx                    # Single Outlet Control, Live Socket Schematic & Safety Guard
├── components/
│   ├── device/                         # Smart power strip components
│   │   ├── ApplianceIcon.tsx           # Vector Lucide icon registry (16 appliance types)
│   │   ├── DeviceRenameSheet.tsx       # Quick strip & room rename bottom sheet with room presets
│   │   ├── MasterPowerControl.tsx      # Master Power control with protected appliance guard
│   │   ├── OutletEditorSheet.tsx       # Bottom sheet for renaming, category, accent, icon
│   │   ├── OutletModule.tsx            # Outlet card with vertical LED filament & tactile switch
│   │   ├── SimulationSheet.tsx         # Interactive Demo Lab (offline, missed response, speed)
│   │   └── StripStatusHeader.tsx       # Strip identity, tap-to-rename, interactive strip, refresh
│   ├── illustrations/                  # Interactive animated SVG illustrations
│   │   ├── ConnectionStateIllustration.tsx # 3-node live connection topology diagram
│   │   ├── EmptyStateIllustration.tsx  # Breathing radar & waveform for empty states
│   │   ├── InteractiveStripIllustration.tsx # Tappable 4-outlet power strip schematic
│   │   └── OutletSocketIllustration.tsx # Live AC relay contact & 3-pin socket circuit diagram
│   └── ui/                             # Reusable Design System primitives
│       ├── AccentColorPicker.tsx       # 6-color LED indicator swatch selector
│       ├── Badge.tsx                   # Semantic status pill with BreathingDot integration
│       ├── BottomSheet.tsx             # Safe-area modal sheet with keyboard avoidance
│       ├── BreathingDot.tsx            # Living status dot with breathing halo animation
│       ├── Button.tsx                  # Tactile button variants (>= 48dp accessible touch target)
│       ├── ConfirmDialog.tsx           # Safety confirmation modal with override support
│       ├── EmptyState.tsx              # Recessed empty timeline / routine state
│       ├── IconPicker.tsx              # 16-appliance vector icon selector grid
│       ├── ScreenContainer.tsx         # Safe-area responsive screen wrapper with pull-to-refresh
│       ├── SectionHeader.tsx           # 22px SemiBold section header with action slot
│       ├── SegmentedControl.tsx        # Tabular segmented selector with count badges
│       ├── SkeletonCard.tsx            # Animated shimmer skeleton during state refresh
│       ├── StatusBanner.tsx            # Contextual alert banner
│       ├── Surface.tsx                 # Theme-aware container (default, elevated, recessed)
│       ├── Switch.tsx                  # 48x48dp accessible animated toggle switch
│       ├── ToastOverlay.tsx            # Top status toast notification (reserved for key events)
│       └── Typography.tsx              # Arabic-first typography component (IBM Plex Sans Arabic)
├── constants/
│   └── defaults.ts                     # Default 4 outlets, categories, icons, sample routines
├── features/
│   ├── activity/
│   │   └── helpers.ts                  # Source filtering & localized date grouping
│   └── dashboard/
│       └── selectors.ts                # Outlet ordering and master summary selectors
├── hooks/
│   ├── useDeviceController.ts          # Mediates UI intents, confirmations, haptics, and store
│   ├── useHaptics.ts                   # Respects user haptic preference (crisp, subtle, off)
│   ├── useReducedMotion.ts             # Respects OS reduced-motion accessibility setting
│   └── useTheme.ts                     # Resolves dark/light/system theme and active accent tokens
├── i18n/
│   └── index.ts                        # Arabic-first (RTL) & English (LTR) localization engine
├── locales/
│   ├── ar/                             # Natural Arabic consumer smart-home translations
│   │   ├── common.json
│   │   ├── dashboard.json
│   │   └── settings.json
│   └── en/                             # Natural English consumer smart-home translations
│       ├── common.json
│       ├── dashboard.json
│       └── settings.json
├── services/
│   ├── credentialStorage.ts            # Isolated credential vault & env config
│   ├── deviceConnectionService.ts      # MQTT 3.1.1 over WSS codec & Backend Bridge WSS service
│   ├── deviceRepository.ts             # Command ACK correlation, timeouts, physical button sync
│   ├── deviceService.interface.ts      # Transport-agnostic IDeviceService contract
│   ├── hardwareDeviceService.ts        # Production IDeviceService backed by DeviceRepository
│   ├── mockDeviceService.ts            # Demo Mode IDeviceService with interactive simulation
│   ├── serviceRegistry.ts              # Runtime transport switcher ('mock' <-> 'hardware')
│   └── storage.ts                      # Cross-platform AsyncStorage + web/memory fallback
├── store/
│   ├── useActivityStore.ts             # Persisted event history separating demo & hardware events
│   ├── useAutomationStore.ts           # Persisted daily routines
│   ├── useDeviceStore.ts               # Outlets, master power, concurrency locks, IoT sync state
│   └── usePreferencesStore.ts          # Language ('ar' default), theme, accent, haptics, profile
├── tests/
│   ├── qaVerification.test.ts          # 8 automated QA, IoT, design system & AR/EN parity suites
│   └── ts-loader.mjs                   # Node 24 TypeScript & JSON loader for instant test runs
├── theme/                              # Design system tokens (8pt spacing, WCAG AA colors, type)
├── types/
│   └── index.ts                        # Strict TypeScript domain & protocol interfaces
└── utils/
    └── format.ts                       # Localized channel codes, human timestamps, label resolver
```

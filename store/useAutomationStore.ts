import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createInitialPreviewAutomations } from '../constants/defaults';
import { persistentStorage } from '../services/storage';
import type { AutomationAction, AutomationRule, Weekday } from '../types';
import { createId } from '../utils/format';

export interface CreatePreviewRuleInput {
  name: string;
  description: string;
  targetType: 'outlet' | 'master';
  targetOutletId?: string;
  action: AutomationAction;
  time: string;
  endTime?: string;
  days: Weekday[];
}

interface AutomationState {
  rules: AutomationRule[];
  toggleRule: (ruleId: string) => void;
  addPreviewRule: (input: CreatePreviewRuleInput) => AutomationRule;
  updatePreviewRule: (
    ruleId: string,
    patch: Partial<CreatePreviewRuleInput>
  ) => void;
  deletePreviewRule: (ruleId: string) => void;
  clearPreviewRules: () => void;
  resetPreviewRules: () => void;
  applyAccountRules: (rules: AutomationRule[]) => void;
}

export const useAutomationStore = create<AutomationState>()(
  persist(
    (set) => ({
      rules: createInitialPreviewAutomations(),

      toggleRule: (ruleId) =>
        set((state) => ({
          rules: state.rules.map((rule) =>
            rule.id === ruleId ? { ...rule, enabled: !rule.enabled } : rule
          ),
        })),

      addPreviewRule: (input) => {
        const created: AutomationRule = {
          id: createId('auto_preview'),
          isPreview: true,
          enabled: true,
          ...input,
        };
        set((state) => ({ rules: [created, ...state.rules] }));
        return created;
      },

      updatePreviewRule: (ruleId, patch) =>
        set((state) => ({
          rules: state.rules.map((rule) =>
            rule.id === ruleId ? { ...rule, ...patch } : rule
          ),
        })),

      deletePreviewRule: (ruleId) =>
        set((state) => ({
          rules: state.rules.filter((rule) => rule.id !== ruleId),
        })),

      clearPreviewRules: () => set({ rules: [] }),

      resetPreviewRules: () =>
        set({ rules: createInitialPreviewAutomations() }),

      applyAccountRules: (rules) =>
        set({
          rules: Array.isArray(rules)
            ? rules.map((r) => ({ ...r, days: [...(r.days ?? [])] }))
            : [],
        }),
    }),
    {
      name: 'smartpower-automation-preview-v1',
      storage: createJSONStorage(() => persistentStorage),
    }
  )
);

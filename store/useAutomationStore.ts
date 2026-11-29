import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createInitialPreviewAutomations } from '../constants/defaults';
import { persistentStorage } from '../services/storage';
import type { AutomationAction, AutomationRule, Weekday } from '../types';
import { createId } from '../utils/format';

export const MAX_AUTOMATION_RULES = 10;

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
  setRuleEnabled: (ruleId: string, enabled: boolean) => void;
  addRule: (input: CreatePreviewRuleInput) => AutomationRule | null;
  addPreviewRule: (input: CreatePreviewRuleInput) => AutomationRule | null;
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
    (set, get) => {
      const insertRule = (
        input: CreatePreviewRuleInput
      ): AutomationRule | null => {
        if (get().rules.length >= MAX_AUTOMATION_RULES) {
          return null;
        }
        const created: AutomationRule = {
          id: createId('auto_preview'),
          isPreview: true,
          enabled: true,
          ...input,
        };
        let added = false;
        set((state) => {
          if (state.rules.length >= MAX_AUTOMATION_RULES) {
            return state;
          }
          added = true;
          return { rules: [created, ...state.rules] };
        });
        return added ? created : null;
      };

      return {
        rules: createInitialPreviewAutomations(),

        toggleRule: (ruleId) =>
          set((state) => ({
            rules: state.rules.map((rule) =>
              rule.id === ruleId ? { ...rule, enabled: !rule.enabled } : rule
            ),
          })),

        setRuleEnabled: (ruleId, enabled) =>
          set((state) => ({
            rules: state.rules.map((rule) =>
              rule.id === ruleId ? { ...rule, enabled } : rule
            ),
          })),

        addRule: insertRule,

        addPreviewRule: insertRule,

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
              ? rules
                  .slice(0, MAX_AUTOMATION_RULES)
                  .map((r) => ({ ...r, days: [...(r.days ?? [])] }))
              : [],
          }),
      };
    },
    {
      name: 'smartpower-automation-preview-v1',
      storage: createJSONStorage(() => persistentStorage),
    }
  )
);

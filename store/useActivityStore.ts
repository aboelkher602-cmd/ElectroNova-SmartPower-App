import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createInitialDemoActivityEvents } from '../constants/defaults';
import { persistentStorage } from '../services/storage';
import type {
  ActivityEvent,
  ActivityEventOutcome,
  ActivityEventSource,
  ActivityEventType,
} from '../types';
import { createId } from '../utils/format';

export interface RecordActivityInput {
  source: ActivityEventSource;
  type: ActivityEventType;
  outcome: ActivityEventOutcome;
  title: string;
  description: string;
  outletId?: string;
  channelNumber?: number;
  timestamp?: string;
}

interface ActivityState {
  events: ActivityEvent[];
  recordEvent: (input: RecordActivityInput) => ActivityEvent;
  clearLogsBySource: (source: 'hardware' | 'demo' | 'all') => void;
  clearDemoEvents: () => void;
  resetDemoEvents: () => void;
}

const MAX_STORED_EVENTS = 150;

export const useActivityStore = create<ActivityState>()(
  persist(
    (set) => ({
      events: createInitialDemoActivityEvents(),

      recordEvent: (input) => {
        const event: ActivityEvent = {
          id: createId(input.source === 'demo' ? 'demo' : 'hw'),
          source: input.source,
          type: input.type,
          outcome: input.outcome,
          title: input.title,
          description: input.description,
          timestamp: input.timestamp ?? new Date().toISOString(),
          outletId: input.outletId,
          channelNumber: input.channelNumber,
        };

        set((state) => ({
          events: [event, ...state.events].slice(0, MAX_STORED_EVENTS),
        }));

        return event;
      },

      clearLogsBySource: (source) =>
        set((state) => ({
          events:
            source === 'all'
              ? []
              : state.events.filter((evt) => evt.source !== source),
        })),

      clearDemoEvents: () =>
        set((state) => ({
          events: state.events.filter((evt) => evt.source !== 'demo'),
        })),

      resetDemoEvents: () =>
        set((state) => {
          const hardwareEvents = state.events.filter(
            (evt) => evt.source === 'hardware'
          );
          return {
            events: [...hardwareEvents, ...createInitialDemoActivityEvents()],
          };
        }),
    }),
    {
      name: 'smartpower-activity-v1',
      storage: createJSONStorage(() => persistentStorage),
    }
  )
);

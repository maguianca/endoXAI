import { create } from 'zustand';
import { persist, subscribeWithSelector } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import api from '../firebaseConfig';

export interface DayData { flow?: string | null; symptoms?: string[] }

interface CycleState {
    currentCycle: any | null;
    cycleHistory: any[] | null;
    flowMap: Record<string, string | null>;
    daysData: Record<string, DayData>;
    cycleLength: number;
    periodDuration: number;
    status: 'idle' | 'loading' | 'success' | 'error';
    lastFetchedAt: number | null;

    
    // Actions
    fetchAll: (uid: string, force?: boolean) => Promise<void>;
    logDay: (uid: string, date: string, data: Partial<DayData>) => Promise<void>;
    logSymptoms: (uid: string, date: string, symptoms: string[]) => Promise<void>;
}

const STALE_MS = 60_000; // 1 minute cache

// Helper functions for mapping
const buildFlowMap = (current: any, history: any[]) => {
    const fm: Record<string, string | null> = {};
    [...history, current].forEach(cycle => {
        if (!cycle) return;
        const days = cycle.days || {};
        Object.entries(days).forEach(([date, info]: [string, any]) => {
            fm[date] = info.flow || null;
        });
        (cycle.periodDays || []).forEach((date: string) => {
            if (!fm[date]) fm[date] = 'medium';
        });
    });
    return fm;
};

const buildDaysData = (current: any, history: any[]) => {
    const dd: Record<string, DayData> = {};
    [...history, current].forEach(cycle => {
        if (!cycle) return;
        const days = cycle.days || {};
        Object.entries(days).forEach(([date, info]: [string, any]) => {
            dd[date] = { ...dd[date], ...info };
        });
    });
    return dd;
};

export const useCycleStore = create<CycleState>()(
    subscribeWithSelector(
        persist(
            immer((set, get) => ({
                currentCycle: null,
                cycleHistory: null,
                flowMap: {},
                daysData: {},
                cycleLength: 28,
                periodDuration: 5,
                status: 'idle',
                lastFetchedAt: null,


                fetchAll: async (uid, force = false) => {
                    const { lastFetchedAt, status } = get();
                    if (status === 'loading') return;
                    
                    // Do not fetch if recently fetched, UNLESS forced
                    if (!force && lastFetchedAt && Date.now() - lastFetchedAt < STALE_MS) return;

                    set(state => { state.status = 'loading'; });
                    try {
                        const [current, historyRes] = await Promise.all([
                            api.getCurrentCycle(uid),
                            api.getCycleHistory(uid),
                        ]);
                        const history = historyRes.cycles || [];
                        
                        set(state => {
                            state.currentCycle = current;
                            state.cycleHistory = history;
                            state.status = 'success';
                            state.lastFetchedAt = Date.now();
                            state.flowMap = buildFlowMap(current, history);
                            state.daysData = buildDaysData(current, history);
                            state.cycleLength = historyRes.avgCycleLength || 28;
                            state.periodDuration = historyRes.avgPeriodDuration || 5;
                        });

                    } catch {
                        set(state => { state.status = 'error'; });
                    }
                },

                logDay: async (uid, date, data) => {
                    set(state => {
                        state.daysData[date] = { ...state.daysData[date], ...data };
                        if (data.flow !== undefined) state.flowMap[date] = data.flow;
                    });
                    await api.logDay(uid, date, data);
                    set(state => { state.lastFetchedAt = null; });
                },

                logSymptoms: async (uid, date, symptoms) => {
                    set(state => {
                        if (!state.daysData[date]) state.daysData[date] = {};
                        state.daysData[date].symptoms = symptoms;
                    });
                    await api.logSymptoms(uid, date, symptoms);
                    set(state => { state.lastFetchedAt = null; });
                },
            })),
            { 
                name: 'endotrack-cycle', 
                partialize: (s) => ({ flowMap: s.flowMap, daysData: s.daysData, cycleLength: s.cycleLength, periodDuration: s.periodDuration }) 
            }
        )
    )
);

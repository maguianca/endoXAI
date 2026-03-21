import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';

interface CycleContextType {
    currentCycle: any;
    cycleHistory: any[];
    flowMap: Record<string, string | null>;
    daysData: Record<string, any>;
    loading: boolean;
    refreshData: () => Promise<void>;
}

const CycleContext = createContext<CycleContextType | undefined>(undefined);

export const CycleProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { uid } = useAuth();
    const [currentCycle, setCurrentCycle] = useState<any>(null);
    const [cycleHistory, setCycleHistory] = useState<any[]>([]);
    const [flowMap, setFlowMap] = useState<Record<string, string | null>>({});
    const [daysData, setDaysData] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(false);

    const refreshData = useCallback(async () => {
        if (!uid) return;
        setLoading(true);
        try {
            const fm: Record<string, string | null> = {};
            const allDays: Record<string, any> = {};

            // 1. Get History
            const historyData = await api.getCycleHistory(uid);
            const history = historyData.cycles || [];
            setCycleHistory(history);

            for (const cycle of history) {
                const days = cycle.days || {};
                for (const [date, dayInfo] of Object.entries(days)) {
                    allDays[date] = dayInfo;
                    fm[date] = (dayInfo as any).flow || null;
                }
                for (const date of cycle.periodDays || []) {
                    if (!fm[date]) fm[date] = 'medium';
                }
            }

            // 2. Get Current Cycle
            const data = await api.getCurrentCycle(uid);
            setCurrentCycle(data);

            if (data.hasCycle) {
                const days = data.days || {};
                for (const [date, dayInfo] of Object.entries(days)) {
                    allDays[date] = dayInfo;
                    fm[date] = (dayInfo as any).flow || null;
                }
                for (const date of data.periodDays || []) {
                    if (!fm[date]) fm[date] = 'medium';
                }
            }

            setDaysData(allDays);
            setFlowMap(fm);
        } catch (err) {
            console.error('CycleContext: Failed to fetch:', err);
        } finally {
            setLoading(false);
        }
    }, [uid]);

    // Initial load
    useEffect(() => {
        if (uid) refreshData();
    }, [uid, refreshData]);

    return (
        <CycleContext.Provider value={{
            currentCycle,
            cycleHistory,
            flowMap,
            daysData,
            loading,
            refreshData
        }}>
            {children}
        </CycleContext.Provider>
    );
};

export const useCycleData = () => {
    const context = useContext(CycleContext);
    if (!context) {
        throw new Error('useCycleData must be used within a CycleProvider');
    }
    return context;
};

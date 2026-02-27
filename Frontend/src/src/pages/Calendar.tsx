import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
    IonPage, IonContent, IonIcon,
    IonInfiniteScroll, IonInfiniteScrollContent,
    useIonViewWillEnter
} from '@ionic/react';
import { closeCircleOutline } from 'ionicons/icons';
import { Preferences } from '@capacitor/preferences';
import { useHistory } from 'react-router-dom';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';
import './Calendar.css';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const MONTH_NAMES = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const FLOW_OPTIONS = [
    { value: 'heavy', label: 'Heavy', color: '#8B1A4A' },
    { value: 'medium', label: 'Medium', color: '#C2476D' },
    { value: 'light', label: 'Light', color: '#E8A0B8' },
    { value: 'spotting', label: 'Spotting', color: '#E8883A' },
];


function getDaysInMonth(year: number, month: number) {
    return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number) {
    const day = new Date(year, month, 1).getDay();
    return day === 0 ? 6 : day - 1;
}

function formatDate(year: number, month: number, day: number) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function todayStr() {
    const t = new Date();
    return formatDate(t.getFullYear(), t.getMonth(), t.getDate());
}


interface DayData {
    flow?: string | null;
    symptoms?: string[];
}

interface MonthGridProps {
    year: number;
    month: number;
    today: Date;
    selectedDate: string | null;
    flowMap: Record<string, string | null>;  // date → flow type
    loggedDates: Set<string>;
    onSelectDate: (date: string) => void;
}

const MonthGrid: React.FC<MonthGridProps> = React.memo(({
    year, month, today, selectedDate,
    flowMap, loggedDates, onSelectDate
}) => {
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const todayS = formatDate(today.getFullYear(), today.getMonth(), today.getDate());

    const cells: React.ReactNode[] = [];

    for (let i = 0; i < firstDay; i++) {
        cells.push(<div key={`empty-${i}`} className="cal-cell cal-cell--empty"></div>);
    }

    for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = formatDate(year, month, d);
        const flow = flowMap[dateStr] || null;
        const isLogged = loggedDates.has(dateStr); // marks days with logged data
        const isToday = dateStr === todayS;
        const isSelected = dateStr === selectedDate;

        let dotClass = 'cal-dot cal-dot--default';
        if (flow === 'heavy') dotClass = 'cal-dot cal-dot--heavy';
        else if (flow === 'medium') dotClass = 'cal-dot cal-dot--medium';
        else if (flow === 'light') dotClass = 'cal-dot cal-dot--light';
        else if (flow === 'spotting') dotClass = 'cal-dot cal-dot--spotting';

        const hasFlow = flow && flow !== 'spotting';

        cells.push(
            <div
                key={`day-${d}`}
                className={`cal-cell${isToday ? ' cal-cell--today' : ''}${isSelected ? ' cal-cell--selected' : ''}${hasFlow ? ' cal-cell--has-period' : ''}${flow === 'spotting' ? ' cal-cell--has-spotting' : ''}${isLogged && !hasFlow && flow !== 'spotting' ? ' cal-cell--logged' : ''}`}
                onClick={() => onSelectDate(dateStr)}
            >
                <span className="cal-number">{d}</span>
                <span className={dotClass}></span>
            </div>
        );
    }

    return (
        <div className="cal-month-block">
            <h3 className="cal-month-title">{MONTH_NAMES[month]} {year}</h3>
            <div className="cal-grid">
                {cells}
            </div>
        </div>
    );
});

const INITIAL_MONTHS = 4;
const LOAD_BATCH = 3;
const LOAD_DELAY = 2500;

const Calendar: React.FC = () => {
    const { uid } = useAuth();
    const history = useHistory();
    const today = useMemo(() => new Date(), []);
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [futureCount, setFutureCount] = useState(INITIAL_MONTHS);
    const [pastCount, setPastCount] = useState(0);
    const [loadingPast, setLoadingPast] = useState(false);
    const [infiniteEnabled, setInfiniteEnabled] = useState(false);
    const contentRef = useRef<HTMLIonContentElement>(null);
    const isLoadingPast = useRef(false);
    const pageReady = useRef(false);
    const [flowMap, setFlowMap] = useState<Record<string, string | null>>({});
    const [loggedDates, setLoggedDates] = useState<Set<string>>(new Set());
    const [daysData, setDaysData] = useState<Record<string, DayData>>({});

    // Log sheet state
    const [showSheet, setShowSheet] = useState(false);
    const [sheetDate, setSheetDate] = useState('');
    const [sheetFlow, setSheetFlow] = useState<string | null>(null);
    const [sheetSaving, setSheetSaving] = useState(false);

    // Load cycle data from backend
    const loadCycleData = useCallback(async () => {
        if (!uid) return;
        try {
            const fm: Record<string, string | null> = {};
            const allDays: Record<string, DayData> = {};

            // ── 1. Load ALL past (closed) cycles from history ──
            try {
                const historyData = await api.getCycleHistory(uid);
                for (const cycle of historyData.cycles || []) {
                    const days = cycle.days || {};
                    for (const [date, dayInfo] of Object.entries(days)) {
                        allDays[date] = dayInfo as DayData;
                        fm[date] = (dayInfo as DayData).flow || null;
                    }
                    // Also mark period days that might not have day entries
                    for (const date of cycle.periodDays || []) {
                        if (!fm[date]) fm[date] = 'medium';
                        if (!allDays[date]) allDays[date] = { flow: 'medium' };
                    }
                }
            } catch (histErr) {
                console.error('Failed to load cycle history:', histErr);
            }

            // ── 2. Load current (open) cycle — overrides history if overlap ──
            const data = await api.getCurrentCycle(uid);
            if (data.hasCycle) {
                const days = data.days || {};
                for (const [date, dayInfo] of Object.entries(days)) {
                    allDays[date] = dayInfo as DayData;
                    fm[date] = (dayInfo as DayData).flow || null;
                }
                // Also mark period days that might not have day entries
                for (const date of data.periodDays || []) {
                    if (!fm[date]) fm[date] = 'medium';
                    if (!allDays[date]) allDays[date] = { flow: 'medium' };
                }
            } else {
                // Fallback: legacy local data
                const { value } = await Preferences.get({ key: 'periodDates' });
                if (value) {
                    const oldDates: string[] = JSON.parse(value);
                    for (const d of oldDates) {
                        fm[d] = 'medium';
                        allDays[d] = { flow: 'medium' };
                    }
                }
            }

            setDaysData(allDays);
            setLoggedDates(new Set(Object.keys(allDays)));
            setFlowMap(fm);
        } catch (err) {
            console.error('Failed to load cycle data:', err);
        }
    }, [uid]);

    useEffect(() => { loadCycleData(); }, [loadCycleData]);

    useIonViewWillEnter(() => {
        pageReady.current = false;
        setFutureCount(INITIAL_MONTHS);
        setPastCount(0);
        setSelectedDate(null);
        setLoadingPast(false);
        setInfiniteEnabled(false);
        isLoadingPast.current = false;
        contentRef.current?.scrollToTop(0);
        loadCycleData();
        setTimeout(() => { pageReady.current = true; }, 800);
    });

    const openSheet = useCallback((date: string) => {
        const existing = daysData[date];
        setSheetDate(date);
        setSheetFlow(existing?.flow || null);
        setShowSheet(true);
    }, [daysData]);

    const handleDateTap = useCallback((date: string) => {
        setSelectedDate(date);
        if (date <= todayStr()) {
            openSheet(date);
        }
    }, [openSheet]);


    const handleSaveLog = useCallback(async () => {
        if (!uid || !sheetDate) return;
        setSheetSaving(true);
        try {
            await api.logDay(uid, sheetDate, {
                flow: sheetFlow,
            });

            // Update local state immediately
            const newDayData: DayData = {
                flow: sheetFlow,
            };
            setDaysData(prev => ({ ...prev, [sheetDate]: newDayData }));
            setLoggedDates(prev => new Set(prev).add(sheetDate));
            setFlowMap(prev => ({ ...prev, [sheetDate]: sheetFlow }));

            setShowSheet(false);
        } catch (err) {
            console.error('Failed to save log:', err);
        } finally {
            setSheetSaving(false);
        }
    }, [uid, sheetDate, sheetFlow]);

    const months = useMemo(() => {
        const result: { year: number; month: number }[] = [];
        for (let offset = -pastCount; offset < 0; offset++) {
            const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
            result.push({ year: d.getFullYear(), month: d.getMonth() });
        }
        for (let offset = 0; offset < futureCount; offset++) {
            const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
            result.push({ year: d.getFullYear(), month: d.getMonth() });
        }
        return result;
    }, [today, futureCount, pastCount]);

    const handleScroll = useCallback(async () => {
        if (!pageReady.current) return;
        const content = contentRef.current;
        if (!content) return;
        const scrollEl = await content.getScrollElement();

        if (!infiniteEnabled && scrollEl.scrollTop > 300) {
            setInfiniteEnabled(true);
        }

        if (isLoadingPast.current) return;
        if (scrollEl.scrollTop < 60) {
            isLoadingPast.current = true;
            setLoadingPast(true);
            const prevScrollHeight = scrollEl.scrollHeight;
            setTimeout(async () => {
                setPastCount(prev => prev + LOAD_BATCH);
                setTimeout(async () => {
                    const newScrollHeight = scrollEl.scrollHeight;
                    const diff = newScrollHeight - prevScrollHeight;
                    scrollEl.scrollTop = scrollEl.scrollTop + diff;
                    setLoadingPast(false);
                    isLoadingPast.current = false;
                }, 80);
            }, LOAD_DELAY);
        }
    }, [infiniteEnabled]);

    const loadMore = useCallback((ev: CustomEvent) => {
        setTimeout(() => {
            setFutureCount(prev => prev + LOAD_BATCH);
            (ev.target as HTMLIonInfiniteScrollElement).complete();
        }, LOAD_DELAY);
    }, []);

    // Format selected date for display
    const formatDisplayDate = (dateStr: string) => {
        const [y, m, d] = dateStr.split('-').map(Number);
        const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'];
        return `${d} ${monthNames[m - 1]} ${y}`;
    };

    return (
        <IonPage>
            <IonContent
                className="cal-background"
                ref={contentRef}
                scrollEvents={true}
                onIonScroll={handleScroll}
            >
                <div className="cal-header">
                    <h1 className="cal-title">Calendar</h1>
                    <button className="cal-today-btn" onClick={() => {
                        const t = todayStr();
                        setSelectedDate(t);
                        openSheet(t);
                    }}>Today</button>
                </div>

                <div className="cal-weekdays-bar">
                    {WEEKDAYS.map(d => (
                        <div key={d} className="cal-weekday">{d}</div>
                    ))}
                </div>

                {loadingPast && (
                    <div className="cal-loading-top">
                        <div className="cal-spinner-ring"></div>
                        <p>Loading...</p>
                    </div>
                )}

                <div className="cal-scroll">
                    {months.map(({ year, month }) => (
                        <MonthGrid
                            key={`${year}-${month}`}
                            year={year}
                            month={month}
                            today={today}
                            selectedDate={selectedDate}
                            flowMap={flowMap}
                            loggedDates={loggedDates}
                            onSelectDate={handleDateTap}
                        />
                    ))}
                </div>

                <IonInfiniteScroll threshold="200px" onIonInfinite={loadMore} disabled={!infiniteEnabled}>
                    <IonInfiniteScrollContent loadingSpinner={undefined}>
                        <div className="cal-infinite-spinner">
                            <div className="cal-spinner-ring"></div>
                            <p>Loading...</p>
                        </div>
                    </IonInfiniteScrollContent>
                </IonInfiniteScroll>

            </IonContent>

            {showSheet && (
                <div className="log-overlay" onClick={() => setShowSheet(false)}>
                    <div className="log-sheet" onClick={e => e.stopPropagation()}>
                        {/* Drag handle */}
                        <div className="log-sheet-handle"></div>

                        {/* Header */}
                        <div className="log-sheet-header">
                            <h2 className="log-sheet-title">{formatDisplayDate(sheetDate)}</h2>
                            <IonIcon
                                icon={closeCircleOutline}
                                className="log-sheet-close"
                                onClick={() => setShowSheet(false)}
                            />
                        </div>

                        <div className="log-sheet-body">
                            {/* ── Flow ── */}
                            <div className="log-section">
                                <p className="log-section-label">Flow</p>
                                <div className="log-flow-row">
                                    {FLOW_OPTIONS.map(opt => (
                                        <button
                                            key={opt.value}
                                            className={`log-flow-btn ${sheetFlow === opt.value ? 'log-flow-btn--active' : ''}`}
                                            style={sheetFlow === opt.value ? { borderColor: opt.color, background: opt.color, color: '#fff' } : {}}
                                            onClick={() => setSheetFlow(sheetFlow === opt.value ? null : opt.value)}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* ── Logged symptoms ── */}
                            <div className="log-section">
                                <p className="log-section-label">Symptoms</p>
                                {(() => {
                                    const syms = daysData[sheetDate]?.symptoms || [];
                                    return syms.length > 0 ? (
                                        <div className="log-symptom-chips">
                                            {syms.map(s => (
                                                <span key={s} className="log-symptom-chip">{s}</span>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="log-no-symptoms">No symptoms logged</p>
                                    );
                                })()}
                                <button
                                    className="log-symptoms-btn"
                                    onClick={() => {
                                        setShowSheet(false);
                                        setTimeout(() => {
                                            history.push(`/log-symptoms?date=${sheetDate}`);
                                        }, 150);
                                    }}
                                >
                                    {(daysData[sheetDate]?.symptoms || []).length > 0 ? 'Edit Symptoms' : 'Log Symptoms'}
                                </button>
                            </div>

                            {/* ── Save ── */}
                            <button
                                className="log-save-btn"
                                onClick={handleSaveLog}
                                disabled={sheetSaving}
                            >
                                {sheetSaving ? 'Saving...' : 'Save'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </IonPage>
    );
};

export default Calendar;

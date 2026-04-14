import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { 
    IonPage, IonHeader, IonContent, IonIcon, 
    IonInfiniteScroll, IonInfiniteScrollContent,
    useIonViewWillEnter 
} from '@ionic/react';
import { 
    arrowBack, timeOutline
} from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { useAuth } from '../useAuth';
import { useCycleStore } from '../store/cycleStore';
import { buildWeekRows } from '../lib/calendarGrid';
import { todayLocalISO, parseISO, getMonthYearLabel } from '../lib/dateUtils';
import './Calendar.css';

// Cele mai comune simptome pentru logare rapidă
const QUICK_SYMPTOMS = [
    'Painful cramps during period',
    'Bloating',
    'Fatigue / Chronic fatigue',
    'Pelvic pain',
    'Abdominal pain / pressure',
    'Mood swings'
];

interface MonthGridProps {
    year: number;
    month: number;
    selectedDate: string | null;
    onSelectDate: (date: string) => void;
}

const MonthGrid: React.FC<MonthGridProps> = ({ year, month, selectedDate, onSelectDate }) => {
    const today = todayLocalISO();
    const flowMapValue = useCycleStore(s => s.flowMap);
    const daysDataValue = useCycleStore(s => s.daysData);
    const loggedDatesSet = useMemo(() => new Set(Object.keys(daysDataValue)), [daysDataValue]);

    const rows = useMemo(() => 
        buildWeekRows(year, month, today, flowMapValue, loggedDatesSet),
    [year, month, today, flowMapValue, loggedDatesSet]);

    return (
        <div className="cal-grid">
            {rows.map((row, rIdx) => (
                <React.Fragment key={rIdx}>
                    {row.map((cell, cIdx) => {
                        if (!cell) return <div key={`empty-${rIdx}-${cIdx}`} className="cal-cell cal-cell--empty" />;
                        
                        const isSelected = cell.dateStr === selectedDate;
                        const dayData = daysDataValue[cell.dateStr];
                        
                        // Aureola galbenă pe inel strict DOAR dacă a notat simptome fizice extra!
                        const hasSymptoms = dayData && Array.isArray(dayData.symptoms) && dayData.symptoms.length > 0;
                        const flowLevel = cell.flow; // 'heavy', 'medium', 'light' or null
                        

                        return (
                            <div 
                                key={cell.dateStr} 
                                className={`cal-cell 
                                    ${cell.isToday ? 'cal-cell--today' : ''} 
                                    ${isSelected ? 'cal-cell--selected' : ''} 
                                    ${flowLevel ? `cal-cell--flow-${flowLevel}` : ''}
                                    ${hasSymptoms ? 'cal-cell--has-symptoms' : ''}
                                `}
                                onClick={() => onSelectDate(cell.dateStr)}
                            >
                                <div className="cal-number-wrapper">
                                    <span className="cal-number">{cell.day}</span>
                                </div>
                            </div>
                        );
                    })}
                </React.Fragment>
            ))}
        </div>
    );
};

const Calendar: React.FC = () => {
    const { uid } = useAuth();
    const history = useHistory();
    const [months, setMonths] = useState<any[]>([]);
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [showSheet, setShowSheet] = useState(false);
    const [sheetDate, setSheetDate] = useState('');
    const [sheetFlow, setSheetFlow] = useState<string | null>(null);
    const [sheetSymptoms, setSheetSymptoms] = useState<string[]>([]);
    const [sheetSaving, setSheetSaving] = useState(false);
    const [scrollLoading, setScrollLoading] = useState(false);

    const contentRef = useRef<HTMLIonContentElement>(null);
    const currentMonthSectionRef = useRef<HTMLDivElement>(null);

    const fetchAll = useCycleStore(s => s.fetchAll);
    const logDay = useCycleStore(s => s.logDay);
    const daysData = useCycleStore(s => s.daysData);
    const flowMap = useCycleStore(s => s.flowMap);
    const currentCycle = useCycleStore(s => s.currentCycle);

    const currentCycleDay = currentCycle?.currentCycleDay || 0;
    const effectiveAvg = currentCycle?.avgCycleLength || 28;
    const daysUntilNext = Math.max(effectiveAvg - currentCycleDay, 0);

    const nextDateObj = new Date();
    nextDateObj.setDate(nextDateObj.getDate() + daysUntilNext);
    // Format required: "April 19"
    const formattedNextDate = nextDateObj.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

    useEffect(() => {
        if (uid) fetchAll(uid);
    }, [uid, fetchAll]);

    useIonViewWillEnter(() => {
        if (uid) fetchAll(uid);
        setSelectedDate(null);

        const todayStr = todayLocalISO();
        const { year, month } = parseISO(todayStr);

        // Luna trecută
        const prevMonth = month === 0 ? 11 : month - 1;
        const prevYear  = month === 0 ? year - 1 : year;

        // Luna viitoare
        const nextMonth = month === 11 ? 0 : month + 1;
        const nextYear  = month === 11 ? year + 1 : year;

        setMonths([
            { year: prevYear, month: prevMonth },
            { year, month, isCurrent: true },
            { year: nextYear, month: nextMonth }
        ]);

        setTimeout(() => {
            if (currentMonthSectionRef.current) {
                currentMonthSectionRef.current.scrollIntoView({ behavior: 'auto', block: 'start' });
            }
        }, 150);
    });

    const handleDateTap = useCallback((date: string) => {
        setSelectedDate(date);
        setSheetDate(date);
        setSheetFlow(flowMap[date] || null);
        setSheetSymptoms(daysData[date]?.symptoms || []);
        setShowSheet(true);
    }, [flowMap, daysData]);

    const toggleSheetSymptom = (sym: string) => {
        setSheetSymptoms(prev => 
            prev.includes(sym) ? prev.filter(s => s !== sym) : [...prev, sym]
        );
    };

    const handleSaveLogFull = async () => {
        if (!uid || !sheetDate) return;
        setSheetSaving(true);
        try {
            await logDay(uid, sheetDate, { 
                flow: sheetFlow,
                symptoms: sheetSymptoms
            });
            // Forțăm interfața să aducă realitatea ștergerii din Python pentru a tăia aureola logic!
            await fetchAll(uid, true); 
            setShowSheet(false);
        } catch (err) {
            console.error('Save log error:', err);
        } finally {
            setSheetSaving(false);
        }
    };

    const loadMorePast = async (ev: any) => {
        if (scrollLoading) {
            ev.target.complete();
            return;
        }
        
        const target = ev.target;
        const scrollEl = await contentRef.current?.getScrollElement();
        const oldHeight = scrollEl?.scrollHeight || 0;
        
        setScrollLoading(true);

        setMonths(prev => {
            const first = prev[0];
            let nm = first.month;
            let ny = first.year;

            const prepends = [];
            // Încarcă 6 luni pentru stabilitate (mai mult spațiu de scroll în spate)
            for (let i = 0; i < 6; i++) {
                nm--;
                if (nm < 0) { nm = 11; ny--; }
                prepends.unshift({ year: ny, month: nm });
            }
            
            return [...prepends, ...prev];
        });

        // Lasam React sa o picteze si impingem scrollbar-ul pentru a intrerupe bucla infinita de tragere
        // 50ms (sau chiar mai putin) este de ajuns pentru a preveni "fuga" scroll-ului
        setTimeout(() => {
            if (scrollEl) {
                const newHeight = scrollEl.scrollHeight;
                const diff = newHeight - oldHeight;
                scrollEl.scrollTop += diff;
            }
            target.complete();
            setScrollLoading(false);
        }, 100);
    };

    const loadMoreFuture = (ev: any) => {
        const target = ev.target;
        setMonths(prev => {
            const last = prev[prev.length - 1];
            let nm = last.month;
            let ny = last.year;
            const appends = [];
            // Incarcam inainte tot 3 cate 3 pentru randare curata
            for (let i = 0; i < 3; i++) {
                nm++;
                if (nm > 11) { nm = 0; ny++; }
                appends.push({ year: ny, month: nm });
            }
            return [...prev, ...appends];
        });
        setTimeout(() => target.complete(), 200);
    };

    return (
        <IonPage>
            <IonHeader className="ion-no-border">
                <header className="endo-header calendar-special-header">
                    <div className="header-top-row">
                        <button className="cal-fab-btn" onClick={() => history.goBack()}>
                            <IonIcon icon={arrowBack} />
                        </button>
                        <div className="title-stack">
                            <h1>Calendar</h1>
                        </div>
                        <button className="cal-today-btn" onClick={() => {
                            const todayStr = todayLocalISO();
                            handleDateTap(todayStr);
                        }}>Today</button>
                    </div>
                </header>

                <div className="cal-weekdays-bar glass-bar">
                    {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                        <span key={i} className="cal-weekday">{d}</span>
                    ))}
                </div>

                <div className="calendar-prediction-card">
                    <div className="cal-prediction-icon">
                        <IonIcon icon={timeOutline} />
                    </div>
                    <div className="cal-prediction-content">
                        <span className="cal-prediction-label">Next predicted period</span>
                        <strong className="cal-prediction-value">{formattedNextDate} &middot; in {daysUntilNext} days</strong>
                    </div>
                </div>
            </IonHeader>

            <IonContent className="endo-page-content" scrollY={true} ref={contentRef}>

                <div className="cal-scroll-area">
                    <IonInfiniteScroll 
                        position="top" 
                        threshold="150px" 
                        onIonInfinite={loadMorePast}
                    >
                        <IonInfiniteScrollContent loadingSpinner="bubbles" loadingText="Loading past months..." />
                    </IonInfiniteScroll>
                    
                    {months.map((m) => (
                        <div 
                            key={`${m.year}-${m.month}`} 
                            className="endo-card month-block-card"
                            ref={m.isCurrent ? currentMonthSectionRef : null}
                        >
                            <h3 className="cal-month-title">{getMonthYearLabel(m.year, m.month)}</h3>
                            <MonthGrid 
                                year={m.year} 
                                month={m.month} 
                                selectedDate={selectedDate} 
                                onSelectDate={handleDateTap}
                            />
                        </div>
                    ))}

                    <IonInfiniteScroll position="bottom" threshold="100px" onIonInfinite={loadMoreFuture}>
                        <IonInfiniteScrollContent loadingSpinner="bubbles" loadingText="Loading future..." />
                    </IonInfiniteScroll>
                </div>

                {/* ── Log Sheet MOVED TO ROOT FOR Z-INDEX FIX ── */}
            </IonContent>

            {showSheet && (
                <div className="log-overlay" onClick={() => setShowSheet(false)}>
                    <div className="log-sheet" onClick={(e) => e.stopPropagation()}>
                        <div className="log-sheet-handle" />
                        <div className="log-sheet-header">
                            <h2 className="log-sheet-title">{sheetDate}</h2>
                            <div className="log-sheet-close" onClick={() => setShowSheet(false)}>×</div>
                        </div>

                        <div className="log-sheet-body">
                            {/* Fluxul Menstrual */}
                            <div className="log-section">
                                <p className="log-section-label">Blood Flow</p>
                                <div className="log-flow-row">
                                    {['none', 'light', 'medium', 'heavy'].map(f => {
                                        const isActive = (f === 'none' && sheetFlow === null) || sheetFlow === f;
                                        return (
                                            <div 
                                                key={f} 
                                                className={`log-flow-btn ${isActive ? 'log-flow-btn--active' : ''}`}
                                                onClick={() => setSheetFlow(f === 'none' ? null : f)}
                                            >
                                                <span className="capitalize">{f}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Simptome Rapide (Toggleable Chips!) */}
                            <div className="log-section">
                                <p className="log-section-label">Quick Symptoms</p>
                                <div className="log-symptom-chips">
                                    {QUICK_SYMPTOMS.map(s => (
                                        <span 
                                            key={s} 
                                            className={`log-symptom-chip ${sheetSymptoms.includes(s) ? 'log-symptom-chip--active' : ''}`}
                                            onClick={() => toggleSheetSymptom(s)}
                                        >
                                            {s}
                                        </span>
                                    ))}
                                </div>
                                <button 
                                    className="log-symptoms-btn"
                                    onClick={() => {
                                        setShowSheet(false);
                                        setTimeout(() => history.push(`/log-symptoms?date=${sheetDate}`), 100);
                                    }}
                                >
                                    More Details...
                                </button>
                            </div>

                            <button 
                                className="log-save-btn endo-btn-primary" 
                                onClick={handleSaveLogFull}
                                disabled={sheetSaving}
                            >
                                {sheetSaving ? 'Saving...' : 'Save Log'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </IonPage>
    );
};

export default Calendar;

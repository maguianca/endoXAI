import React, { useState, useMemo, useEffect } from 'react';
import { IonPage, IonContent, IonIcon, useIonViewWillEnter } from '@ionic/react';
import { chevronBackOutline, chevronForwardOutline, timeOutline, addOutline, waterOutline } from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { useAuth } from '../useAuth';
import { useCycleStore } from '../store/cycleStore';
import { todayLocalISO, parseISO } from '../lib/dateUtils';
import './Calendar.css';

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const CalendarView: React.FC = () => {
    const history = useHistory();
    const { uid } = useAuth();
    
    // Global state
    const fetchAll = useCycleStore(s => s.fetchAll);
    const flowMap = useCycleStore(s => s.flowMap);
    const daysData = useCycleStore(s => s.daysData);
    const currentCycle = useCycleStore(s => s.currentCycle);

    // Initial Date
    const todayStr = navigator.language ? new Date().toLocaleDateString('en-CA') : todayLocalISO();
    const parsedToday = parseISO(todayStr) || { year: new Date().getFullYear(), month: new Date().getMonth() };

    const [currentYear, setCurrentYear] = useState(parsedToday.year);
    const [currentMonth, setCurrentMonth] = useState(parsedToday.month);
    const [selectedDateStr, setSelectedDateStr] = useState(todayStr);

    useIonViewWillEnter(() => {
        if (uid) fetchAll(uid);
    });

    useEffect(() => {
        if (uid) fetchAll(uid);
    }, [uid, fetchAll]);

    // Next Prediction logic
    const currentCycleDay = currentCycle?.currentCycleDay || 0;
    const effectiveAvg = currentCycle?.avgCycleLength || 28;
    const daysUntilNextStart = Math.max(effectiveAvg - currentCycleDay, 0);

    // Build predicted string dates
    const predictedSet = useMemo(() => {
        const pSet = new Set<string>();
        const nextDateObj = new Date();
        nextDateObj.setDate(nextDateObj.getDate() + daysUntilNextStart);
        
        for(let i=0; i<5; i++) {
            const d = new Date(nextDateObj);
            d.setDate(d.getDate() + i);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
            pSet.add(iso);
        }
        return pSet;
    }, [daysUntilNextStart]);

    // Format for Next period card
    const nextDateObjForCard = new Date();
    nextDateObjForCard.setDate(nextDateObjForCard.getDate() + daysUntilNextStart);
    const formattedNextDate = nextDateObjForCard.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

    // Grid Builder
    const getDaysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
    
    // JS Date day is 0=Sun, 1=Mon ... 6=Sat. 
    // We want Mo=0, Tu=1 ... Su=6
    const getFirstDayOffset = (y: number, m: number) => {
        let wd = new Date(y, m, 1).getDay();
        return wd === 0 ? 6 : wd - 1;
    };

    const daysInCurrentMonth = getDaysInMonth(currentYear, currentMonth);
    const firstDayOffset = getFirstDayOffset(currentYear, currentMonth);
    const prevMonthDays = getDaysInMonth(currentMonth === 0 ? currentYear - 1 : currentYear, currentMonth === 0 ? 11 : currentMonth - 1);

    const handlePrevMonth = () => {
        if (currentMonth === 0) {
            setCurrentMonth(11);
            setCurrentYear(prev => prev - 1);
        } else {
            setCurrentMonth(prev => prev - 1);
        }
    };

    const handleNextMonth = () => {
        if (currentMonth === 11) {
            setCurrentMonth(0);
            setCurrentYear(prev => prev + 1);
        } else {
            setCurrentMonth(prev => prev + 1);
        }
    };

    const buildGrid = () => {
        const grid = [];
        let rIdx = 0;
        let cIdx = 0;
        let cells = [];

        // Prev month padding
        for (let i = 0; i < firstDayOffset; i++) {
            const dt = prevMonthDays - firstDayOffset + 1 + i;
            cells.push({ type: 'pad', day: dt });
            cIdx++;
        }

        // Current month
        for (let d = 1; d <= daysInCurrentMonth; d++) {
            const iso = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            cells.push({ type: 'day', day: d, iso });
            cIdx++;
            if (cIdx === 7) {
                grid.push(cells);
                cells = [];
                cIdx = 0;
            }
        }

        // Next month padding
        if (cIdx > 0 || grid.length < 6) {
            let nextD = 1;
            while (cIdx < 7) {
                cells.push({ type: 'pad', day: nextD++ });
                cIdx++;
            }
            grid.push(cells);
        }

        return grid;
    };

    const grid = buildGrid();

    // Selected Date data
    const selFlow = flowMap[selectedDateStr] || null;
    const selSymptoms = daysData[selectedDateStr]?.symptoms || [];
    const hasLogToday = !!selFlow || selSymptoms.length > 0;
    
    // Formatting the selected date line 
    // e.g. "TUESDAY, APRIL 14, 2026"
    const parsedSel = new Date(selectedDateStr);
    const selDateText = parsedSel.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase();

    return (
        <IonPage className="cal-premium-page">
            <IonContent className="cal-premium-content" scrollY={true}>
                <div className="cal-container">
                    
                    {/* Header Controls */}
                    <div className="cal-topbar">
                        <h1 className="cal-title">Calendar</h1>
                        <div className="cal-month-nav">
                            <button className="cal-nav-btn" onClick={handlePrevMonth}>
                                <IonIcon icon={chevronBackOutline} />
                            </button>
                            <span className="cal-month-label">{MONTH_NAMES[currentMonth]} {currentYear}</span>
                            <button className="cal-nav-btn" onClick={handleNextMonth}>
                                <IonIcon icon={chevronForwardOutline} />
                            </button>
                        </div>
                    </div>

                    {/* Grid Header */}
                    <div className="cal-grid-header">
                        {WEEKDAYS.map(w => <div key={w} className="cal-week-name">{w}</div>)}
                    </div>

                    {/* Calendar Grid */}
                    <div className="cal-premium-grid">
                        {grid.map((row, rIdx) => (
                            <div key={rIdx} className="cal-premium-row">
                                {row.map((cell, cIdx) => {
                                    if (cell.type === 'pad') {
                                        return <div key={cIdx} className="cal-date-cell cal-date-pad">{cell.day}</div>;
                                    }

                                    const iso = cell.iso!;
                                    const isToday = iso === todayStr;
                                    const isSelected = iso === selectedDateStr;
                                    const isPredicted = predictedSet.has(iso);
                                    const isPeriod = !!flowMap[iso];
                                    const hasSymp = (daysData[iso]?.symptoms || []).length > 0;

                                    let bgClasses = [];
                                    if (isSelected && !isToday) bgClasses.push('state-selected');
                                    if (isToday) bgClasses.push('state-today');
                                    else if (isPeriod && !isPredicted) bgClasses.push('state-period');
                                    else if (isPredicted && !isPeriod) bgClasses.push('state-predicted');

                                    return (
                                        <div 
                                            key={iso} 
                                            className="cal-date-cell"
                                            onClick={() => setSelectedDateStr(iso)}
                                        >
                                            <div className={`cal-date-circle ${bgClasses.join(' ')}`}>
                                                {cell.day}
                                            </div>
                                            {hasSymp && !isToday && <div className="cal-symp-dot"></div>}
                                            {hasSymp && isToday && <div className="cal-symp-dot-white"></div>}
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                    </div>

                    {/* Legend */}
                    <div className="cal-legend">
                        <div className="cal-leg-item"><span className="cal-leg-box leg-today"></span> Today</div>
                        <div className="cal-leg-item"><span className="cal-leg-box leg-period"></span> Period</div>
                        <div className="cal-leg-item"><span className="cal-leg-box leg-logged"></span> Logged</div>
                        <div className="cal-leg-item"><span className="cal-leg-box leg-predicted"></span> Predicted</div>
                    </div>

                    {/* Action Card */}
                    <div className="cal-action-card">
                        <div className="ac-top">
                            <span className="ac-date">{selDateText}</span>
                            <button className="ac-btn" onClick={() => history.push(`/log-symptoms?date=${selectedDateStr}`)}>
                                <IonIcon icon={addOutline} /> Log symptoms
                            </button>
                        </div>
                        <div className="ac-bottom">
                            {!hasLogToday ? (
                                <span className="ac-empty-text">No symptoms or flow logged today.</span>
                            ) : (
                                <div className="ac-tags-container">
                                    {selFlow && (
                                        <div className="ac-tag ac-tag-flow">
                                            <IonIcon icon={waterOutline} /> {selFlow} flow
                                        </div>
                                    )}
                                    {selSymptoms.map((symp: string) => (
                                        <div key={symp} className="ac-tag ac-tag-symp">
                                            {symp}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Prediction Card */}
                    <div className="cal-prediction-card">
                        <div className="cal-prediction-icon">
                            <IonIcon icon={timeOutline} />
                        </div>
                        <div className="cal-prediction-content">
                            <span className="cal-prediction-label">Next predicted period</span>
                            <strong className="cal-prediction-value">{formattedNextDate} &middot; in {daysUntilNextStart} days</strong>
                        </div>
                    </div>

                </div>
            </IonContent>
        </IonPage>
    );
};

export default CalendarView;

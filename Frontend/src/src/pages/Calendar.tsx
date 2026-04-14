import React, { useState, useMemo, useEffect } from 'react';
import { 
    IonPage, IonContent, IonIcon, 
    useIonViewWillEnter 
} from '@ionic/react';
import { useHistory } from 'react-router-dom';

import { 
    chevronBackOutline, 
    chevronForwardOutline,
    timeOutline,
    waterOutline,
    addOutline
} from 'ionicons/icons';

import { useAuth } from '../useAuth';
import { useCycleStore } from '../store/cycleStore';
import { buildMonthDays } from '../lib/calendarGrid'; // Using new grid builder
import { todayLocalISO, formatFullDate, getMonthYearLabel } from '../lib/dateUtils';
import './Calendar.css';

const Calendar: React.FC = () => {
    const { uid } = useAuth();
    const history = useHistory();

    const [viewDate, setViewDate] = useState(new Date()); // Controls visibility of month
    const [selectedDate, setSelectedDate] = useState<string>(todayLocalISO());
    
    const fetchAll = useCycleStore(s => s.fetchAll);
    const daysData = useCycleStore(s => s.daysData);
    const flowMap = useCycleStore(s => s.flowMap);
    const cycleLength = useCycleStore(s => s.cycleLength) || 28;

    useEffect(() => {
        if (uid) fetchAll(uid);
    }, [uid, fetchAll]);

    useIonViewWillEnter(() => {
        if (uid) fetchAll(uid);
    });

    // ── Generate Grid ──
    const monthDays = useMemo(() => {
        const year = viewDate.getFullYear();
        const month = viewDate.getMonth();
        return buildMonthDays(year, month);
    }, [viewDate]);

    const handlePrevMonth = () => {
        setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1));
    };

    const handleNextMonth = () => {
        setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1));
    };

    // ── Data for selected day ──
    const selectedDayData = daysData[selectedDate] || {};
    const selectedFlow = flowMap[selectedDate];

    // ── Prediction logic (Basic) ──
    const lastPeriodStart = useMemo(() => {
        const sorted = Object.keys(flowMap).sort().reverse();
        return sorted.find(d => flowMap[d]);
    }, [flowMap]);

    const nextPredictedDay = useMemo(() => {
        if (!lastPeriodStart) return null;
        const d = new Date(lastPeriodStart);
        d.setDate(d.getDate() + cycleLength);
        return d.toISOString().split('T')[0];
    }, [lastPeriodStart, cycleLength]);

    const diffDays = useMemo(() => {
        if (!nextPredictedDay) return 0;
        const today = new Date(todayLocalISO());
        const pred = new Date(nextPredictedDay);
        return Math.floor((pred.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    }, [nextPredictedDay]);

    return (
        <IonPage>
            <div className="calendar-header">
                <div className="cal-header-top">
                    <h1>Calendar</h1>
                    <div className="cal-nav">
                        <button className="cal-nav-btn" onClick={handlePrevMonth}>
                            <IonIcon icon={chevronBackOutline} />
                        </button>
                        <span className="cal-month-label">
                            {getMonthYearLabel(viewDate.getFullYear(), viewDate.getMonth())}
                        </span>
                        <button className="cal-nav-btn" onClick={handleNextMonth}>
                            <IonIcon icon={chevronForwardOutline} />
                        </button>
                    </div>
                </div>

                <div className="cal-weekdays">
                    {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => (
                        <span key={d} className="cal-weekday">{d}</span>
                    ))}
                </div>
            </div>

            <IonContent className="endo-background" scrollY={true}>
                <div className="cal-scroll-area">
                    
                    {/* ── Grid ── */}
                    <div className="cal-grid">
                        {monthDays.map((day, idx) => {
                            const dateStr = day.dateStr;
                            const isSelected = selectedDate === dateStr;
                            const isToday = todayLocalISO() === dateStr;
                            const hasFlow = !!flowMap[dateStr];
                            const hasSymptoms = !!(daysData[dateStr]?.symptoms?.length);
                            const isPredicted = nextPredictedDay && dateStr >= nextPredictedDay && dateStr < new Date(new Date(nextPredictedDay).setDate(new Date(nextPredictedDay).getDate()+5)).toISOString().split('T')[0];

                            return (
                                <div 
                                    key={idx} 
                                    className={`cal-cell 
                                        ${day.isOutside ? 'cal-cell--outside' : ''}
                                        ${isSelected ? 'cal-cell--selected' : ''}
                                        ${isToday ? 'cal-cell--today' : ''}
                                        ${hasFlow ? 'cal-cell--period' : ''}
                                        ${isPredicted ? 'cal-cell--predicted' : ''}
                                    `}
                                    onClick={() => setSelectedDate(dateStr)}
                                >
                                    <div className="cal-cell-inner">
                                        {day.day}
                                        {(hasSymptoms || hasFlow) && <span className="cal-dot" />}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* ── Legend ── */}
                    <div className="cal-legend">
                        <div className="legend-item">
                            <span className="legend-box legend-box--today" />
                            Today
                        </div>
                        <div className="legend-item">
                            <span className="legend-box legend-box--period" />
                            Period
                        </div>
                        <div className="legend-item">
                            <span className="legend-box legend-box--logged" />
                            Logged
                        </div>
                        <div className="legend-item">
                            <span className="legend-box legend-box--predicted" />
                            Predicted
                        </div>
                    </div>

                    {/* ── Day Details Card ── */}
                    <div className="cal-details-card">
                        <div className="cal-details-header">
                            <p className="cal-details-date">{formatFullDate(selectedDate)}</p>
                            {selectedDate <= todayLocalISO() && (
                                <button 
                                    className="cal-quick-log-btn"
                                    onClick={() => history.push(`/log-symptoms?date=${selectedDate}`)}
                                >
                                    <IonIcon icon={addOutline} />
                                    <span>Log symptoms</span>
                                </button>
                            )}

                        </div>

                        <div className="cal-chips">
                            {selectedFlow && (
                                <div className="cal-chip cal-chip--flow">
                                    <IonIcon icon={waterOutline} className="cal-chip-icon" />
                                    {selectedFlow.toUpperCase()} FLOW
                                </div>
                            )}
                            {selectedDayData.symptoms?.map((s: string) => (
                                <div key={s} className="cal-chip">{s}</div>
                            ))}
                            {!selectedFlow && (!selectedDayData.symptoms || selectedDayData.symptoms.length === 0) && (
                                <p style={{ margin: 0, fontSize: '0.85rem', color: '#B8A8B0', fontStyle: 'italic' }}>
                                    No symptoms or flow logged today.
                                </p>
                            )}
                        </div>
                    </div>

                    {/* ── Prediction Card ── */}
                    {nextPredictedDay && (
                        <div className="cal-prediction-card">
                            <div className="cal-prediction-icon">
                                <IonIcon icon={timeOutline} />
                            </div>
                            <div className="cal-prediction-info">
                                <p className="cal-prediction-label">Next predicted period</p>
                                <p className="cal-prediction-text">
                                    {getMonthYearLabel(new Date(nextPredictedDay).getFullYear(), new Date(nextPredictedDay).getMonth()).split(' ')[0]} {new Date(nextPredictedDay).getDate()} 
                                    <span className="cal-prediction-days"> · in {diffDays} days</span>
                                </p>
                            </div>
                        </div>
                    )}

                </div>
            </IonContent>
        </IonPage>
    );
};

export default Calendar;

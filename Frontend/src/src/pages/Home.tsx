import React, { useMemo, useEffect } from 'react';
import {
    IonPage, IonContent, IonIcon,
    useIonViewWillEnter
} from '@ionic/react';
import { calendarOutline, addOutline } from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { useAuth } from '../useAuth';
import { useCycleStore } from '../store/cycleStore';
import './Home.css';

const WEEKDAY_SHORT = ['SU', 'M', 'T', 'W', 'T', 'F', 'SA'];

const PHASE_DATA: Record<string, { label: string, color: string }> = {
    'Menstrual Phase': { label: 'Menstrual Phase', color: '#C35A79' },
    'Follicular Phase': { label: 'Follicular Phase', color: '#D4A017' },
    'Ovulation Phase': { label: 'Ovulation Phase', color: '#E8A0BF' },
    'Luteal Phase': { label: 'Luteal Phase', color: '#7B61FF' },
    'Late Luteal': { label: 'Late Luteal', color: '#2D1B69' },
    'Tracking': { label: 'Tracking', color: '#B8A8B0' }
};

const getCyclePhase = (cycleDay: number, avgLength: number): string => {
    if (cycleDay <= 0) return 'Tracking';

    // 🩸 Menstrual: Day 1 to 5 (standard)
    if (cycleDay <= 5) return 'Menstrual Phase';

    // 🍳 Ovulation is usually approx 14 days BEFORE the next period
    const ovulationDay = Math.max(6, avgLength - 14);

    // 🌱 Follicular: From end of period until before ovulation
    if (cycleDay < ovulationDay - 1) return 'Follicular Phase';

    // ✨ Ovulation Window: 3 days centered on ovulationDay
    if (cycleDay <= ovulationDay + 1) return 'Ovulation Phase';

    // 🍂 Luteal: From after ovulation until end of cycle
    if (cycleDay <= avgLength) return 'Luteal Phase';

    return 'Late Luteal';
};



/**
 * Generate 7 days for the week strip, centered on today.
 */
const generateWeekDays = () => {
    const today = new Date();
    const days = [];
    // Start from 3 days before today
    for (let i = -3; i <= 3; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() + i);
        days.push({
            letter: WEEKDAY_SHORT[d.getDay()],
            date: d.getDate(),
            isToday: i === 0,
            fullDate: d.toISOString().split('T')[0],
        });
    }
    return days;
};

const Home: React.FC = () => {
    const { uid, name } = useAuth();
    const history = useHistory();
    const userName = name || 'User';

    const currentCycle = useCycleStore(s => s.currentCycle);
    const daysData = useCycleStore(s => s.daysData);
    const flowMap = useCycleStore(s => s.flowMap);
    const fetchAll = useCycleStore(s => s.fetchAll);

    useEffect(() => { if (uid) fetchAll(uid); }, [uid, fetchAll]);
    useIonViewWillEnter(() => { if (uid) fetchAll(uid); });

    const storeAvgCycle = useCycleStore(s => s.cycleLength);
    const storeAvgPeriod = useCycleStore(s => s.periodDuration);
    
    const currentCycleDay = currentCycle?.currentCycleDay || 0;
    const avgCycleLength = Math.round(storeAvgCycle || 28);
    const avgPeriodDuration = Math.round(storeAvgPeriod || 5);
    
    const phaseName = getCyclePhase(currentCycleDay, avgCycleLength);
    const weekDays = useMemo(() => generateWeekDays(), []);

    // Calculate days to next period (Standardized with Insights)
    const daysToNextPeriod = Math.round(Math.max(0, (storeAvgCycle || 28) - currentCycleDay));




    const navigateToCalendar = () => history.push('/calendar');
    const navigateToLog = () => history.push('/log-symptoms');

    return (
        <IonPage>
            <IonContent className="home-page-bg" scrollY={true}>
                {/* ── Header ── */}
                <div className="home-header">
                    <div className="home-greeting">
                        <p className="home-hello">Hello,</p>
                        <h1 className="home-name">
                            {userName}
                            <span className="home-name-sparkle">✨</span>
                        </h1>
                    </div>
                    <div className="home-cal-btn" onClick={navigateToCalendar}>
                        <IonIcon icon={calendarOutline} />
                    </div>
                </div>

                {/* ── Hero Card — Phase + Day Counter ── */}
                <div className="home-hero-card">
                    <div className="home-hero-flex" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div className="home-hero-info">
                            <div className="home-phase-badge">
                                <span className="home-phase-badge-dot" style={{ backgroundColor: PHASE_DATA[phaseName]?.color }} />
                                <span className="home-phase-badge-text">{phaseName}</span>
                            </div>
                            <p className="home-hero-since">SINCE LAST PERIOD</p>


                            <div className="home-hero-day-row">
                                <span className="home-hero-day-label">Day</span>
                                <span className="home-hero-day-num">{currentCycleDay}</span>
                            </div>
                        </div>

                        {/* 📅 Circle Progress Ring */}
                        <div className="home-hero-progress">
                            <svg width="80" height="80" viewBox="0 0 80 80" className="home-hero-svg">
                                <circle
                                    className="home-hero-svg-bg"
                                    cx="40" cy="40" r="34"
                                    fill="none"
                                    stroke="rgba(255, 255, 255, 0.1)"
                                    strokeWidth="6"
                                />
                                <circle
                                    className="home-hero-svg-fill"
                                    cx="40" cy="40" r="34"
                                    fill="none"
                                    stroke="#D4A017"
                                    strokeWidth="6"
                                    strokeLinecap="round"
                                    style={{
                                        strokeDasharray: '213.6',
                                        strokeDashoffset: (213.6 - (213.6 * Math.min(currentCycleDay / (avgCycleLength || 28), 1))).toString(),
                                        transition: 'stroke-dashoffset 0.8s ease'
                                    }}
                                />
                                <text x="50%" y="50%" textAnchor="middle" dy=".3em" fontSize="1.8rem" fontWeight="700" fill="#FFF8F0" fontFamily="Playfair Display">
                                    {currentCycleDay}
                                </text>
                            </svg>
                        </div>
                    </div>
                </div>


                {/* ── Week Strip ── */}
                <div className="home-week-section">
                    <p className="home-week-title">This week</p>
                    <div className="home-week-strip">
                        {weekDays.map((day, idx) => {
                            const hasPeriod = !!flowMap[day.fullDate];
                            const hasSymptoms = !!(daysData[day.fullDate]?.symptoms?.length);
                            return (
                                <div
                                    key={idx}
                                    className={`home-week-day ${day.isToday ? 'home-week-day--today' : ''}`}
                                    onClick={navigateToCalendar}
                                >
                                    <span className="home-week-day-letter">{day.letter}</span>
                                    <span className="home-week-day-num">{day.date}</span>
                                    {hasPeriod && <span className="home-week-day-dot home-week-day-dot--period" />}
                                    {hasSymptoms && !hasPeriod && <span className="home-week-day-dot home-week-day-dot--symptom" />}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* ── Endo Tracker Card ── */}
                <div className="home-tracker-card">
                    <div className="home-tracker-badge">
                        <span className="home-tracker-badge-icon">🎗️</span>
                        <span className="home-tracker-badge-text">Endo Tracker</span>
                    </div>
                    <h3 className="home-tracker-title">How do you feel today?</h3>
                    <p className="home-tracker-subtitle">
                        Track your daily symptoms to monitor your endometriosis patterns.
                    </p>
                    <div className="home-tracker-btn endo-btn-rose" onClick={navigateToLog}>
                        <IonIcon icon={addOutline} className="home-tracker-btn-icon" />
                        <span className="home-tracker-btn-text">Log your symptoms</span>
                    </div>


                </div>

                {/* ── Stats Row ── */}
                <div className="home-stats-row">
                    <div className="home-stat-card">
                        <div className="home-stat-value-row">
                            <span className="home-stat-number">{avgCycleLength || '28'}</span>
                            <span className="home-stat-unit">d</span>
                        </div>
                        <span className="home-stat-label">Avg. cycle</span>
                        <span className="home-stat-sub home-stat-sub--positive">✦ On track</span>
                    </div>

                    <div className="home-stat-card">
                        <div className="home-stat-value-row">
                            <span className="home-stat-number">{daysToNextPeriod}</span>
                            <span className="home-stat-unit">d</span>
                        </div>
                        <span className="home-stat-label">Next Period</span>
                        <span className="home-stat-sub home-stat-sub--neutral">in {daysToNextPeriod} days</span>
                    </div>

                </div>
            </IonContent>
        </IonPage>
    );
};

export default Home;

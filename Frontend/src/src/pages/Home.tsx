import React, { useMemo, useState, useCallback, useEffect } from 'react';
import {
    IonPage, IonContent, IonIcon,
    useIonViewWillEnter
} from '@ionic/react';
import { calendarOutline, createOutline } from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { Preferences } from '@capacitor/preferences';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';
import './Home.css';

const WEEKDAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const generateDays = (totalDays: number) => {
    const today = new Date();
    const half = Math.floor(totalDays / 2);
    const days = [];

    for (let i = -half; i <= half; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() + i);
        days.push({
            label: WEEKDAY_SHORT[d.getDay()],
            date: d.getDate(),
            offset: i,
        });
    }
    return days;
};

const Home: React.FC = () => {
    const { uid, name } = useAuth();
    const history = useHistory();
    const userName = name || 'User';
    const [currentCycleDay, setCurrentCycleDay] = useState(0);
    const [totalCycleDays, setTotalCycleDays] = useState(28);
    const [periodDaysCount, setPeriodDaysCount] = useState<number | null>(null);
    const [cycleLength, setCycleLength] = useState<number | null>(null);

    const loadCycleInfo = useCallback(async () => {
        if (!uid) return;
        try {
            // Fix existing cycles with wrong cycleLength — run only once
            const { value: recalcDone } = await Preferences.get({ key: 'cyclesRecalculated' });
            if (!recalcDone) {
                await api.recalculateCycles(uid);
                await Preferences.set({ key: 'cyclesRecalculated', value: 'true' });
            }

            const data = await api.getCurrentCycle(uid);
            if (data.hasCycle && data.startDate) {
                // Use currentCycleDay from backend (avoids timezone issues)
                setCurrentCycleDay(data.currentCycleDay ?? 0);

                // Period days count from current cycle
                const pDays = data.periodDays?.length || 0;
                setPeriodDaysCount(pDays);

                // Avg cycle length from closed cycles
                if (data.avgCycleLength) {
                    setTotalCycleDays(data.avgCycleLength);
                    setCycleLength(data.avgCycleLength);
                }
            }
        } catch (err) {
            console.error('Failed to load cycle info:', err);
        }
    }, [uid]);

    useEffect(() => { loadCycleInfo(); }, [loadCycleInfo]);
    useIonViewWillEnter(() => { loadCycleInfo(); });

    const carouselDays = useMemo(() => generateDays(12), []);

    const ringSize = 280;
    const center = ringSize / 2;
    const ringRadius = 110;
    const circumference = 2 * Math.PI * ringRadius;
    const progressFraction = Math.min(currentCycleDay / totalCycleDays, 1);
    const dashOffset = circumference * (1 - progressFraction);


    const navigateToCalendar = () => {
        history.push('/calendar');
    };

    return (
        <IonPage>
            <IonContent className="endo-background" scrollY={true}>

                <div className="home-header">
                    <div className="home-greeting">
                        <p className="home-hello">Hello,</p>
                        <h1 className="home-name">{userName}!</h1>
                    </div>
                    <div className="home-cal-icon" onClick={navigateToCalendar}>
                        <IonIcon icon={calendarOutline} />
                    </div>
                </div>

                <div className="week-carousel-wrapper">
                    <div className="week-carousel">
                        {carouselDays.map((day, idx) => {
                            const dist = Math.abs(day.offset);
                            const distance = Math.min(dist, 6);
                            return (
                                <div
                                    key={idx}
                                    className="mountain-day-card"
                                    data-distance={distance}
                                    onClick={navigateToCalendar}
                                >
                                    <span className="mountain-day-label">{day.label}</span>
                                    <strong className="mountain-day-number">{day.date}</strong>
                                </div>
                            );
                        })}
                    </div>
                </div>

                <div className="circle-container">
                    <div className="tracker-ring-wrapper">

                        <svg className="tracker-svg" viewBox={`0 0 ${ringSize} ${ringSize}`}>
                            <circle
                                className="ring-bg"
                                cx={center}
                                cy={center}
                                r={ringRadius}
                            />
                            <circle
                                className="ring-progress"
                                cx={center}
                                cy={center}
                                r={ringRadius}
                                strokeDasharray={circumference}
                                strokeDashoffset={dashOffset}
                            />
                        </svg>

                        <div className="circle-inner">
                            <p className="circle-top-text">Since last period started</p>
                            <span className="circle-big-number">{currentCycleDay}</span>
                            <span className="circle-days-label">DAYS</span>
                        </div>
                    </div>
                </div>

                {/*Action Card */}
                <div className="bottom-card">
                    <h3 className="bottom-card-title">🎗️ How do you feel today?</h3>
                    <p className="bottom-card-subtitle">Track your daily symptoms to help monitor your endometriosis patterns.</p>
                    <div className="bottom-card-action" onClick={() => history.push('/log-symptoms')}>
                        <IonIcon icon={createOutline} className="bottom-card-action-icon" />
                        <span className="bottom-card-action-text">Log your symptoms</span>
                    </div>

                    <div className="bottom-card-divider"></div>

                    <div className="bottom-card-stats">
                        <div className="bottom-card-stat">
                            <span className="stat-value">{cycleLength ? `${cycleLength}` : '—'}</span>
                            <span className="stat-label">Cycle length</span>
                        </div>
                        <div className="bottom-card-stat-separator"></div>
                        <div className="bottom-card-stat">
                            <span className="stat-value">{periodDaysCount !== null ? `${periodDaysCount}` : '—'}</span>
                            <span className="stat-label">Period days</span>
                        </div>
                        <div className="bottom-card-stat-separator"></div>
                        <div className="bottom-card-stat">
                            <span className="stat-value">{cycleLength ? `${Math.max(cycleLength - currentCycleDay, 0)}` : '—'}</span>
                            <span className="stat-label">Next period</span>
                        </div>
                    </div>
                </div>

            </IonContent>
        </IonPage>
    );
};

export default Home;

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { IonPage, IonContent, IonIcon } from '@ionic/react';
import { 
    chevronDownOutline, 
    chevronUpOutline, 
    checkmarkOutline, 
    chevronBackOutline,
    waterOutline,
    bandageOutline,
    medkitOutline,
    heartHalfOutline,
    leafOutline,
    sunnyOutline
} from 'ionicons/icons';
import { useHistory, useLocation } from 'react-router-dom';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';
import { todayLocalISO, formatFullDate } from '../lib/dateUtils';
import { useCycleStore } from '../store/cycleStore';
import './LogSymptoms.css';

interface SymptomCategory {
    id: string;
    icon: any;
    title: string;
    symptoms: string[];
}

const CATEGORIES: SymptomCategory[] = [
    {
        id: 'period_pain',
        icon: waterOutline,
        title: 'Period & Pain',
        symptoms: [
            'Menstrual pain (Dysmenorrhea)',
            'Painful cramps during period',
            'Heavy / Extreme menstrual bleeding',
            'Menstrual clots',
            'Long menstruation',
            'Irregular / Missed periods',
        ],
    },
    {
        id: 'physical_pain',
        icon: bandageOutline,
        title: 'Physical Pain',
        symptoms: [
            'Pain / Chronic pain',
            'Extreme / Severe pain',
            'Sharp / Stabbing pain',
            'Pelvic pain',
            'Abdominal pain / pressure',
            'Lower back pain',
            'Back pain',
            'Cramping',
            'Stomach cramping',
        ],
    },
    {
        id: 'reproductive',
        icon: medkitOutline,
        title: 'Reproductive Health',
        symptoms: [
            'Painful / Burning pain during sex (Dyspareunia)',
            'Pain after Intercourse',
            'Abdominal Cramps during Intercourse',
            'Vaginal Pain/Pressure',
            'Painful ovulation',
            'Ovarian cysts',
            'Infertility',
            'Hormonal problems',
        ],
    },
    {
        id: 'digestive',
        icon: heartHalfOutline,
        title: 'Digestive & GI',
        symptoms: [
            'Bloating',
            'Constipation / Chronic constipation',
            'Diarrhea',
            'Painful bowel movements',
            'IBS-like symptoms',
            'Digestive / GI problems',
            'Nausea',
        ],
    },
    {
        id: 'energy_mood',
        icon: leafOutline,
        title: 'Energy & Mood',
        symptoms: [
            'Fatigue / Chronic fatigue',
            'Decreased energy / Exhaustion',
            'Mood swings',
            'Anxiety',
        ],
    },
    {
        id: 'other',
        icon: sunnyOutline,
        title: 'Other Symptoms',
        symptoms: [
            'Acne / pimples',
        ],
    },
];

const LogSymptoms: React.FC = () => {
    const history = useHistory();
    const location = useLocation();
    const { uid } = useAuth();
    const fetchAll = useCycleStore(s => s.fetchAll);
    const logDay = useCycleStore(s => s.logDay);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [sheetFlow, setSheetFlow] = useState<string | null>(null);
    const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set(['period_pain']));
    const [saving, setSaving] = useState(false);

    // Date from query param
    const dateStr = useMemo(() => {
        const params = new URLSearchParams(location.search);
        const d = params.get('date');
        return (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) ? d : todayLocalISO();
    }, [location.search]);

    const isPast = dateStr < todayLocalISO();

    const loadSymptoms = useCallback(async () => {
        if (!uid) return;
        try {
            const data = await api.getCurrentCycle(uid);
            if (data.hasCycle && data.days && data.days[dateStr]) {
                const dayData = data.days[dateStr];
                if (dayData.symptoms && Array.isArray(dayData.symptoms)) {
                    setSelected(new Set(dayData.symptoms));
                }
                if (dayData.flow) {
                    setSheetFlow(dayData.flow);
                }
            }
        } catch (err) {
            console.error('Failed to load symptoms:', err);
        }
    }, [uid, dateStr]);

    useEffect(() => { loadSymptoms(); }, [loadSymptoms]);

    const toggleSymptom = (s: string) => {

        setSelected(prev => {
            const next = new Set(prev);
            if (next.has(s)) next.delete(s); else next.add(s);
            return next;
        });
    };

    const toggleCategory = (id: string) => {

        setExpandedCats(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const handleSave = async () => {
        if (!uid) return;
        setSaving(true);
        try {
            await logDay(uid, dateStr, { 
                flow: sheetFlow,
                symptoms: Array.from(selected)
            });
            await fetchAll(uid, true);
            history.goBack();
        } catch (err) {
            console.error('Save error:', err); alert('EROARE NOUA: ' + (err.message || err)); 
        } finally {
            setSaving(false);
        }
    };

    return (
        <IonPage>
            <div className="log-header-nav">
                <button className="log-nav-back" onClick={() => history.goBack()}>
                    <IonIcon icon={chevronBackOutline} /> Back
                </button>
                <h1 className="log-nav-title">Log Symptoms</h1>
                <button className="log-nav-save" onClick={handleSave} disabled={saving}>
                    {saving ? '...' : 'Save'}
                </button>
            </div>

            <IonContent className="log-page-bg" scrollY={true}>
                
                {/* ── Date Section ── */}
                <div className="log-date-card">
                    <div className="log-date-info">
                        <h4>Logging for</h4>
                        <p>{formatFullDate(dateStr).split(', ')[1]}, {formatFullDate(dateStr).split(', ')[2]}</p>
                    </div>
                    {isPast && <div className="log-date-badge">Past day</div>}
                </div>

                {/* ── Blood Flow Section ── */}
                <div className="log-accordion-card log-flow-card" style={{ paddingBottom: '16px' }}>
                    <div className="log-acc-header" style={{ cursor: 'default' }}>
                        <div className="log-acc-icon"><IonIcon icon={waterOutline} style={{ color: '#ff4b72' }}/></div>
                        <div className="log-acc-title">Menstrual Flow</div>
                    </div>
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

                {/* ── Categories ── */}
                {CATEGORIES.map(cat => {
                    const isExp = expandedCats.has(cat.id);
                    const count = cat.symptoms.filter(s => selected.has(s)).length;

                    return (
                        <div key={cat.id} className="log-accordion-card">
                            <button className="log-acc-header" onClick={() => toggleCategory(cat.id)}>
                                <div className="log-acc-icon"><IonIcon icon={cat.icon} /></div>
                                <div className="log-acc-title">
                                    {cat.title}
                                    {count > 0 && <span className="log-acc-badge">{count}</span>}
                                </div>
                                <IonIcon icon={isExp ? chevronUpOutline : chevronDownOutline} className="log-acc-chevron" />
                            </button>
                            
                            {isExp && (
                                <div className="log-acc-content">
                                    {cat.symptoms.map(s => {
                                        const active = selected.has(s);
                                        return (
                                            <button 
                                                key={s} 
                                                className={`log-symp-row ${active ? 'log-symp-row--active' : ''}`}
                                                onClick={() => toggleSymptom(s)}
                                            >
                                                <span className="log-symp-label">{s}</span>
                                                <div className="log-symp-check">
                                                    {active && <IonIcon icon={checkmarkOutline} className="log-symp-check-icon" />}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    );
                })}

                {/* ── Bottom Save Action ── */}
                <div className="log-bottom-bar">
                    <button className="log-main-save-btn" onClick={handleSave} disabled={saving}>
                        <span className="log-emoji-btn">😊</span>
                        <span>{saving ? 'Saving...' : `Save (${selected.size})`}</span>
                    </button>
                    <button className="log-secondary-back" onClick={() => history.goBack()}>
                        <IonIcon icon={chevronBackOutline} />
                        Back
                    </button>
                </div>

                <div className="page-footer-spacer" />
            </IonContent>
        </IonPage>
    );
};

export default LogSymptoms;

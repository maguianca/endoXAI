import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { IonPage, IonContent, IonIcon } from '@ionic/react';
import { arrowBack, searchOutline, chevronDownOutline, chevronUpOutline, checkmarkCircle, ellipseOutline } from 'ionicons/icons';
import { useHistory, useLocation } from 'react-router-dom';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';
import { todayLocalISO, parseISO, getMonthYearLabel } from '../lib/dateUtils';
import { useCycleStore } from '../store/cycleStore';
import './LogSymptoms.css';

interface SymptomCategory {
    id: string;
    emoji: string;
    title: string;
    symptoms: string[];
}

const CATEGORIES: SymptomCategory[] = [
    {
        id: 'pain_menstrual',
        emoji: '🩸',
        title: 'Period & Pain',
        symptoms: [
            'Menstrual pain (Dysmenorrhea)',
            'Painful cramps during period',
            'Heavy / Extreme menstrual bleeding',
            'Heavy Flow',
            'Light Flow',
            'Medium Flow',
            'Spotting',
            'Menstrual clots',
            'Long menstruation',
            'Irregular / Missed periods',
        ],
    },
    {
        id: 'pain_general',
        emoji: '😣',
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
        id: 'sex_repro',
        emoji: '🩺',
        title: 'Reproductive Health',
        symptoms: [
            'Painful / Burning pain during sex (Dyspareunia)',
            'Pain after Intercourse',
            'Abdominal Cramps during Intercourse',
            'Vaginal Pain/Pressure',
            'Painful ovulation',
            'Ovarian cysts',
            'Cysts (unspecified)',
            'Infertility',
            'Hormonal problems',
        ],
    },
    {
        id: 'digestive',
        emoji: '🫄',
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
        emoji: '😴',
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
        emoji: '🤒',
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
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [flow, setFlow] = useState<string | null>(null);
    const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set(['pain_menstrual']));
    const [search, setSearch] = useState('');
    const [saving, setSaving] = useState(false);

    // Read date from query param or default to today (using todayLocalISO)
    const dateStr = useMemo(() => {
        const params = new URLSearchParams(location.search);
        const d = params.get('date');
        if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
        return todayLocalISO();
    }, [location.search]);

    // Format for display (using dateUtils)
    const displayDate = useMemo(() => {
        const { year, month, day } = parseISO(dateStr);
        const monthLabel = getMonthYearLabel(year, month).split(' ')[0];
        return `${monthLabel} ${day}, ${year}`;
    }, [dateStr]);

    // Load existing symptoms for this date from backend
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
                    setFlow(dayData.flow);
                }
            }
        } catch (err) {
            console.error('Failed to load symptoms:', err);
        }
    }, [uid, dateStr]);

    useEffect(() => { loadSymptoms(); }, [loadSymptoms]);

    const toggleSymptom = (symptom: string) => {
        setSelected(prev => {
            const next = new Set(prev);
            if (next.has(symptom)) next.delete(symptom);
            else next.add(symptom);
            return next;
        });
    };

    const toggleCategory = (catId: string) => {
        setExpandedCats(prev => {
            const next = new Set(prev);
            if (next.has(catId)) next.delete(catId);
            else next.add(catId);
            return next;
        });
    };

    const handleSave = async () => {
        if (!uid) return;
        setSaving(true);
        try {
            const symptoms = Array.from(selected);
            await api.logDay(uid, dateStr, { flow, symptoms });
            // Forțează împrospătarea agendei aplicației tatic al calendarului înainte să închidă ecranul!
            await fetchAll(uid, true);
            history.goBack();
        } catch (err) {
            console.error('Failed to save symptoms:', err);
        } finally {
            setSaving(false);
        }
    };

    // Filter categories/symptoms by search
    const filteredCategories = useMemo(() => {
        if (!search.trim()) return CATEGORIES;
        const q = search.toLowerCase();
        return CATEGORIES.map(cat => ({
            ...cat,
            symptoms: cat.symptoms.filter(s => s.toLowerCase().includes(q)),
        })).filter(cat => cat.symptoms.length > 0);
    }, [search]);

    const selectedCount = selected.size;

    return (
        <IonPage>
            <IonContent className="log-background" scrollY={true}>

                {/* ── Header ── */}
                <div className="log-header">
                    <button className="log-back-btn" onClick={() => history.goBack()}>
                        <IonIcon icon={arrowBack} />
                    </button>
                    <div>
                        <h1 className="log-title">Log Symptoms</h1>
                        <p className="log-date">{displayDate}</p>
                    </div>
                </div>

                {/* ── Search bar ── */}
                <div className="log-search-wrapper">
                    <IonIcon icon={searchOutline} className="log-search-icon" />
                    <input
                        type="text"
                        className="log-search-input"
                        placeholder="Search symptoms..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>

                {/* ── Selected count badge ── */}
                {selectedCount > 0 && (
                    <div className="log-selected-badge">
                        <span>{selectedCount} symptom{selectedCount !== 1 ? 's' : ''} selected</span>
                    </div>
                )}

                {/* ── Blood Flow ── */}
                <div className="log-flow-section" style={{ margin: '20px 20px 0' }}>
                    <p className="log-section-label" style={{ fontSize: '0.85rem', fontWeight: 800, color: '#A4215B', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '1px' }}>Blood Flow</p>
                    <div className="log-flow-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                        {['none', 'light', 'medium', 'heavy'].map(f => {
                            const isActive = (f === 'none' && flow === null) || flow === f;
                            return (
                                <div 
                                    key={f} 
                                    onClick={() => setFlow(f === 'none' ? null : f)}
                                    style={{
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        padding: '12px 6px', background: isActive ? '#A4215B' : '#fff',
                                        border: `2px solid ${isActive ? '#A4215B' : '#edeff2'}`,
                                        borderRadius: '16px', fontSize: '0.8rem', fontWeight: 700,
                                        color: isActive ? 'white' : '#4A3B42', cursor: 'pointer',
                                        transition: 'all 0.2s',
                                        boxShadow: isActive ? '0 4px 12px rgba(164, 33, 91, 0.2)' : 'none'
                                    }}
                                >
                                    <span style={{ textTransform: 'capitalize' }}>{f}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* ── Single white card with all categories ── */}
                <div className="log-single-card" style={{ marginTop: '20px' }}>
                    {filteredCategories.map((cat, catIndex) => {
                        const isExpanded = expandedCats.has(cat.id) || search.trim().length > 0;
                        const catSelectedCount = cat.symptoms.filter(s => selected.has(s)).length;

                        return (
                            <React.Fragment key={cat.id}>
                                {/* Category header */}
                                <button
                                    className="log-cat-header"
                                    onClick={() => toggleCategory(cat.id)}
                                >
                                    <div className="log-cat-left">
                                        <span className="log-cat-emoji">{cat.emoji}</span>
                                        <span className="log-cat-title">{cat.title}</span>
                                        {catSelectedCount > 0 && (
                                            <span className="log-cat-badge">{catSelectedCount}</span>
                                        )}
                                    </div>
                                    <IonIcon
                                        icon={isExpanded ? chevronUpOutline : chevronDownOutline}
                                        className="log-cat-chevron"
                                    />
                                </button>

                                {/* Symptoms list (expanded) */}
                                {isExpanded && (
                                    <div className="log-symptoms-list">
                                        {cat.symptoms.map((symptom, idx) => {
                                            const isChecked = selected.has(symptom);
                                            return (
                                                <React.Fragment key={symptom}>
                                                    <button
                                                        className={`log-symptom-row ${isChecked ? 'log-symptom-row--active' : ''}`}
                                                        onClick={() => toggleSymptom(symptom)}
                                                    >
                                                        <span className="log-symptom-name">{symptom}</span>
                                                        <IonIcon
                                                            icon={isChecked ? checkmarkCircle : ellipseOutline}
                                                            className={`log-symptom-check ${isChecked ? 'log-symptom-check--active' : ''}`}
                                                        />
                                                    </button>
                                                    {idx < cat.symptoms.length - 1 && (
                                                        <div className="log-symptom-divider" />
                                                    )}
                                                </React.Fragment>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* Gold divider between categories (not after last) */}
                                {catIndex < filteredCategories.length - 1 && (
                                    <div className="log-cat-divider" />
                                )}
                            </React.Fragment>
                        );
                    })}
                </div>

                {/* ── Save Button ── */}
                <div className="log-save-wrapper">
                    <button className="log-save-btn" onClick={handleSave} disabled={saving}>
                        {saving ? 'Saving...' : `Save ${selectedCount > 0 ? `(${selectedCount})` : ''}`}
                    </button>
                </div>

            </IonContent>
        </IonPage>
    );
};

export default LogSymptoms;

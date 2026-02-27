import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { IonPage, IonContent, IonIcon } from '@ionic/react';
import { arrowBack, searchOutline, chevronDownOutline, chevronUpOutline, checkmarkCircle, ellipseOutline } from 'ionicons/icons';
import { useHistory, useLocation } from 'react-router-dom';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';
import './LogSymptoms.css';


interface SymptomCategory {
    id: string;
    emoji: string;
    title: string;
    symptoms: string[];
}

const CATEGORIES: SymptomCategory[] = [
    {
        id: 'bleeding',
        emoji: '🩸',
        title: 'Bleeding & Period',
        symptoms: [
            'Menstrual pain (Dysmenorrhea)',
            'Painful cramps during period',
            'Heavy / Extreme menstrual bleeding',
            'Constant bleeding',
            'Bleeding',
            'Irregular / Missed periods',
            'Abnormal uterine bleeding',
            'Excessive bleeding',
            'Menstrual clots',
            'Long menstruation',
            'Cramping',
        ],
    },
    {
        id: 'pain',
        emoji: '😣',
        title: 'Pain',
        symptoms: [
            'Lower back pain',
            'Back pain',
            'Abdominal pain / pressure',
            'Pain / Chronic pain',
            'Pelvic pain',
            'Extreme / Severe pain',
            'Sharp / Stabbing pain',
            'Leg pain',
            'Hip pain',
            'Painful urination',
            'Vaginal pain / pressure',
        ],
    },
    {
        id: 'digestive',
        emoji: '🫄',
        title: 'Digestive & GI',
        symptoms: [
            'IBS-like symptoms',
            'Painful bowel movements',
            'Digestive / GI problems',
            'Bowel pain',
            'Bloating',
            'Nausea',
            'Constipation / Chronic constipation',
            'Stomach cramping',
            'Vomiting / constant vomiting',
            'Diarrhea',
            'Irritable Bowel Syndrome (IBS)',
            'Loss of appetite',
        ],
    },
    {
        id: 'gynecological',
        emoji: '🩺',
        title: 'Gynecological',
        symptoms: [
            'Ovarian cysts',
            'Cysts (unspecified)',
            'Painful / Burning pain during sex (Dyspareunia)',
            'Painful ovulation',
            'Infertility',
            'Fertility issues',
            'Abdominal cramps during intercourse',
            'Pain after intercourse',
            'Hormonal problems',
        ],
    },
    {
        id: 'energy',
        emoji: '😴',
        title: 'Energy & Sleep',
        symptoms: [
            'Fatigue / Chronic fatigue',
            'Insomnia / Sleeplessness',
            'Decreased energy / Exhaustion',
            'Syncope (fainting, passing out)',
            'Dizziness',
        ],
    },
    {
        id: 'mood',
        emoji: '🧠',
        title: 'Mood & Mental Health',
        symptoms: [
            'Anxiety',
            'Depression',
            'Mood swings',
        ],
    },
    {
        id: 'general',
        emoji: '🤒',
        title: 'General Health',
        symptoms: [
            'Fever',
            'Migraines',
            'Headaches',
            'Acne / pimples',
            'Malaise / Sickness',
            'Feeling sick',
            'Anaemia / Iron deficiency',
        ],
    },
];

const LogSymptoms: React.FC = () => {
    const history = useHistory();
    const location = useLocation();
    const { uid } = useAuth();
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set(['bleeding']));
    const [search, setSearch] = useState('');
    const [saving, setSaving] = useState(false);

    // Read date from query param or default to today
    const dateStr = useMemo(() => {
        const params = new URLSearchParams(location.search);
        const d = params.get('date');
        if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }, [location.search]);

    // Format for display
    const displayDate = useMemo(() => {
        const [y, m, d] = dateStr.split('-').map(Number);
        const date = new Date(y, m - 1, d);
        return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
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
            await api.logSymptoms(uid, dateStr, symptoms);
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

                {/* ── Single white card with all categories ── */}
                <div className="log-single-card">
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

import React, { useState, useEffect } from 'react';
import { IonPage, IonContent, IonIcon, useIonViewWillEnter } from '@ionic/react';
import {
    analyticsOutline,
    medkitOutline,
    chevronForwardOutline,
    sparklesOutline,
    timeOutline
} from 'ionicons/icons';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';
import { useCycleStore } from '../store/cycleStore';
import './Insights.css';

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const Insights: React.FC = () => {
    const { uid, name: userName } = useAuth();
    
    // Reactively observe global cycle state
    const currentCycle = useCycleStore(s => s.currentCycle);
    const fetchAll = useCycleStore(s => s.fetchAll);

    const [profile, setProfile] = useState<any>(null);
    const [timeRange, setTimeRange] = useState('1M');
    const [exporting, setExporting] = useState(false);

    // Re-fetch data every time the page is opened
    useIonViewWillEnter(() => {
        if (uid) fetchAll(uid, true);
    });

    useEffect(() => {
        if (!uid) return;
        api.getUserProfile(uid).then(d => setProfile(d.profile || {}));
    }, [uid]);

    // Derived values
    const score = currentCycle?.endoScore ?? 0;
    const riskLevel = currentCycle?.riskLevel || 'Unknown';
    const currentCycleDay = currentCycle?.currentCycleDay || 0;
    const avgCycleLength = currentCycle?.avgCycleLength || 28;

    const stats = {
        avgCycle: currentCycle?.avgCycleLength ? `${currentCycle.avgCycleLength}` : '—',
        avgPeriod: currentCycle?.avgPeriodDuration ? `${currentCycle.avgPeriodDuration}` : '—',
    };

    const radius = 50;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (score / 100) * circumference;
    const daysToNextPeriod = Math.max(0, avgCycleLength - currentCycleDay);

    const generatePDF = async () => {
        if (!uid || !currentCycle) return;
        setExporting(true);
        try {
            const doc = new jsPDF();
            const pageWidth = doc.internal.pageSize.getWidth();

            doc.setFontSize(22);
            doc.setTextColor(45, 27, 105);
            doc.text('EndoXAI Medical Report', 14, 20);
            doc.setFontSize(10);
            doc.setTextColor(100);
            doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 27);
            doc.line(14, 32, pageWidth - 14, 32);

            doc.setFontSize(12); doc.setTextColor(0); doc.setFont('helvetica', 'bold');
            doc.text('Patient Demographics', 14, 42);
            doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
            doc.text(`Name: ${userName || 'User'}`, 14, 50);
            doc.text(`Age: ${profile?.age || '—'} years`, 14, 56);
            doc.text(`Height: ${profile?.height || '—'} cm`, 80, 50);
            doc.text(`Weight: ${profile?.weight || '—'} kg`, 80, 56);

            doc.setFont('helvetica', 'bold'); doc.text('AI Screening Results', 14, 70);
            doc.setFont('helvetica', 'normal');
            doc.text(`Risk Score: ${Math.round(score)}%`, 14, 78);
            doc.text(`Classification: ${riskLevel} Risk`, 14, 84);

            const shapMarkers = (currentCycle.shapMarkers || []).slice(0, 8);
            if (shapMarkers.length > 0) {
                const shapTable = shapMarkers.map((m: any) => [
                    m.name,
                    m.impact > 0 ? `+${m.impact.toFixed(2)}` : m.impact.toFixed(2),
                    m.impact > 0 ? 'Increases Risk' : 'Decreases Risk'
                ]);
                autoTable(doc, {
                    startY: 95,
                    head: [['Feature/Symptom', 'SHAP Value', 'Influence']],
                    body: shapTable,
                    headStyles: { fillColor: [45, 27, 105] }
                });
            }

            doc.save(`EndoXAI_Report_${userName}_${new Date().toISOString().split('T')[0]}.pdf`);
        } catch (err) {
            console.error('PDF Error:', err);
        } finally {
            setExporting(false);
        }
    };

    return (
        <IonPage>
            <IonContent className="endo-background" scrollY={true}>
                <div className="insights-header">
                    <h1>Insights</h1>
                    <div className="ins-range-picker">
                        {['1M', '3M', '6M'].map(r => (
                            <button
                                key={r}
                                className={`ins-range-btn ${timeRange === r ? 'active' : ''}`}
                                onClick={() => setTimeRange(r)}
                            >{r}</button>
                        ))}
                    </div>
                </div>

                <div className="insights-scroll-area">
                    <div className="premium-card risk-hero">
                        <div className="gauge-section">
                            <div className="svg-container">
                                <svg width="130" height="130" viewBox="0 0 130 130">
                                    <circle className="gauge-bg" cx="65" cy="65" r={radius} />
                                    <circle
                                        className="gauge-progress"
                                        cx="65" cy="65" r={radius}
                                        strokeDasharray={circumference}
                                        strokeDashoffset={strokeDashoffset}
                                        transform="rotate(-90 65 65)"
                                    />
                                </svg>
                                <div className="gauge-center">
                                    <span className="gauge-percent">{Math.round(score)}%</span>
                                    <span className="gauge-label">PROB.</span>
                                </div>
                            </div>
                            <div className="risk-badge-info">
                                <div className={`risk-level-banner ${riskLevel.toLowerCase()}`}>
                                    {riskLevel} Risk
                                </div>
                                <h3 className="risk-hero-title">Endo Risk Assessment</h3>
                                <p className="risk-hero-subtitle">
                                    Based on your last {timeRange} of data
                                </p>
                            </div>
                        </div>
                    </div>

                    {((currentCycle?.shapMarkers?.length || 0) > 0) && (
                        <div className="premium-card">
                            <div className="xai-lite-section" style={{ borderTop: 'none', marginTop: 0, paddingTop: 0 }}>
                                <h5 className="xai-title">FACTORS INCREASING RISK</h5>
                                <div className="shap-list">
                                    {(currentCycle.shapMarkers as any[]).slice(0, 5).map((m, i) => (
                                        <div key={i} className="shap-item">
                                            <div className="shap-label-row">
                                                <span className="symptom-name">{m.name}</span>
                                                <span className={`symptom-impact ${m.impact > 0 ? 'impact-txt-pos' : 'impact-txt-neg'}`}>
                                                    {m.impact > 0 ? '+' : ''}{m.impact.toFixed(1)}
                                                </span>
                                            </div>
                                            <div className="impact-bar-track">
                                                <div
                                                    className={`impact-bar-fill ${m.impact > 0 ? 'impact-pos' : 'impact-neg'}`}
                                                    style={{ width: `${Math.min(Math.abs(m.impact) * 20, 100)}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <p className="xai-footer">Impact values based on AI calculations for this cycle.</p>
                            </div>
                        </div>
                    )}

                    <div className="stats-grid-row">
                        <div className="premium-card mini-stat">
                            <div className="mini-stat-icon p-icon"><IonIcon icon={analyticsOutline} /></div>
                            <div className="mini-stat-data">
                                <span className="ms-val">{stats.avgCycle}<span style={{ fontSize: '0.7rem' }}>d</span></span>
                                <span className="ms-lbl">Avg. Cycle</span>
                            </div>
                        </div>
                        <div className="premium-card mini-stat">
                            <div className="mini-stat-icon s-icon"><IonIcon icon={timeOutline} /></div>
                            <div className="mini-stat-data">
                                <span className="ms-val">{stats.avgPeriod}<span style={{ fontSize: '0.7rem' }}>d</span></span>
                                <span className="ms-lbl">Avg. Period</span>
                            </div>
                        </div>
                        <div className="premium-card mini-stat">
                            <div className="mini-stat-icon w-icon"><IonIcon icon={sparklesOutline} /></div>
                            <div className="mini-stat-data">
                                <span className="ms-val">{daysToNextPeriod}<span style={{ fontSize: '0.7rem' }}>d</span></span>
                                <span className="ms-lbl">Next Period</span>
                            </div>
                        </div>
                    </div>

                    <div className="premium-card advisory-card">
                        <div className="advisory-title">
                            <IonIcon icon={medkitOutline}/>
                            <h4>What does this mean? </h4>
                        </div>
                        <p className="advisory-text">
                            Scores above 80% suggest patterns associated with endometriosis.
                            We recommend exporting this report for your gynecologist.
                        </p>
                        <button className="action-link" onClick={generatePDF} disabled={exporting}>
                            {exporting ? 'Generating PDF...' : 'Share report with doctor'} <IonIcon icon={chevronForwardOutline} />
                        </button>
                    </div>

                    <div className="page-footer-spacer" />
                </div>
            </IonContent>
        </IonPage>
    );
};

export default Insights;

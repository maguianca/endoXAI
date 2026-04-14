import React, { useState, useEffect, useCallback } from 'react';
import { IonPage, IonContent, IonIcon, useIonViewWillEnter } from '@ionic/react';
import {
    analyticsOutline,
    shieldCheckmarkOutline,
    alertCircleOutline,
    calendarOutline,
    medkitOutline,
    chevronForwardOutline,
    sparklesOutline
} from 'ionicons/icons';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';
import './Insights.css';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const Insights: React.FC = () => {
    const { uid, name: userName } = useAuth();
    const [currentCycle, setCurrentCycle] = useState<any>(null);
    const [history, setHistory] = useState<any[]>([]);
    const [profile, setProfile] = useState<any>(null);
    const [stats, setStats] = useState({
        avgCycle: '—',
        avgPeriod: '—',
    });
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    const loadInsights = useCallback(async () => {
        if (!uid) return;
        setLoading(true);
        try {
            const h = await api.getCycleHistory(uid);
            setHistory(h.cycles || []);
            setStats({
                avgCycle: h.avgCycleLength ? `${h.avgCycleLength}` : '—',
                avgPeriod: h.avgPeriodDuration ? `${h.avgPeriodDuration}` : '—',
            });

            const current = await api.getCurrentCycle(uid);
            if (current.hasCycle) {
                setCurrentCycle(current);
            }

            const pData = await api.getUserProfile(uid);
            setProfile(pData.profile || {});
        } catch (err) {
            console.error('Failed to load insights:', err);
        } finally {
            setLoading(false);
        }
    }, [uid]);

    useEffect(() => { loadInsights(); }, [loadInsights]);
    useIonViewWillEnter(() => { loadInsights(); });

    const getSymptoms = () => {
        if (!currentCycle || !currentCycle.days) return [];
        const set = new Set<string>();
        Object.values(currentCycle.days).forEach((day: any) => {
            if (day.symptoms) day.symptoms.forEach((s: string) => set.add(s));
        });
        return Array.from(set);
    };

    const symptoms = getSymptoms();
    const score = currentCycle?.endoScore ?? 0;
    const riskLevel = currentCycle?.riskLevel || 'Unknown';

    const radius = 60;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (score / 100) * circumference;

    const generatePDF = async () => {
        if (!uid || !currentCycle) return;
        setExporting(true);
        try {
            const doc = new jsPDF();
            const pageWidth = doc.internal.pageSize.getWidth();

            // --- HEADER ---
            doc.setFontSize(22);
            doc.setTextColor(191, 149, 0); // Gold
            doc.text('EndoXAI Medical Report', 14, 20);

            doc.setFontSize(10);
            doc.setTextColor(100);
            doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 27);

            // --- PATIENT INFO ---
            doc.setDrawColor(230);
            doc.line(14, 32, pageWidth - 14, 32);

            doc.setFontSize(12);
            doc.setTextColor(0);
            doc.setFont('helvetica', 'bold');
            doc.text('Patient Demographics', 14, 42);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(10);
            const pName = userName || 'User';

            doc.text(`Name: ${pName}`, 14, 50);
            doc.text(`Age: ${profile?.age || '—'} years`, 14, 56);
            doc.text(`Height: ${profile?.height || '—'} cm`, 80, 50);
            doc.text(`Weight: ${profile?.weight || '—'} kg`, 80, 56);

            // --- RISK SCORE ---
            doc.setFont('helvetica', 'bold');
            doc.text('AI Screening Results', 14, 70);
            doc.setFont('helvetica', 'normal');
            doc.text(`Risk Score: ${Math.round(score)}%`, 14, 78);
            doc.text(`Classification: ${riskLevel} Risk`, 14, 84);

            // --- CYCLES TABLE ---
            doc.setFont('helvetica', 'bold');
            doc.text('Menstrual History (Last 3 Cycles)', 14, 100);

            const last3 = history.slice(0, 3);
            const tableData = last3.map(c => {
                const symptomList: string[] = [];
                if (c.days) {
                    Object.values(c.days).forEach((d: any) => {
                        if (d.symptoms) d.symptoms.forEach((s: string) => symptomList.push(s));
                    });
                }
                const uniqueSymptoms = Array.from(new Set(symptomList)).slice(0, 4).join(', ');

                return [
                    c.startDate,
                    c.cycleLength ? `${c.cycleLength}d` : 'Current',
                    c.periodDuration ? `${c.periodDuration}d` : '—',
                    c.spottingCount || 0,
                    uniqueSymptoms || 'No symptoms'
                ];
            });

            autoTable(doc, {
                startY: 105,
                head: [['Start Date', 'Cycle Len', 'Period Dur', 'Spotting', 'Top Symptoms']],
                body: tableData,
                headStyles: { fillColor: [191, 149, 0] },
                theme: 'striped'
            });

            // --- DETAILED SYMPTOM LOGS ---
            const finalY1 = (doc as any).lastAutoTable.finalY || 150;
            doc.setFont('helvetica', 'bold');
            doc.text('Detailed Daily Logs (Last 3 Cycles)', 14, finalY1 + 15);

            const detailedLogs: any[] = [];
            last3.forEach((c: any) => {
                if (c.days) {
                    const startMs = new Date(c.startDate).getTime();
                    Object.entries(c.days).forEach(([dateStr, d]: [string, any]) => {
                        const hasSymptoms = d.symptoms && d.symptoms.length > 0;
                        const hasFlow = !!d.flow;
                        if (hasSymptoms || hasFlow) {
                            const currentMs = new Date(dateStr).getTime();
                            const cd = Math.floor((currentMs - startMs) / (1000 * 60 * 60 * 24)) + 1;
                            
                            const symps = (d.symptoms || []).join(', ');
                            const flowType = d.flow ? d.flow.charAt(0).toUpperCase() + d.flow.slice(1) : '—';
                            
                            detailedLogs.push({
                                date: dateStr,
                                cd: `CD ${cd}`,
                                flow: flowType,
                                symps: symps || '—',
                                rawDateMs: currentMs
                            });
                        }
                    });
                }
            });

            detailedLogs.sort((a, b) => b.rawDateMs - a.rawDateMs);

            const detailedTableBody = detailedLogs.map(item => [
                item.date,
                item.cd,
                item.flow,
                item.symps
            ]);

            let nextY = finalY1 + 20;

            if (detailedTableBody.length > 0) {
                autoTable(doc, {
                    startY: nextY,
                    head: [['Date', 'Cycle Day', 'Blood Flow', 'Symptoms']],
                    body: detailedTableBody,
                    headStyles: { fillColor: [164, 33, 91] },
                    theme: 'striped',
                    styles: { cellPadding: 2, fontSize: 9 },
                    columnStyles: { 3: { cellWidth: 90 } }
                });
                nextY = (doc as any).lastAutoTable.finalY;
            } else {
                doc.setFont('helvetica', 'italic');
                doc.setFontSize(10);
                doc.text('No symptoms or flow logged.', 14, nextY);
                nextY += 10;
            }

            // --- SHAP EXPLANATION ---
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.text('Clinical Explainability (AI Markers)', 14, nextY + 15);

            const shapMarkers = (currentCycle.shapMarkers || []).slice(0, 8);
            if (shapMarkers.length > 0) {
                const shapTable = shapMarkers.map((m: any) => [
                    m.name,
                    m.impact > 0 ? `+${m.impact.toFixed(2)}` : m.impact.toFixed(2),
                    m.impact > 0 ? 'Increases Risk' : 'Decreases Risk'
                ]);

                autoTable(doc, {
                    startY: nextY + 20,
                    head: [['Feature/Symptom', 'SHAP Value', 'Influence']],
                    body: shapTable,
                    headStyles: { fillColor: [80, 80, 80] },
                    alternateRowStyles: { fillColor: [250, 250, 250] }
                });
            } else {
                doc.setFont('helvetica', 'italic');
                doc.text('No explainability markers available for current cycle.', 14, nextY + 25);
            }

            doc.save(`EndoXAI_Report_${pName}_${new Date().toISOString().split('T')[0]}.pdf`);
        } catch (err) {
            console.error('PDF Error:', err);
        } finally {
            setExporting(false);
        }
    };

    return (
        <IonPage>
            <IonContent className="endo-background" scrollY={true}>


                <div className="insights-scroll-area">

                    {/* ──── HERO RISK CARD ──── */}
                    <div className="premium-card risk-hero">

                        <div className="gauge-section">
                            <div className="svg-container">
                                <svg width="150" height="150">
                                    <circle className="gauge-bg" cx="75" cy="75" r={radius} />
                                    <circle
                                        className="gauge-progress"
                                        cx="75" cy="75" r={radius}
                                        strokeDasharray={circumference}
                                        strokeDashoffset={strokeDashoffset}
                                        transform="rotate(-90 75 75)"
                                    />
                                </svg>
                                <div className="gauge-center">
                                    <span className="gauge-percent">{Math.round(score)}%</span>
                                    <span className="gauge-label">PROBABILITY</span>
                                </div>
                            </div>

                            <div className="risk-badge-info">
                                <div className={`risk-level-banner ${riskLevel.toLowerCase()}`}>
                                    {riskLevel} RISK
                                </div>
                            </div>
                        </div>

                        {/* 📊 SHAP EXPLAINABILITY SECTION 📊 */}
                        {((currentCycle?.shapMarkers?.length || 0) > 0) && (
                            <div className="xai-lite-section">
                                <h5 className="xai-title">FACTORS INCREASING RISK</h5>
                                <div className="shap-list">
                                    {(currentCycle.shapMarkers as any[]).slice(0, 5).map((m, i) => (
                                        <div key={i} className="shap-item">
                                            <div className="shap-label-row">
                                                <span className="symptom-name">{m.name}</span>
                                                <span className={`symptom-impact ${m.impact > 0 ? 'impact-txt-pos' : 'impact-txt-neg'}`}>
                                                    {m.impact > 0 ? '+' : '-'}{Math.abs(m.impact).toFixed(1)}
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
                                <p className="xai-footer">Impact values based on CatBoost & SHapley calculations for this cycle.</p>
                            </div>
                        )}
                    </div>

                    {/* ──── STATISTICS GRID ──── */}
                    <div className="stats-grid-row">
                        <div className="premium-card mini-stat">
                            <div className="mini-stat-icon p-icon"><IonIcon icon={analyticsOutline} /></div>
                            <div className="mini-stat-data">
                                <span className="ms-val">{stats.avgCycle} d</span>
                                <span className="ms-lbl">Avg. Cycle</span>
                            </div>
                        </div>
                        <div className="premium-card mini-stat">
                            <div className="mini-stat-icon s-icon"><IonIcon icon={calendarOutline} /></div>
                            <div className="mini-stat-data">
                                <span className="ms-val">{stats.avgPeriod} d</span>
                                <span className="ms-lbl">Avg. Period</span>
                            </div>
                        </div>
                    </div>

                    {/* ──── MEDICAL ADVISORY ──── */}
                    <div className="premium-card advisory-card">
                        <div className="advisory-title">
                            <IonIcon icon={medkitOutline} />
                            <h4>What does this mean?</h4>
                        </div>
                        <p className="advisory-text">
                            Scores above 80% suggest patterns associated with endometriosis.
                            We recommend exporting this report for your next gynecological checkup.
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

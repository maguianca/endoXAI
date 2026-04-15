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
import { 
    AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, 
    ResponsiveContainer, LineChart, Line, Legend 
} from 'recharts';

const Insights: React.FC = () => {
    const { uid, name: userName } = useAuth();

    // Reactively observe global cycle state
    const currentCycle = useCycleStore(s => s.currentCycle);
    const cycleHistory = useCycleStore(s => s.cycleHistory) || [];
    const storeAvgCycle = useCycleStore(s => s.cycleLength);
    const storeAvgPeriod = useCycleStore(s => s.periodDuration);
    const fetchAll = useCycleStore(s => s.fetchAll);

    const [profile, setProfile] = useState<any>(null);
    const [timeRange, setTimeRange] = useState('1M');
    const [exporting, setExporting] = useState(false);

    useEffect(() => {
        if (uid) {
            fetchAll(uid, true); // Force refresh to get latest AI scores
        }
    }, [uid, fetchAll, timeRange]);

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

    const stats = {
        avgCycle: storeAvgCycle ? `${Math.round(storeAvgCycle)}` : '—',
        avgPeriod: storeAvgPeriod ? `${Math.round(storeAvgPeriod)}` : '—',
    };

    const radius = 50;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (score / 100) * circumference;
    const daysToNextPeriod = Math.round(Math.max(0, (storeAvgCycle || 28) - currentCycleDay));

    // Prepare Chart Data
    const getChartData = () => {
        const raw = [...cycleHistory, currentCycle].filter(Boolean);
        const cycleMap = new Map();
        raw.forEach(c => {
            if (c.startDate) cycleMap.set(c.startDate, c);
        });
        
        let filtered = Array.from(cycleMap.values())
            .sort((a, b) => a.startDate.localeCompare(b.startDate)); // Chronological for charts

        if (timeRange === '3M') {
            const threeMonthsAgo = new Date();
            threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
            filtered = filtered.filter(c => new Date(c.startDate) >= threeMonthsAgo);
        } else if (timeRange === '6M') {
            const sixMonthsAgo = new Date();
            sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
            filtered = filtered.filter(c => new Date(c.startDate) >= sixMonthsAgo);
        }

        return filtered.map(c => ({
            date: new Date(c.startDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
            risk: Math.round(c.endoScore || 0),
            cycle: c.cycleLength || 28,
            period: c.periodDuration || 5,
            fullDate: c.startDate
        }));
    };

    const chartData = getChartData();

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

            let nextY = 95;

            // Gather and Dedup cycles
            const rawAllCycles = [...cycleHistory, currentCycle].filter(Boolean);
            const cycleMap = new Map();
            rawAllCycles.forEach(c => {
                if (c.startDate) cycleMap.set(c.startDate, c);
            });
            const uniqueCycles = Array.from(cycleMap.values())
                .sort((a, b) => b.startDate.localeCompare(a.startDate))
                .slice(0, 6);

            uniqueCycles.forEach((cycle, index) => {
                const pageHeight = doc.internal.pageSize.getHeight();
                const pageWidth = doc.internal.pageSize.getWidth();

                // Check if page break is needed before a new cycle
                if (nextY > pageHeight - 60) {
                    doc.addPage();
                    nextY = 20;
                }

                // Cycle Header
                doc.setFontSize(14); doc.setTextColor(45, 27, 105); doc.setFont('helvetica', 'bold');
                doc.setDrawColor(200, 200, 200);
                doc.line(14, nextY - 5, pageWidth - 14, nextY - 5);

                doc.text(`Menstrual Cycle: ${cycle.startDate}`, 14, nextY);
                nextY += 8;

                // Cycle Score
                doc.setFontSize(11); doc.setTextColor(0); doc.setFont('helvetica', 'normal');
                if (cycle.endoScore !== undefined && cycle.endoScore !== null) {
                    doc.text(`Endometriosis Risk Score: ${Math.round(cycle.endoScore)}% (${cycle.riskLevel || 'Unknown'} Risk)`, 14, nextY);
                } else {
                    doc.text(`Endometriosis Risk Score: Not calculated yet`, 14, nextY);
                }
                nextY += 10; // Add space after score

                // Risk Factors (SHAP)
                const totalRiskScore = Math.round(cycle.endoScore || 0);
                const rawRiskFactors = cycle.shapMarkers || [];
                const positiveLogOddsSum = rawRiskFactors.reduce((acc: any, m: any) => m.impact > 0 ? acc + m.impact : acc, 0);

                const mapImpactToPercent = (impact: number) => {
                    if (positiveLogOddsSum <= 0.0001) return 0;
                    return Math.round((impact / positiveLogOddsSum) * totalRiskScore);
                };

                const riskFactors = rawRiskFactors.filter((m: any) => Math.abs(mapImpactToPercent(m.impact)) > 0);
                
                if (riskFactors.length > 0) {
                    doc.setFontSize(11); doc.setFont('helvetica', 'bold');
                    doc.text('Key Risk Factors Identified', 14, nextY);

                    const factorsTable = riskFactors.map((m: any) => {
                        const val = mapImpactToPercent(m.impact);
                        return [m.name, val > 0 ? `+${val}%` : `${val}%`];
                    });

                    autoTable(doc, {
                        startY: nextY + 3,
                        head: [['Reported Symptom / Factor', 'Clinical Impact']],
                        body: factorsTable,
                        theme: 'plain',
                        styles: { lineColor: [200, 200, 200], lineWidth: 0.1, fontSize: 9 },
                        headStyles: { fillColor: [245, 245, 245], textColor: [0, 0, 0], fontStyle: 'bold' }
                    });
                    nextY = (doc as any).lastAutoTable.finalY + 15;
                } else {
                    nextY += 5;
                }

                // Extract Timeline Data specifically for this cycle
                let timelineData: Record<string, { flow?: string, spotting?: boolean, symptoms: string[] }> = {};

                (cycle.periodDays || []).forEach((d: string) => {
                    if (!timelineData[d]) timelineData[d] = { symptoms: [] };
                    if (!timelineData[d].flow) timelineData[d].flow = 'period';
                });

                (cycle.spottingDays || []).forEach((d: string) => {
                    if (!timelineData[d]) timelineData[d] = { symptoms: [] };
                    timelineData[d].spotting = true;
                });

                if (cycle.days) {
                    Object.entries(cycle.days).forEach(([d, info]: [string, any]) => {
                        if (!timelineData[d]) timelineData[d] = { symptoms: [] };
                        if (info.flow) timelineData[d].flow = info.flow;
                        if (info.symptoms && Array.isArray(info.symptoms)) {
                            timelineData[d].symptoms = [...new Set([...timelineData[d].symptoms, ...info.symptoms])];
                        }
                    });
                }

                const sortedDates = Object.keys(timelineData).sort((a, b) => b.localeCompare(a));

                const tableRows = sortedDates.map(d => {
                    const day = timelineData[d];
                    let flowType = 'No Bleeding';

                    if (day.flow && day.flow !== 'none') {
                        if (day.flow === 'period') flowType = 'Period (Unspecified)';
                        else flowType = day.flow.charAt(0).toUpperCase() + day.flow.slice(1) + ' Flow';
                    } else if (day.spotting) {
                        flowType = 'Spotting';
                    }

                    const symptomStr = day.symptoms.length > 0 ? day.symptoms.join(', ') : '-';
                    return [d, flowType, symptomStr];
                });

                if (tableRows.length > 0) {
                    if (nextY > pageHeight - 40) { doc.addPage(); nextY = 20; }

                    doc.setFontSize(11); doc.setTextColor(0); doc.setFont('helvetica', 'bold');
                    doc.text('Daily Clinical Log', 14, nextY);

                    autoTable(doc, {
                        startY: nextY + 3,
                        head: [['Date', 'Bleeding / Flow', 'Reported Symptoms']],
                        body: tableRows,
                        theme: 'plain',
                        styles: { lineColor: [200, 200, 200], lineWidth: 0.1, fontSize: 9 },
                        headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' }
                    });
                    nextY = (doc as any).lastAutoTable.finalY + 20;
                } else {
                    doc.setFontSize(10); doc.setFont('helvetica', 'italic'); doc.setTextColor(150);
                    doc.text('No symptom or bleeding data recorded for this cycle.', 14, nextY);
                    nextY += 20;
                }
            });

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
                    {timeRange === '1M' ? (
                        <>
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
                                            Current Cycle Snapshot
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {(() => {
                                const xStatus = currentCycle?.xaiStatus || 'ready';
                                const sMarkers = currentCycle?.shapMarkers || [];

                                if (xStatus === 'pending') {
                                    return (
                                        <div className="premium-card xai-status-card pending">
                                            <div className="xai-status-flex">
                                                <div className="pulse-loader"></div>
                                                <p>AI is analyzing your patterns... Refreshing shortly.</p>
                                            </div>
                                        </div>
                                    );
                                }

                                if (xStatus === 'error') {
                                    return (
                                        <div className="premium-card xai-status-card error">
                                            <p>⚠️ Deep Analysis temporarily unavailable. Please try logging symptoms again.</p>
                                        </div>
                                    );
                                }

                                if (sMarkers && sMarkers.length > 0) {
                                    return (
                                        <div className="premium-card">
                                            <div className="xai-lite-section" style={{ borderTop: 'none', marginTop: 0, paddingTop: 0 }}>
                                                <h5 className="xai-title">FACTORS INCREASING RISK</h5>
                                                <div className="shap-list">
                                                    {(() => {
                                                        const cScore = Math.round(currentCycle?.endoScore || 0);
                                                        const posSum = sMarkers.reduce((acc: any, m: any) => m.impact > 0 ? acc + m.impact : acc, 0);
                                                        
                                                        const mapImpactToPercent = (impact: number) => {
                                                            if (posSum <= 0.0001) return 0;
                                                            return Math.round((impact / posSum) * cScore);
                                                        };

                                                        return sMarkers
                                                            .filter((m: any) => Math.abs(mapImpactToPercent(m.impact)) > 0)
                                                            .slice(0, 5)
                                                            .map((m: any, i: number) => {
                                                                const val = mapImpactToPercent(m.impact);
                                                                return (
                                                                    <div key={i} className="shap-item">
                                                                        <div className="shap-label-row">
                                                                            <span className="symptom-name">{m.name}</span>
                                                                            <span className={`symptom-impact ${val > 0 ? 'impact-txt-pos' : 'impact-txt-neg'}`}>
                                                                                {val > 0 ? '+' : ''}{val}%
                                                                            </span>
                                                                        </div>
                                                                        <div className="impact-bar-track">
                                                                            <div
                                                                                className={`impact-bar-fill ${val > 0 ? 'impact-pos' : 'impact-neg'}`}
                                                                                style={{ width: `${Math.min(Math.abs(val) * 2, 100)}%` }}
                                                                            />
                                                                        </div>
                                                                    </div>
                                                                );
                                                            });
                                                    })()}
                                                </div>
                                                <p className="xai-footer">Impact values based on SHAP (SHapley Additive exPlanations) AI calculations.</p>
                                            </div>
                                        </div>
                                    );
                                }
                                return null;
                            })()}
                        </>
                    ) : (
                        <>
                            <div className="premium-card chart-card">
                                <h3 className="chart-title">Risk Trend Analysis</h3>
                                <div className="chart-container">
                                    <ResponsiveContainer width="100%" height={220}>
                                        <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                            <defs>
                                                <linearGradient id="colorRisk" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor="#41295a" stopOpacity={0.8}/>
                                                    <stop offset="95%" stopColor="#41295a" stopOpacity={0}/>
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eee" />
                                            <XAxis dataKey="date" fontSize={10} axisLine={false} tickLine={false} />
                                            <YAxis domain={[0, 100]} fontSize={10} axisLine={false} tickLine={false} />
                                            <Tooltip 
                                                contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                                            />
                                            <Area 
                                                type="monotone" 
                                                dataKey="risk" 
                                                name="Risk %"
                                                stroke="#41295a" 
                                                fillOpacity={1} 
                                                fill="url(#colorRisk)" 
                                                strokeWidth={3}
                                            />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div>
                                <p className="chart-desc">Historical data analysis for the selected period.</p>
                            </div>

                            <div className="premium-card chart-card">
                                <h3 className="chart-title">Cycle Consistency</h3>
                                <div className="chart-container">
                                    <ResponsiveContainer width="100%" height={200}>
                                        <LineChart data={chartData}>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eee" />
                                            <XAxis dataKey="date" fontSize={10} axisLine={false} tickLine={false} />
                                            <YAxis fontSize={10} axisLine={false} tickLine={false} />
                                            <Tooltip contentStyle={{ borderRadius: '12px', border: 'none' }} />
                                            <Legend wrapperStyle={{ fontSize: '10px', paddingTop: '10px' }} />
                                            <Line type="monotone" dataKey="cycle" name="Cycle Length" stroke="#4a148c" strokeWidth={2} dot={{ r: 4 }} />
                                            <Line type="monotone" dataKey="period" name="Period Days" stroke="#ec407a" strokeWidth={2} dot={{ r: 4 }} />
                                        </LineChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>
                        </>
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
                            <IonIcon icon={medkitOutline} />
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

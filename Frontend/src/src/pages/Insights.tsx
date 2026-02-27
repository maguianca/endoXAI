import React from 'react';
import { IonPage, IonContent } from '@ionic/react';
import './Insights.css';

const Insights: React.FC = () => {
    return (
        <IonPage>
            <IonContent className="insights-background">
                <div className="insights-header">
                    <h1>Insights</h1>
                </div>
                <div className="insights-content">
                    <div className="insights-card">
                        <h3>Average cycle length</h3>
                        <span className="insights-value">—</span>
                    </div>
                    <div className="insights-card">
                        <h3>Average period duration</h3>
                        <span className="insights-value">—</span>
                    </div>
                    <div className="insights-card">
                        <h3>Common symptoms</h3>
                        <span className="insights-value">No data yet</span>
                    </div>
                </div>
            </IonContent>
        </IonPage>
    );
};

export default Insights;

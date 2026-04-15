import React, { useEffect } from 'react';
import { Redirect, Route, Switch } from 'react-router-dom';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
    IonApp, IonRouterOutlet, IonTabs, IonTabBar, IonTabButton,
    IonIcon, IonLabel, setupIonicReact
} from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { homeOutline, pulseOutline, calendarOutline, personOutline } from 'ionicons/icons';

import Home from './pages/Home';
import Insights from './pages/Insights';
import Calendar from './pages/Calendar';
import Profile from './pages/Profile';
import Login from './pages/Login';
import SignUp from './pages/SignUp';
import SignIn from './pages/SignIn';
import LogSymptoms from './pages/LogSymptoms';
import { AuthProvider } from './AuthContext';
import { CycleProvider } from './contexts/CycleContext';
import { useAuth } from './useAuth';

import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';
// import '@ionic/react/css/palettes/dark.system.css';
import './theme/variables.css';
import './index.css'; // ✨ NEW: Activăm Refitting-ul de Design! ✨

setupIonicReact();

const AppRoutes: React.FC = () => {
    const { isLoggedIn } = useAuth();

    useEffect(() => {
        const setupNotifications = async () => {
            if (!isLoggedIn) return;
            try {
                // Request push permissions from user
                const permStatus = await LocalNotifications.requestPermissions();
                if (permStatus.display === 'granted') {
                    // Schedule daily at 12:00
                    await LocalNotifications.schedule({
                        notifications: [
                            {
                                title: 'EndoXAI Reminder',
                                body: '🌸 Log your symptoms to help EndoXAI score stay accurate!',
                                id: 1,
                                schedule: {
                                    on: { hour: 12, minute: 0 },
                                    repeats: true,
                                },
                                smallIcon: 'ic_stat_onesignal_default', // standard fallback icon
                            }
                        ]
                    });
                    console.log('Daily symptom reminder scheduled for 12:00 PM.');
                }
            } catch (e) {
                console.error('Local notifications setup failed:', e);
            }
        };

        setupNotifications();
    }, [isLoggedIn]);

    return (
        <IonReactRouter>
            <Switch>
                <Route exact path="/login">
                    {isLoggedIn ? <Redirect to="/home" /> : <Login />}
                </Route>
                <Route exact path="/signup">
                    {isLoggedIn ? <Redirect to="/home" /> : <SignUp />}
                </Route>
                <Route exact path="/signin">
                    {isLoggedIn ? <Redirect to="/home" /> : <SignIn />}
                </Route>

                <Route>
                    {!isLoggedIn ? (
                        <Redirect to="/login" />
                    ) : (
                        <IonTabs>
                            <IonRouterOutlet>
                                <Route exact path="/home" component={Home} />
                                <Route exact path="/insights" component={Insights} />
                                <Route exact path="/calendar" component={Calendar} />
                                <Route exact path="/profile" component={Profile} />
                                <Route exact path="/log-symptoms" component={LogSymptoms} />
                                <Route exact path="/">
                                    <Redirect to="/home" />
                                </Route>
                            </IonRouterOutlet>

                            <IonTabBar slot="bottom" className="custom-tab-bar">
                                <IonTabButton tab="home" href="/home">
                                    <IonIcon icon={homeOutline} />
                                    <IonLabel>Home</IonLabel>
                                </IonTabButton>
                                <IonTabButton tab="insights" href="/insights">
                                    <IonIcon icon={pulseOutline} />
                                    <IonLabel>Insights</IonLabel>
                                </IonTabButton>

                                <IonTabButton tab="calendar" href="/calendar">
                                    <IonIcon icon={calendarOutline} />
                                    <IonLabel>Calendar</IonLabel>
                                </IonTabButton>
                                <IonTabButton tab="profile" href="/profile">
                                    <IonIcon icon={personOutline} />
                                    <IonLabel>Profile</IonLabel>
                                </IonTabButton>
                            </IonTabBar>
                        </IonTabs>
                    )}
                </Route>
            </Switch>
        </IonReactRouter>
    );
};

const App: React.FC = () => (
    <IonApp>
        <AuthProvider>
            <CycleProvider>
                <AppRoutes />
            </CycleProvider>
        </AuthProvider>
    </IonApp>
);

export default App;

import React from 'react';
import { IonPage, IonContent } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import './Login.css';

const Login: React.FC = () => {
    const history = useHistory();

    React.useEffect(() => {
        document.body.classList.add('auth-theme');
        const themeColorMeta = document.querySelector('meta[name="theme-color"]');
        if (themeColorMeta) themeColorMeta.setAttribute('content', '#11082E');
        
        // ✨ Capacitor StatusBar Handling (for iPhone native)
        try {
            import('@capacitor/status-bar').then(({ StatusBar }) => {
                StatusBar.setBackgroundColor({ color: '#11082E' }).catch(() => {});
                StatusBar.setStyle({ style: import('@capacitor/status-bar').then(m => m.Style.Dark) as any }).catch(() => {});
            });
        } catch (e) {}

        return () => {
            document.body.classList.remove('auth-theme');
            if (themeColorMeta) themeColorMeta.setAttribute('content', '#FFF8F0');
            try {
                import('@capacitor/status-bar').then(({ StatusBar }) => {
                    StatusBar.setBackgroundColor({ color: '#FFF8F0' }).catch(() => {});
                    StatusBar.setStyle({ style: import('@capacitor/status-bar').then(m => m.Style.Light) as any }).catch(() => {});
                });
            } catch (e) {}
        };
    }, []);

    return (
        <IonPage className="auth-theme-page" style={{ backgroundColor: '#11082E' }}>
            <IonContent className="auth-background" scrollY={true} fullscreen={true}>
                <div className="auth-container">

                    {/* Hero — Logo + Brand */}
                    <div className="auth-hero">
                        <img src="/Designer.png" alt="endoXAI" className="auth-logo-img" />
                    </div>

                    {/* Card */}
                    <div className="auth-card">
                        <div className="auth-card-handle" />
                        <h2 className="auth-title">Welcome to EndoXAI!</h2>
                        <p className="auth-subtitle">
                            Stay informed about your period dates, symptoms, and
                            endometriosis patterns. Take control of your reproductive
                            health with our AI-powered companion.
                        </p>

                        <button
                            className="auth-btn-primary"
                            onClick={() => history.push('/signup')}
                        >
                            <span className="auth-btn-icon">✦</span>
                            Sign up with Email
                        </button>

                        <div className="auth-divider">
                            <span>or</span>
                        </div>

                        <p className="auth-switch-text">
                            Already have an account?{' '}
                            <button
                                className="auth-switch-link"
                                onClick={() => history.push('/signin')}
                            >
                                Sign in
                            </button>
                        </p>
                    </div>

                </div>
            </IonContent>
        </IonPage>
    );
};

export default Login;

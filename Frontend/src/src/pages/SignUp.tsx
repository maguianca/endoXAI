import React, { useState } from 'react';
import { IonPage, IonContent, IonIcon } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import { personOutline, mailOutline, lockClosedOutline, sparklesOutline } from 'ionicons/icons';
import api from '../firebaseConfig';
import { useAuth } from '../useAuth';
import './Login.css';

const SignUp: React.FC = () => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const history = useHistory();
    const { login } = useAuth();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const result = await api.signup(name, email, password);
            login(result.uid, result.name, result.email);
            history.replace('/home');
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Something went wrong';
            if (message.includes('auth/email-already-in-use')) {
                setError('This email is already registered.');
            } else if (message.includes('auth/weak-password')) {
                setError('Password should be at least 6 characters.');
            } else if (message.includes('auth/invalid-email')) {
                setError('Please enter a valid email address.');
            } else {
                setError(message);
            }
        } finally {
            setLoading(false);
        }
    };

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
                        <h2 className="auth-title">Create Account</h2>
                        <p className="auth-subtitle">
                            Start tracking your endometriosis journey today.
                        </p>

                        {error && <div className="auth-error">{error}</div>}

                        <form className="auth-form" onSubmit={handleSubmit}>
                            <div className="auth-field">
                                <label className="auth-label" htmlFor="signup-name">Name</label>
                                <div className="auth-input-wrapper">
                                    <IonIcon icon={personOutline} className="auth-input-icon" />
                                    <input
                                        id="signup-name"
                                        type="text"
                                        className="auth-input"
                                        placeholder="Your name"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="auth-field">
                                <label className="auth-label" htmlFor="signup-email">Email</label>
                                <div className="auth-input-wrapper">
                                    <IonIcon icon={mailOutline} className="auth-input-icon" />
                                    <input
                                        id="signup-email"
                                        type="email"
                                        className="auth-input"
                                        placeholder="your@email.com"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="auth-field">
                                <label className="auth-label" htmlFor="signup-password">Password</label>
                                <div className="auth-input-wrapper">
                                    <IonIcon icon={lockClosedOutline} className="auth-input-icon" />
                                    <input
                                        id="signup-password"
                                        type="password"
                                        className="auth-input"
                                        placeholder="••••••••"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>

                            <button type="submit" className="auth-btn-primary" disabled={loading}>
                                {loading ? (
                                    <div className="auth-spinner" />
                                ) : (
                                    <>
                                        <IonIcon icon={sparklesOutline} className="auth-btn-icon" />
                                        Create Account
                                    </>
                                )}
                            </button>
                        </form>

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

export default SignUp;

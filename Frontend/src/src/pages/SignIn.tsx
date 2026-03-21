import React, { useState } from 'react';
import { IonPage, IonContent } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import api from '../firebaseConfig';
import { useAuth } from '../useAuth';
import './Login.css';

const SignIn: React.FC = () => {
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
            const result = await api.signin(email, password);
            login(result.uid, result.name, result.email);
            history.replace('/home');
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Something went wrong';
            // Make Firebase error messages more user-friendly
            if (message.includes('auth/user-not-found') || message.includes('auth/invalid-credential')) {
                setError('No account found with this email or incorrect password.');
            } else if (message.includes('auth/wrong-password')) {
                setError('Incorrect password.');
            } else if (message.includes('auth/invalid-email')) {
                setError('Please enter a valid email address.');
            } else if (message.includes('auth/too-many-requests')) {
                setError('Too many failed attempts. Please try again later.');
            } else {
                setError(message);
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <IonPage>
            <IonContent className="login-background" scrollY={true}>
                <div className="login-container">

                    {/*Logo*/}
                    <div className="login-logo-section">
                        <img src="/logo.png" alt="endoXAI" className="login-logo-img" />
                    </div>

                    {/*Sign In card*/}
                    <div className="login-card">
                        <h1 className="login-welcome-title">Welcome Back!</h1>
                        <p className="login-description">
                            Sign in to continue your journey.
                        </p>

                        {/*Error message */}
                        {error && <div className="login-error">{error}</div>}

                        <form className="login-form" onSubmit={handleSubmit}>
                            <div className="login-field">
                                <label className="login-label" htmlFor="signin-email">Email</label>
                                <input
                                    id="signin-email"
                                    type="email"
                                    className="login-input"
                                    placeholder="your@email.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                />
                            </div>

                            <div className="login-field">
                                <label className="login-label" htmlFor="signin-password">Password</label>
                                <input
                                    id="signin-password"
                                    type="password"
                                    className="login-input"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                />
                            </div>

                            <button type="submit" className="login-btn-primary" disabled={loading}>
                                {loading ? 'Signing in...' : 'Sign In'}
                            </button>
                        </form>

                        {/* Divider */}
                        <div className="login-divider">
                            <span>or</span>
                        </div>

                        <p className="login-switch-text">
                            Don't have an account?{' '}
                            <button
                                className="login-switch-link"
                                onClick={() => history.push('/signup')}
                            >
                                Sign up
                            </button>
                        </p>
                    </div>

                </div>
            </IonContent>
        </IonPage>
    );
};

export default SignIn;

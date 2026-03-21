import React, { useState } from 'react';
import { IonPage, IonContent } from '@ionic/react';
import { useHistory } from 'react-router-dom';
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
            // Make Firebase error messages more user-friendly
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

    return (
        <IonPage>
            <IonContent className="login-background" scrollY={true}>
                <div className="login-container">

                    {/*Logo*/}
                    <div className="login-logo-section">
                        <img src="/logo.png" alt="endoAI" className="login-logo-img" />
                    </div>

                    {/*Sign Up card*/}
                    <div className="login-card">
                        <h1 className="login-welcome-title">Create Account</h1>
                        <p className="login-description">
                            Start tracking your endometriosis journey today.
                        </p>

                        {/* Error message */}
                        {error && <div className="login-error">{error}</div>}

                        <form className="login-form" onSubmit={handleSubmit}>
                            <div className="login-field">
                                <label className="login-label" htmlFor="signup-name">Name</label>
                                <input
                                    id="signup-name"
                                    type="text"
                                    className="login-input"
                                    placeholder="Your name"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    required
                                />
                            </div>

                            <div className="login-field">
                                <label className="login-label" htmlFor="signup-email">Email</label>
                                <input
                                    id="signup-email"
                                    type="email"
                                    className="login-input"
                                    placeholder="your@email.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                />
                            </div>

                            <div className="login-field">
                                <label className="login-label" htmlFor="signup-password">Password</label>
                                <input
                                    id="signup-password"
                                    type="password"
                                    className="login-input"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                />
                            </div>

                            <button type="submit" className="login-btn-primary" disabled={loading}>
                                {loading ? 'Creating...' : 'Create Account'}
                            </button>
                        </form>

                        {/* Divider */}
                        <div className="login-divider">
                            <span>or</span>
                        </div>

                        <p className="login-switch-text">
                            Already have an account?{' '}
                            <button
                                className="login-switch-link"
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

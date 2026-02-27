import React from 'react';
import { IonPage, IonContent } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import './Login.css';

const Login: React.FC = () => {
    const history = useHistory();

    return (
        <IonPage>
            <IonContent className="login-background" scrollY={true}>
                <div className="login-container">

                    {/*Logo*/}
                    <div className="login-logo-section">
                        <img src="/logo.png" alt="endoAI" className="login-logo-img" />
                    </div>

                    {/*Welcome card*/}
                    <div className="login-card">
                        <h1 className="login-welcome-title">
                            Welcome to endo<span className="login-highlight">AI</span>!
                        </h1>
                        <p className="login-description">
                            Stay informed about your period dates, symptoms, and
                            endometriosis patterns. Take control of your reproductive
                            health with our intuitive AI-powered tool.
                        </p>

                        {/*Sign up with Email*/}
                        <button
                            className="login-btn-primary"
                            onClick={() => history.push('/signup')}
                        >
                            Sign up with Email
                        </button>

                        <div className="login-divider">
                            <span>or</span>
                        </div>

                        {/* Already have account */}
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

export default Login;

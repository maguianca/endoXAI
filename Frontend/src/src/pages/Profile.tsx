import React, { useState, useEffect } from 'react';
import { IonPage, IonContent, IonIcon, IonModal, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton } from '@ionic/react';
import { 
    personOutline, 
    analyticsOutline, 
    notificationsOutline, 
    lockClosedOutline, 
    logOutOutline,
    chevronForwardOutline,
    closeOutline
} from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { useAuth } from '../useAuth';
import { firebaseAuth, signOut } from '../firebase';
import api from '../firebaseConfig';
import './Profile.css';

interface ProfileData {
    age: string;
    height: string;
    weight: string;
    notifications: boolean;
}

const Profile: React.FC = () => {
    const history = useHistory();
    const { uid, name, email, logout } = useAuth();
    const [profile, setProfile] = useState<ProfileData>({
        age: '—',
        height: '—',
        weight: '—',
        notifications: false,
    });
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [showPrivacy, setShowPrivacy] = useState(false);


    useEffect(() => {
        if (!uid) return;
        const loadData = async () => {
            try {
                const data = await api.getUserProfile(uid);
                const p = data.profile || {};
                setProfile({
                    age: p.age || '—',
                    height: p.height || '—',
                    weight: p.weight || '—',
                    notifications: p.notifications ?? false,
                });
            } catch (err) {
                console.error('Failed to load profile:', err);
            } finally {
                setLoading(false);
            }
        };
        loadData();
    }, [uid]);

    const handleLogout = async () => {
        await signOut(firebaseAuth);
        await logout();
        history.replace('/login');
    };

    const handleSave = async () => {
        if (!uid) return;
        setSaving(true);
        try {
            await api.updateProfile(uid, {
                age: profile.age,
                height: profile.height,
                weight: profile.weight,
                notifications: profile.notifications
            });
            setEditing(false);
        } catch (err) {
            console.error('Update error:', err);
        } finally {
            setSaving(false);
        }
    };

    const updateField = (key: keyof ProfileData, val: string) => {
        setProfile(prev => ({ ...prev, [key]: val }));
    };

    const toggleNotifications = async () => {
        if (!uid) return;
        const newStatus = !profile.notifications;
        setProfile(prev => ({ ...prev, notifications: newStatus }));
        try {
            await api.updateProfile(uid, { notifications: newStatus });
        } catch (err) {
            console.error('Failed to toggle notifications:', err);
        }
    };



    return (
        <IonPage>
            <IonContent className="endo-background" scrollY={true}>
                
                {/* ── Top Hero Area ── */}
                <div className="profile-hero">
                    <div className="profile-avatar-wrapper">
                         <img 
                            src="/avatar.png" 
                            alt="Profile" 
                        />
                    </div>


                    <h1 className="profile-name">{name || 'Anca'}</h1>
                    <p className="profile-email">{email || 'maguiancaelena@gmail.com'}</p>
                </div>

                {/* ── Stats Bar ── */}
                <div className="profile-stats-bar">
                    <div className="profile-stat-item">
                        {editing ? (
                            <input 
                                className="stat-input" 
                                value={profile.age} 
                                onChange={e => updateField('age', e.target.value)}
                            />
                        ) : (
                            <span className="stat-val">{profile.age}</span>
                        )}
                        <span className="stat-lbl">Age</span>
                    </div>
                    <div className="profile-stat-item">
                        {editing ? (
                            <input 
                                className="stat-input" 
                                value={profile.height} 
                                onChange={e => updateField('height', e.target.value)}
                            />
                        ) : (
                            <span className="stat-val">{profile.height}</span>
                        )}
                        <span className="stat-lbl">cm</span>
                    </div>
                    <div className="profile-stat-item">
                        {editing ? (
                            <input 
                                className="stat-input" 
                                value={profile.weight} 
                                onChange={e => updateField('weight', e.target.value)}
                            />
                        ) : (
                            <span className="stat-val">{profile.weight}</span>
                        )}
                        <span className="stat-lbl">kg</span>
                    </div>
                </div>


                {/* ── Bottom Content ── */}
                <div className="profile-content">
                    
                    {/* Account Section */}
                    <p className="profile-section-label">Account</p>
                    <div className="profile-menu-card">
                        <div className="profile-menu-item" onClick={() => editing ? handleSave() : setEditing(true)}>
                            <div className="menu-icon-box" style={editing ? { background: 'var(--plum)', color: 'white' } : {}}>
                                <IonIcon icon={personOutline} />
                            </div>
                            <div className="menu-text-box">
                                <p className="menu-title">{editing ? (saving ? 'Saving...' : 'Save Changes') : 'Personal Info'}</p>
                                <p className="menu-subtitle">{editing ? 'Tap to confirm updates' : 'Edit your details'}</p>
                            </div>
                            {!editing && <IonIcon icon={chevronForwardOutline} className="menu-arrow" />}
                        </div>

                        <div className="profile-menu-item" onClick={() => history.push('/insights')}>
                            <div className="menu-icon-box" style={{ background: 'rgba(195, 90, 121, 0.08)', color: '#C35A79' }}>
                                <IonIcon icon={analyticsOutline} />
                            </div>
                            <div className="menu-text-box">
                                <p className="menu-title">My Health Data</p>
                                <p className="menu-subtitle">Cycle history & logs</p>
                            </div>
                            <IonIcon icon={chevronForwardOutline} className="menu-arrow" />
                        </div>
                    </div>

                    {/* Preferences Section */}
                    <p className="profile-section-label">Preferences</p>
                    <div className="profile-menu-card">
                        <div className="profile-menu-item">
                            <div className="menu-icon-box" style={{ background: 'rgba(232, 160, 191, 0.08)', color: '#A4215B' }}>
                                <IonIcon icon={notificationsOutline} />
                            </div>
                            <div className="menu-text-box">
                                <p className="menu-title">Notifications</p>
                                <p className="menu-subtitle">Period & symptom reminders</p>
                            </div>
                            <label className="toggle-switch">
                                <input 
                                    type="checkbox" 
                                    checked={profile.notifications} 
                                    onChange={toggleNotifications}
                                />
                                <span className="slider"></span>
                            </label>
                        </div>
                        <div className="profile-menu-item" onClick={() => setShowPrivacy(true)}>
                            <div className="menu-icon-box" style={{ background: 'rgba(212, 160, 23, 0.08)', color: '#D4A017' }}>
                                <IonIcon icon={lockClosedOutline} />
                            </div>
                            <div className="menu-text-box">
                                <p className="menu-title">Privacy & Security</p>
                                <p className="menu-subtitle">Data & permissions</p>
                            </div>
                            <IonIcon icon={chevronForwardOutline} className="menu-arrow" />
                        </div>
                    </div>

                    <IonModal isOpen={showPrivacy} onDidDismiss={() => setShowPrivacy(false)} className="privacy-modal">
                        <IonHeader>
                            <IonToolbar>
                                <IonTitle>Privacy & Security</IonTitle>
                                <IonButtons slot="end">
                                    <IonButton onClick={() => setShowPrivacy(false)}>
                                        <IonIcon icon={closeOutline} />
                                    </IonButton>
                                </IonButtons>
                            </IonToolbar>
                        </IonHeader>
                        <IonContent className="ion-padding privacy-content-modal">
                            <div className="privacy-info-stack">
                                <div className="p-info-item">
                                    <h4 className="p-info-title">Secure Authentication</h4>
                                    <p className="p-info-text">We use Google Firebase Auth to ensure your password and account data are protected by modern encryption standards (SSL/TLS).</p>
                                </div>
                                <div className="p-info-item">
                                    <h4 className="p-info-title">Private AI Processing</h4>
                                    <p className="p-info-text">Medical data is processed on a private server using our CatBoost model. This data is not shared with any third parties.</p>
                                </div>
                                <div className="p-info-item">
                                    <h4 className="p-info-title">XAI Transparency</h4>
                                    <p className="p-info-text">We use SHAP (SHapley Additive exPlanations) values to ensure full transparency of your risk score without compromising raw data confidentiality.</p>
                                </div>
                                <div className="p-info-item">
                                    <h4 className="p-info-title">Data Control</h4>
                                    <p className="p-info-text">You are the sole owner of your data. You can update or monitor your cycle history at any time through the Insights and Calendar screens.</p>
                                </div>
                            </div>
                        </IonContent>
                    </IonModal>

                    {/* Action Section */}
                    <button className="profile-logout-btn" onClick={handleLogout}>
                        <IonIcon icon={logOutOutline} />
                        Logout
                    </button>

                </div>
            </IonContent>
        </IonPage>
    );
};

export default Profile;

import React, { useState, useEffect } from 'react';
import { IonPage, IonContent, IonIcon } from '@ionic/react';
import { logOutOutline, createOutline, checkmarkCircleOutline } from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { useAuth } from '../useAuth';
import api from '../firebaseConfig';
import './Profile.css';

interface ProfileData {
    age: string;
    height: string;
    weight: string;
    cycleLength: string;
    endoScore: string;
    notifications: boolean;
}

const EMPTY_PROFILE: ProfileData = {
    age: '',
    height: '',
    weight: '',
    cycleLength: '',
    endoScore: '',
    notifications: false,
};

const FIELD_CONFIG = [
    { key: 'age', label: 'Age', placeholder: 'e.g. 25', suffix: ' years', editable: true },
    { key: 'height', label: 'Height', placeholder: 'e.g. 165 cm', suffix: '', editable: true },
    { key: 'weight', label: 'Body weight', placeholder: 'e.g. 58 kg', suffix: '', editable: true },
    { key: 'cycleLength', label: 'Average cycle length', placeholder: '', suffix: ' days', editable: false },
    { key: 'endoScore', label: 'Endometriosis score', placeholder: '', suffix: '', editable: false },
];

const Profile: React.FC = () => {
    const history = useHistory();
    const { uid, name, email, logout } = useAuth();
    const [editing, setEditing] = useState(false);
    const [profile, setProfile] = useState<ProfileData>(EMPTY_PROFILE);
    const [saving, setSaving] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');

    // Load profile + cycle stats from backend on mount
    useEffect(() => {
        if (!uid) return;
        const loadData = async () => {
            try {
                // Load user profile
                const data = await api.getUserProfile(uid);
                const p = data.profile || {};

                // Load cycle history for avg stats
                let avgCycle = '';
                try {
                    const historyData = await api.getCycleHistory(uid);
                    if (historyData.avgCycleLength) {
                        avgCycle = String(historyData.avgCycleLength);
                    }
                } catch { /* no cycle data yet */ }

                // Fallback: if no closed cycles, use current cycle day count
                if (!avgCycle) {
                    try {
                        const current = await api.getCurrentCycle(uid);
                        if (current.hasCycle && current.currentCycleDay) {
                            avgCycle = String(current.currentCycleDay);
                        }
                    } catch { /* no current cycle */ }
                }

                setProfile({
                    age: p.age || '',
                    height: p.height || '',
                    weight: p.weight || '',
                    cycleLength: avgCycle,
                    endoScore: p.endoScore || '',
                    notifications: p.notifications ?? false,
                });
            } catch (err) {
                console.error('Failed to load profile:', err);
            }
        };
        loadData();
    }, [uid]);

    const handleLogout = async () => {
        await logout();
        history.replace('/login');
    };

    const handleSave = async () => {
        if (!uid) return;
        setSaving(true);
        setSuccessMsg('');
        try {
            await api.updateProfile(uid, {
                age: profile.age,
                height: profile.height,
                weight: profile.weight,
                notifications: profile.notifications,
            });
            setEditing(false);
            setSuccessMsg('Profile updated!');
            setTimeout(() => setSuccessMsg(''), 3000);
        } catch (err) {
            console.error('Failed to update profile:', err);
        } finally {
            setSaving(false);
        }
    };

    const updateField = (key: string, value: string) => {
        setProfile(prev => ({ ...prev, [key]: value }));
    };

    return (
        <IonPage>
            <IonContent className="profile-background" scrollY={true}>

                {/* ── Avatar & Name ── */}
                <div className="profile-header">
                    <div className="profile-avatar-ring">
                        <img src="/avatar.png" alt="Profile" className="profile-avatar-img" />
                    </div>
                    <h1 className="profile-name">{name || 'User'}</h1>
                    <p className="profile-email">{email || 'No email'}</p>

                    {editing ? (
                        <button className="profile-edit-btn" onClick={handleSave} disabled={saving}>
                            <IonIcon icon={checkmarkCircleOutline} />
                            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                        </button>
                    ) : (
                        <button className="profile-edit-btn" onClick={() => setEditing(true)}>
                            <IonIcon icon={createOutline} />
                            <span>Edit Profile</span>
                        </button>
                    )}
                </div>

                {/* ── Success message ── */}
                {successMsg && <div className="profile-success">{successMsg}</div>}

                {/* ── Info Card ── */}
                <div className="profile-info-card">
                    {FIELD_CONFIG.map((field, index) => (
                        <React.Fragment key={field.key}>
                            <div className="profile-row">
                                <span className="profile-row-label">{field.label}</span>
                                {editing && field.editable ? (
                                    <input
                                        className="profile-row-input"
                                        type="text"
                                        placeholder={field.placeholder}
                                        value={profile[field.key as keyof ProfileData] as string}
                                        onChange={(e) => updateField(field.key, e.target.value)}
                                    />
                                ) : (
                                    <span className="profile-row-value">
                                        {profile[field.key as keyof ProfileData]
                                            ? `${profile[field.key as keyof ProfileData]}${field.suffix}`
                                            : '—'}
                                    </span>
                                )}
                            </div>
                            {index < FIELD_CONFIG.length - 1 && (
                                <div className="profile-gold-divider" />
                            )}
                        </React.Fragment>
                    ))}

                    {/* ── Notifications toggle (last row) ── */}
                    <div className="profile-gold-divider" />
                    <div className="profile-row">
                        <span className="profile-row-label">Notifications</span>
                        <label className={`profile-toggle ${!editing ? 'profile-toggle-disabled' : ''}`}>
                            <input
                                type="checkbox"
                                checked={profile.notifications}
                                disabled={!editing}
                                onChange={() => {
                                    setProfile(prev => ({ ...prev, notifications: !prev.notifications }));
                                }}
                            />
                            <span className="profile-toggle-slider"></span>
                        </label>
                    </div>
                </div>

                {/* ── Log Out Button ── */}
                <div className="profile-logout-wrapper">
                    <button className="profile-logout-btn" onClick={handleLogout}>
                        <IonIcon icon={logOutOutline} className="profile-logout-icon" />
                        <span>Log Out</span>
                    </button>
                </div>

            </IonContent>
        </IonPage>
    );
};

export default Profile;

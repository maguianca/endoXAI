from flask import Flask, request, jsonify
from flask_cors import CORS
import firebase_admin
from firebase_admin import credentials, firestore, auth
import datetime
import os
import pandas as pd
import numpy as np
import shap 
from catboost import CatBoostClassifier
from functools import wraps
import logging
import threading
from dotenv import load_dotenv
load_dotenv()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
app = Flask(__name__)
CORS(app)

PORT = int(os.getenv("FLASK_PORT", 5000))

cred = credentials.Certificate("serviceAccountKey.json")
firebase_admin.initialize_app(cred)
db = firestore.client()

MODEL_PATH = "catboost_model.cbm"
model = None
explainer = None 

SYMPTOMS_FEATURES = [
    "Menstrual pain (Dysmenorrhea)",
    "Painful cramps during period",
    "Fatigue / Chronic fatigue",
    "Heavy / Extreme menstrual bleeding",
    "Painful / Burning pain during sex (Dyspareunia)",
    "Abdominal pain / pressure",
    "Pelvic pain",
    "Ovarian cysts",
    "Painful bowel movements",
    "Menstrual clots",
    "Sharp / Stabbing pain",
    "Cramping",
    "Decreased energy / Exhaustion",
    "Bloating",
    "Lower back pain",
    "Irregular / Missed periods",
    "IBS-like symptoms",
    "Pain / Chronic pain",
    "Cysts (unspecified)",
    "Stomach cramping",
    "Hormonal problems",
    "Extreme / Severe pain",
    "Back pain",
    "Pain after Intercourse",
    "Constipation / Chronic constipation",
    "Painful ovulation",
    "Anxiety",
    "Long menstruation",
    "Abdominal Cramps during Intercourse",
    "Nausea",
    "Digestive / GI problems",
    "Infertility",
    "Vaginal Pain/Pressure",
    "Acne / pimples",
    "Mood swings",
    "Diarrhea"
]


try:
    if os.path.exists(MODEL_PATH):
        model = CatBoostClassifier()
        model.load_model(MODEL_PATH)
        
        # Inițializează explainer cu un sample dummy
        # ca să pre-compileze — reduce latența la primul request
        dummy = pd.DataFrame(
            [np.zeros(len(SYMPTOMS_FEATURES))],
            columns=SYMPTOMS_FEATURES
        )
        explainer = shap.TreeExplainer(model)
        _ = explainer.shap_values(dummy)  # warm-up
        print("✅ CatBoost + SHAP TreeExplainer încărcat")
    else:
        print(f"⚠️ {MODEL_PATH} nu există")
except Exception as e:
    print(f"Eroare la încărcare: {e}")


def require_auth(f):
    """Verify Firebase ID token from Authorization header.
    Injects `token_uid` into kwargs so the route can
    compare it against the uid it is acting on.
    """
    @wraps(f)
    def decorated(*args, **kwargs):
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return jsonify({'error': 'Missing or invalid Authorization header'}), 401
        id_token = auth_header.split(' ', 1)[1]
        try:
            decoded_token = auth.verify_id_token(id_token)
        except auth.ExpiredIdTokenError:
            return jsonify({'error': 'Token has expired. Please sign in again.'}), 401
        except (auth.InvalidIdTokenError, auth.CertificateFetchError, ValueError):
            return jsonify({'error': 'Invalid token'}), 401
        kwargs['token_uid'] = decoded_token['uid']
        return f(*args, **kwargs)
    return decorated


def _assert_owns(token_uid: str, uid: str):
    """Return a 403 response if token owner ≠ requested uid."""
    if token_uid != uid:
        return jsonify({'error': 'Forbidden: you can only access your own data'}), 403
    return None


@app.route('/api/create-profile', methods=['POST'])
@require_auth
def create_profile(token_uid):
    """Create a Firestore profile for a newly signed-up user.
    The Firebase Auth account is created client-side via the Firebase SDK.
    This endpoint only creates the Firestore user document.
    """
    try:
        data = request.get_json()
        name = data.get('name', '').strip()

        # Fetch the user's email from Firebase Auth
        firebase_user = auth.get_user(token_uid)
        email = firebase_user.email or ''

        users_ref = db.collection('users')
        user_ref = users_ref.document(token_uid)

        # Only create if it doesn't already exist
        if user_ref.get().exists:
            return jsonify({
                'message': 'Profile already exists',
                'uid': token_uid,
            }), 200

        user_ref.set({
            'name': name,
            'email': email,
            'createdAt': firestore.SERVER_TIMESTAMP,
            'profile': {
                'age': None,
                'diagnosisDate': None,
            }
        })

        return jsonify({
            'message': 'Profile created successfully',
            'uid': token_uid,
            'name': name,
            'email': email,
        }), 201

    except Exception as e:
        logger.error(f"Create profile error: {e}", exc_info=True)
        return jsonify({'error': 'Internal server error'}), 500


@app.route('/api/verify-token', methods=['POST'])
@require_auth
def verify_token(token_uid):
    """Verify a Firebase ID token and return the user's Firestore profile.
    Called after client-side sign-in to fetch user data.
    """
    try:
        user_doc = db.collection('users').document(token_uid).get()

        if not user_doc.exists:
            return jsonify({'error': 'User profile not found. Please sign up first.'}), 404

        user_data = user_doc.to_dict()

        return jsonify({
            'message': 'Token verified',
            'uid': token_uid,
            'name': user_data.get('name', ''),
            'email': user_data.get('email', ''),
        }), 200

    except Exception as e:
        logger.error(f"Verify token error: {e}", exc_info=True)
        return jsonify({'error': 'Internal server error'}), 500


@app.route('/api/user/<uid>', methods=['GET', 'PUT'])
@require_auth
def user_profile(uid, token_uid):
    """Get or update user profile in Firestore"""
    err = _assert_owns(token_uid, uid)
    if err:
        return err

    if request.method == 'GET':
        try:
            doc = db.collection('users').document(uid).get()
            if doc.exists:
                user_data = doc.to_dict()
                user_data.pop('password', None)
                return jsonify(user_data), 200
            else:
                return jsonify({'error': 'User not found'}), 404
        except Exception as e:
            logger.error(f"Get user profile error: {e}", exc_info=True)
            return jsonify({'error': 'Internal server error'}), 500

    elif request.method == 'PUT':
        try:
            data = request.get_json()
            allowed_fields = ['age', 'height', 'weight', 'notifications']
            profile_update = {}

            for field in allowed_fields:
                if field in data:
                    profile_update[field] = data[field]

            if not profile_update:
                return jsonify({'error': 'No valid fields to update'}), 400

            doc_ref = db.collection('users').document(uid)
            doc = doc_ref.get()

            if not doc.exists:
                return jsonify({'error': 'User not found'}), 404

            # Use dot notation to merge, not overwrite the entire profile object
            update_payload = {f'profile.{k}': v for k, v in profile_update.items()}
            doc_ref.update(update_payload)

            return jsonify({
                'message': 'Profile updated successfully',
                'profile': profile_update
            }), 200

        except Exception as e:
            logger.error(f"Update user profile error: {e}", exc_info=True)
            return jsonify({'error': 'Internal server error'}), 500

                                 
NEW_CYCLE_GAP_DAYS = 14


def _get_current_cycle(uid):
    """Find the current (open) cycle for a user — not marked as closed"""
    cycles_ref = db.collection('users').document(uid).collection('cycles')
    results = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).limit(5).get()
    for doc in results:
        if not doc.to_dict().get('closed', False):
            return doc
    return None


def _get_cycle_for_date(uid, date_str):
    """
    Find the physical cycle document that should contain this date.
    Uses bi-directional logic: checks for cycles starting before OR slightly after.
    """
    cycles_ref = db.collection('users').document(uid).collection('cycles')
    
    # 1. Search for the closest cycle that started BEFORE or ON this date
    preceding = cycles_ref.where('startDate', '<=', date_str)\
                          .order_by('startDate', direction=firestore.Query.DESCENDING)\
                          .limit(1).get()
    
    # 2. Search for the closest cycle that started AFTER this date
    following = cycles_ref.where('startDate', '>', date_str)\
                          .order_by('startDate', direction=firestore.Query.ASCENDING)\
                          .limit(1).get()
    
    new_dt = datetime.datetime.strptime(date_str, '%Y-%m-%d')
    p_match = preceding[0] if preceding else None
    f_match = following[0] if following else None

    # Priority 1: If date is inside a preceding cycle range (or within gap)
    if p_match:
        p_data = p_match.to_dict()
        p_end_str = p_data.get('endDate') or p_data['startDate']
        p_end_dt = datetime.datetime.strptime(p_end_str, '%Y-%m-%d')
        # If date is actually after the start, check if it's close to the end
        if (new_dt - p_end_dt).days <= NEW_CYCLE_GAP_DAYS:
            return p_match

    # Priority 2: If date is BEFORE a following cycle, check if it's within gap
    if f_match:
        f_data = f_match.to_dict()
        f_start_dt = datetime.datetime.strptime(f_data['startDate'], '%Y-%m-%d')
        if (f_start_dt - new_dt).days <= NEW_CYCLE_GAP_DAYS:
            return f_match

    return None



def _calculate_cycle_stats(cycle_data):
    """Calculate periodDuration and spottingCount from cycle data.
    Note: cycleLength (real) = next startDate - this startDate, calculated at close time.
    """
    stats = {}
    period_days = cycle_data.get('periodDays', [])
    spotting_days = cycle_data.get('spottingDays', [])

    stats['periodDuration'] = len(period_days)
    stats['spottingCount'] = len(spotting_days)
    # cycleLength stored in Firestore is set correctly at cycle-close time
    stats['cycleLength'] = cycle_data.get('cycleLength', None)

    return stats


@app.route('/api/log-day', methods=['POST'])
@require_auth
def log_day(token_uid):
    """
    Log a day's data: flow, symptoms, painLevel, mood, notes.
    Auto-detects whether this belongs to the current cycle or starts a new one.
    """
    try:
        data = request.get_json()
        uid = data.get('uid')
        date_str = data.get('date')  # "YYYY-MM-DD"
        flow = data.get('flow')      # "heavy" | "medium" | "light" | "spotting" | null
        symptoms = data.get('symptoms', []) # NEW: Get symptoms from request

        if not uid or not date_str:
            return jsonify({'error': 'uid and date are required'}), 400

        # Reject future dates (allowing +1 day for timezone tolerance)
        safe_today_dt = datetime.datetime.utcnow() + datetime.timedelta(days=1)
        safe_today_str = safe_today_dt.strftime('%Y-%m-%d')
        if date_str > safe_today_str:
            return jsonify({'error': 'Cannot log a future date'}), 400

        err = _assert_owns(token_uid, uid)
        if err:
            return err
        day_entry = {
            'flow': flow,
            'symptoms': symptoms # NEW: Save symptoms in day_entry
        }

        is_period = flow in ('heavy', 'medium', 'light')
        is_spotting = flow == 'spotting'

        cycles_ref = db.collection('users').document(uid).collection('cycles')
        # TARGETED LOGGING: find the cycle this date actually belongs to
        target_cycle = _get_cycle_for_date(uid, date_str)
        current_cycle = _get_current_cycle(uid) # We still need to know the latest active one for new cycle logic

        if is_period:
            # Case A: We are update an EXISTING cycle that contains this date
            if target_cycle:
                cycle_data = target_cycle.to_dict()
                period_days = cycle_data.get('periodDays', [])
                is_this_target_closed = cycle_data.get('closed', False)

                # Check if this date is so far from the cycle's latest period day that it warrants a NEW cycle
                # (But only if this is the LATEST cycle, otherwise we are just editing history)

                if len(period_days) > 0:
                    # Check gap from the last period day
                    last_period = max(period_days)
                    last_dt = datetime.datetime.strptime(last_period, '%Y-%m-%d')
                    new_dt = datetime.datetime.strptime(date_str, '%Y-%m-%d')
                    gap = abs((new_dt - last_dt).days)

                    # Start a new cycle if the gap is too large, 
                    # UNLESS we are specifically editing the middle of an already known cycle range.
                    if gap > NEW_CYCLE_GAP_DAYS:
                        old_ref = target_cycle.reference
                        old_end = cycle_data.get('endDate') or max(period_days)
                        old_stats = _calculate_cycle_stats({
                            **cycle_data,
                            'endDate': old_end
                        })

                        # Modificare Inteligentă: Suport nativ pentru introducerea istoricului!
                        old_start_dt = datetime.datetime.strptime(cycle_data['startDate'], '%Y-%m-%d')
                        new_start_dt = datetime.datetime.strptime(date_str, '%Y-%m-%d')
                        
                        is_past_logging = new_start_dt < old_start_dt
                        real_cycle_length = abs((new_start_dt - old_start_dt).days)

                        if is_past_logging:
                            # Creăm un document blocat direct în arhivă pentru luna trecută. 
                            # NU atingem "closed: True" și "cycleLength: -36" la luna viitoare (curentă)!
                            new_cycle_ref = cycles_ref.document(f'cycle_{date_str}')
                            new_cycle_ref.set({
                                'startDate': date_str,
                                'endDate': date_str,
                                'closed': True,
                                'cycleLength': real_cycle_length,
                                'periodDays': [date_str],
                                'spottingDays': [],
                                'days': {date_str: day_entry},
                                'periodDuration': 1,
                                'spottingCount': 0,
                                'endoScore': None,
                                'riskLevel': None,
                            }, merge=True)

                            threading.Thread(target=_update_prediction, args=(uid, new_cycle_ref.get())).start()

                            return jsonify({
                                'message': 'New PAST historical cycle logged',
                                'cycleId': f'cycle_{date_str}',
                                'newCycle': True
                            }), 201
                        else:
                            # Logare cronologică standard (Azi și Mâine)
                            old_ref.update({
                                'endDate': old_end,
                                'closed': True,
                                'cycleLength': real_cycle_length,
                                'periodDuration': old_stats['periodDuration'],
                                'spottingCount': old_stats['spottingCount'],
                            })

                            new_cycle_ref = cycles_ref.document(f'cycle_{date_str}')
                            new_cycle_ref.set({
                                'startDate': date_str,
                                'endDate': date_str,
                                'closed': False,
                                'periodDays': [date_str],
                                'spottingDays': [],
                                'days': {date_str: day_entry},
                                'cycleLength': None,
                                'periodDuration': 1,
                                'spottingCount': 0,
                                'endoScore': None,
                                'riskLevel': None,
                            }, merge=True)

                            return jsonify({
                                'message': 'New cycle started',
                                'cycleId': f'cycle_{date_str}',
                                'newCycle': True
                            }), 201

                update_data = {
                    f'days.{date_str}': day_entry,
                }
                
                # Curățare dacă anterior a fost spotting
                if date_str in cycle_data.get('spottingDays', []):
                    update_data['spottingDays'] = firestore.ArrayRemove([date_str])

                if date_str not in period_days:
                    update_data['periodDays'] = firestore.ArrayUnion([date_str])

                # DYNAMIC BOUNDARIES: Update start or end if this date expands the cycle
                current_start = cycle_data.get('startDate')
                current_end = cycle_data.get('endDate')

                if not current_start or date_str < current_start:
                    update_data['startDate'] = date_str
                if not current_end or date_str > current_end:
                    update_data['endDate'] = date_str

                target_cycle.reference.update(update_data)
                threading.Thread(target=_update_prediction, args=(uid, target_cycle)).start()

                return jsonify({
                    'message': 'Day logged (Targeted/Merged)',
                    'cycleId': target_cycle.id,
                    'newCycle': False
                }), 200

            else:
                # No target cycle found for this date, or it's the very first cycle
                new_cycle_ref = cycles_ref.document(f'cycle_{date_str}')
                new_cycle_ref.set({
                    'startDate': date_str,
                    'endDate': date_str,
                    'closed': False,
                    'periodDays': [date_str],
                    'spottingDays': [],
                    'days': {date_str: day_entry},
                    'cycleLength': None,
                    'periodDuration': 1,
                    'spottingCount': 0,
                    'endoScore': None,
                    'riskLevel': None,
                }, merge=True)
                # For First Cycle, current will pick it up
                threading.Thread(target=_update_prediction, args=(uid,)).start()

                return jsonify({
                    'message': 'First cycle started',
                    'cycleId': f'cycle_{date_str}',
                    'newCycle': True
                }), 201

        else:
            # Case B: Logging Non-Period Symptoms/Spotting
            if target_cycle:
                update_data = {
                    f'days.{date_str}': day_entry,
                }
                
                cycle_data_dict = target_cycle.to_dict()
                
                # Ștergem ziua din spottingDays dacă utilizatoarea a anulat-o
                spotting_days = cycle_data_dict.get('spottingDays', [])
                if is_spotting:
                    if date_str not in spotting_days:
                        update_data['spottingDays'] = firestore.ArrayUnion([date_str])
                elif date_str in spotting_days:
                    update_data['spottingDays'] = firestore.ArrayRemove([date_str])

                # Marea Curățenie: dacă așază 'None' dar înainte era Period Day
                period_days = cycle_data_dict.get('periodDays', [])
                if date_str in period_days:
                    update_data['periodDays'] = firestore.ArrayRemove([date_str])
                    
                    # Căutăm restul de zile salvate, fără cea ștearsă acum
                    ramase = [d for d in period_days if d != date_str]
                    if ramase:
                        # Rescrie complet granițele de la zero pentru siguranță matematică
                        update_data['startDate'] = min(ramase)
                        update_data['endDate'] = max(ramase)

                target_cycle.reference.update(update_data)
                threading.Thread(target=_update_prediction, args=(uid, target_cycle)).start()

                return jsonify({
                    'message': 'Day logged into history (Targeted)',
                    'cycleId': target_cycle.id,
                    'newCycle': False
                }), 200
            else:
                return jsonify({
                    'error': 'No suitable cycle found for this date. Please log a period day first for this month range.'
                }), 400

    except Exception as e:
        logger.error(f"Log day error: {e}", exc_info=True)
        return jsonify({'error': 'Internal server error'}), 500


@app.route('/api/log-symptoms', methods=['POST'])
@require_auth
def log_symptoms(token_uid):
    """Save symptoms list for a specific date into the current cycle."""
    try:
        data = request.get_json()
        uid = data.get('uid')
        date_str = data.get('date')
        symptoms = data.get('symptoms', [])

        if not uid or not date_str:
            return jsonify({'error': 'uid and date are required'}), 400
        err = _assert_owns(token_uid, uid)
        if err: return err

        users_ref = db.collection('users')
        user_doc = users_ref.document(uid)
        cycles_ref = user_doc.collection('cycles')

        target_cycle = _get_cycle_for_date(uid, date_str)

        if not target_cycle:
            # AUTO-CREATE CYCLE if none exists yet
            new_cycle_ref = cycles_ref.document(f'cycle_{date_str}')
            new_cycle_ref.set({
                'startDate': date_str,
                'endDate': date_str,
                'closed': False,
                'periodDays': [],
                'spottingDays': [],
                'days': {
                    date_str: {
                        'is_period': False,
                        'flow': 'none',
                        'symptoms': symptoms
                    }
                },
                'cycleLength': None,
                'periodDuration': 0,
                'endoScore': None,
                'riskLevel': None,
            })
            threading.Thread(target=_update_prediction, args=(uid, new_cycle_ref.get())).start()
            return jsonify({'message': 'New cycle created with symptoms', 'cycleId': f'cycle_{date_str}'}), 201

        # Or update existing cycle (historical or current)
        update_payload = {
            f'days.{date_str}.symptoms': symptoms,
        }
        
        # Consistent dynamic boundary update even for symptoms
        cycle_data = target_cycle.to_dict()
        current_start = cycle_data.get('startDate')
        current_end = cycle_data.get('endDate')
        if not current_start or date_str < current_start:
            update_payload['startDate'] = date_str
        if not current_end or date_str > current_end:
            update_payload['endDate'] = date_str

        target_cycle.reference.update(update_payload)
        threading.Thread(target=_update_prediction, args=(uid, target_cycle)).start()

        return jsonify({
            'message': 'Symptoms saved and merged into cycle',
            'cycleId': target_cycle.id
        }), 200

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/cycle/<uid>/current', methods=['GET'])
@require_auth
def get_current_cycle(uid, token_uid):
    """Get the current (open) cycle with all stats"""
    try:
        err = _assert_owns(token_uid, uid)
        if err:
            return err
        current = _get_current_cycle(uid)

        if not current:
            return jsonify({
                'hasCycle': False,
                'message': 'No active cycle'
            }), 200

        cycle_data = current.to_dict()

        # Ensure days dict is complete — fill from periodDays if missing
        days = cycle_data.get('days', {})
        for date in cycle_data.get('periodDays', []):
            if date not in days:
                days[date] = {'flow': 'medium'}
        for date in cycle_data.get('spottingDays', []):
            if date not in days:
                days[date] = {'flow': 'spotting'}
        cycle_data['days'] = days


        start_dt = datetime.datetime.strptime(cycle_data['startDate'], '%Y-%m-%d').date()
        today_date = datetime.datetime.utcnow().date()
        current_day = (today_date - start_dt).days

        stats = _calculate_cycle_stats(cycle_data)

        cycles_ref = db.collection('users').document(uid).collection('cycles')
        all_cycles = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).get()
        closed = [c.to_dict() for c in all_cycles if c.to_dict().get('closed', False)]
        avg_cycle_length = None
        if closed:
            lengths = [c['cycleLength'] for c in closed if c.get('cycleLength')]
            if lengths:
                avg_cycle_length = round(sum(lengths) / len(lengths))
        
        # FIX: Point 3 - Blind Prediction for new users
        # If no history, assume medical default of 28 days
        effective_avg = avg_cycle_length or 28

        # Estimate next period
        estimated_next = max(effective_avg - current_day, 0)

        return jsonify({
            'hasCycle': True,
            'cycleId': current.id,
            'startDate': cycle_data['startDate'],
            'endDate': cycle_data.get('endDate'),
            'currentCycleDay': current_day,
            'periodDays': cycle_data.get('periodDays', []),
            'spottingDays': cycle_data.get('spottingDays', []),
            'periodDuration': stats['periodDuration'],
            'spottingCount': stats['spottingCount'],
            'days': cycle_data.get('days', {}),
            'avgCycleLength': avg_cycle_length,
            'estimatedNextPeriod': estimated_next,
            'endoScore': cycle_data.get('endoScore'),
            'riskLevel': cycle_data.get('riskLevel'),
            'shapMarkers': cycle_data.get('shapMarkers', []), # NEW: Send SHAP data to app
        }), 200

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/cycle/<uid>/history', methods=['GET'])
@require_auth
def get_cycle_history(uid, token_uid):
    """Get all past (closed) cycles for insights"""
    try:
        err = _assert_owns(token_uid, uid)
        if err:
            return err
        cycles_ref = db.collection('users').document(uid).collection('cycles')
        results = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).get()

        cycles = []
        for doc in results:
            c = doc.to_dict()
            c['id'] = doc.id
            # Ensure days dict is complete — fill from periodDays if missing
            days = c.get('days', {})
            for date in c.get('periodDays', []):
                if date not in days:
                    days[date] = {'flow': 'medium'}
            for date in c.get('spottingDays', []):
                if date not in days:
                    days[date] = {'flow': 'spotting'}
            c['days'] = days
            cycles.append(c)
        closed = [c for c in cycles if c.get('closed', False)]
        avg_cycle_length = None
        avg_period_duration = None

        if len(closed) > 0:
            lengths = [c['cycleLength'] for c in closed if c.get('cycleLength')]
            durations = [c['periodDuration'] for c in closed if c.get('periodDuration')]
            if lengths:
                avg_cycle_length = round(sum(lengths) / len(lengths), 1)
            if durations:
                avg_period_duration = round(sum(durations) / len(durations), 1)

        return jsonify({
            'cycles': cycles,
            'totalCycles': len(cycles),
            'avgCycleLength': avg_cycle_length,
            'avgPeriodDuration': avg_period_duration,
        }), 200

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/cycle/<uid>/recalculate', methods=['POST'])
@require_auth
def recalculate_cycles(uid, token_uid):
    """Recalculate cycleLength for all closed cycles using correct formula:
    cycleLength = next cycle startDate - this cycle startDate
    """
    try:
        err = _assert_owns(token_uid, uid)
        if err:
            return err

        cycles_ref = db.collection('users').document(uid).collection('cycles')
        results = cycles_ref.order_by('startDate', direction=firestore.Query.ASCENDING).get()

        cycles = [(doc.id, doc.to_dict()) for doc in results]
        updated = 0

        for i, (doc_id, cycle_data) in enumerate(cycles):
            if not cycle_data.get('closed', False):
                continue  # skip open cycle

            # Find the next cycle (the one after this one)
            if i + 1 < len(cycles):
                next_start = cycles[i + 1][1].get('startDate')
            else:
                next_start = None

            if next_start:
                this_start = cycle_data.get('startDate')
                this_dt = datetime.datetime.strptime(this_start, '%Y-%m-%d')
                next_dt = datetime.datetime.strptime(next_start, '%Y-%m-%d')
                correct_length = (next_dt - this_dt).days

                cycles_ref.document(doc_id).update({
                    'cycleLength': correct_length
                })
                updated += 1

        return jsonify({
            'message': f'Recalculated {updated} cycles',
            'updated': updated
        }), 200

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'message': 'EndoAI backend is running'}), 200


def _update_prediction(uid, cycle_doc=None):
    if model is None:
        print("Prediction skipped: Model is None")
        return None

    try:
        # Re-fetch document if a snapshot was passed to avoid stale data from async calls
        if cycle_doc:
            target_doc = cycle_doc.reference.get()
        else:
            target_doc = _get_current_cycle(uid)
        
        if not target_doc or not target_doc.exists:
            return None

        # Set status to pending immediately in DB so frontend shows loader
        target_doc.reference.update({'xaiStatus': 'pending'})

        cycle_data = target_doc.to_dict()
        days = cycle_data.get('days', {})

        # Colectează toate simptomele din ciclu
        logged_symptoms = set()
        for date, info in days.items():
            for s in info.get('symptoms', []):
                logged_symptoms.add(s)

        # Construiește vectorul de features (exact ordinea din SYMPTOMS_FEATURES)
        features = [1 if s in logged_symptoms else 0 for s in SYMPTOMS_FEATURES]
        X = pd.DataFrame([features], columns=SYMPTOMS_FEATURES)
        # Folosim DataFrame ca în scriptul de antrenare, nu numpy array

        # Predicție
        probs = model.predict_proba(X)[0]
        risk_score = round(float(probs[1]) * 100, 2)

        # SHAP calculation
        shap_data = None
        xai_status = 'pending'
        
        if explainer is not None:
            try:
                sv = explainer.shap_values(X)
                raw_shap = sv[0]
                temp_shap_data = []

                for idx, symptom_name in enumerate(SYMPTOMS_FEATURES):
                    is_present = features[idx]
                    shap_val = float(raw_shap[idx])

                    if is_present == 1 and abs(shap_val) > 0.0001:
                        temp_shap_data.append({
                            'name': symptom_name,
                            'impact': round(shap_val, 4),
                            'present': 1
                        })

                temp_shap_data.sort(key=lambda x: abs(x['impact']), reverse=True)
                shap_data = temp_shap_data
                xai_status = 'ready'
                logger.info(f"✅ SHAP: {len(shap_data)} active markers found")

            except Exception as se:
                logger.error(f"⚠️ SHAP calculation failed: {se}", exc_info=True)
                xai_status = 'error'
                shap_data = None  # Explicitly None to indicate error, not "no symptoms"
        else:
            xai_status = 'unavailable' # Model loaded but explainer missing

        # Risk level
        if risk_score < 50:
            risk_level = "Low"
        elif risk_score < 80:
            risk_level = "Medium"
        else:
            risk_level = "High"

        target_doc.reference.update({
            'endoScore': risk_score,
            'riskLevel': risk_level,
            'lastPredictedAt': firestore.SERVER_TIMESTAMP,
            'shapMarkers': shap_data,
            'xaiStatus': xai_status, # NEW: Explicit XAI status
        })

        return {
            'score': risk_score,
            'riskLevel': risk_level,
            'shapMarkers': shap_data,
            'xaiStatus': xai_status
        }

        return {
            'score': risk_score,
            'riskLevel': risk_level,
            'shapMarkers': shap_data,
        }

    except Exception as e:
        print(f"❌ Prediction error pentru {uid}: {e}")
        import traceback
        traceback.print_exc()
        return None


@app.route('/api/predict/<uid>', methods=['POST'])
@require_auth
def predict_risk(uid, token_uid):
    """Manually trigger prediction for a user."""
    err = _assert_owns(token_uid, uid)
    if err: return err

    result = _update_prediction(uid)
    if not result:
        return jsonify({'error': 'Prediction failed or model not loaded'}), 500

    return jsonify(result), 200

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=PORT)

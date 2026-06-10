from flask import Flask, request, jsonify
from flask_cors import CORS
import firebase_admin
from firebase_admin import credentials, firestore, auth
import datetime
import os
import pandas as pd
import numpy as np
import shap
from functools import wraps
import logging
import threading
from dotenv import load_dotenv
import joblib

load_dotenv()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)

PORT = int(os.getenv("FLASK_PORT", 5000))

cred = credentials.Certificate("serviceAccountKey.json")
firebase_admin.initialize_app(cred)
db = firestore.client()

NEW_CYCLE_GAP_DAYS = 14
MODEL_PATH = "rf_model_youden_final.joblib"

class EndoPredictor:
    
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
    "Hormonal problems",
    "Extreme / Severe pain",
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
    "Depression",
    "Feeling sick",]

    def __init__(self, model_path):
        self.model = None
        self.explainer = None
        self.features = self.SYMPTOMS_FEATURES
        self.load_model(model_path)

    def load_model(self, path):
        try:
            if os.path.exists(path):
                model_dict = joblib.load(path)
                self.model = model_dict['model']
                self.features = model_dict['features']
                dummy = pd.DataFrame([np.zeros(len(self.features))], columns=self.features)
                self.explainer = shap.TreeExplainer(self.model)
                _ = self.explainer.shap_values(dummy)
                logger.info("EndoPredictor: Random Forest + SHAP TreeExplainer loaded successfully")
            else:
                logger.warning(f"Model file not found at {path}, predictions disabled")
        except Exception as e:
            logger.error(f"EndoPredictor Error: {e}")

    def update_prediction(self, uid, cycle_doc=None, db_client=None):
        if self.model is None:
            logger.warning("Prediction skipped: Model is None")
            return None
        try:
            if cycle_doc:
                target_doc = cycle_doc.reference.get()
            else:
                target_doc = CycleManager(db_client).get_current_cycle(uid)
            
            if not target_doc or not target_doc.exists:
                return None
            
            target_doc.reference.update({'xaiStatus': 'pending'})
            
            cycle_data = target_doc.to_dict()
            days = cycle_data.get('days', {})

            logged_symptoms = set()
            for day_info in days.values():
                logged_symptoms.update(day_info.get('symptoms', []))

            features_vec = [1 if s in logged_symptoms else 0 for s in self.features]
            X = pd.DataFrame([features_vec], columns=self.features)
            
            probs = self.model.predict_proba(X)[0]
            risk_score = round(float(probs[1]) * 100, 2)
            
            shap_data = None
            xai_status = 'pending'

            if self.explainer is not None:
                try:
                    sv = self.explainer.shap_values(X)
                    raw_shap = sv[0, :, 1]
                    temp_shap_data = []

                    for idx, symptom_name in enumerate(self.features):
                        if features_vec[idx] == 1 and abs(raw_shap[idx]) > 0.0001:
                            temp_shap_data.append({
                                'name': symptom_name,
                                'impact': round(float(raw_shap[idx]), 4),
                                'present': 1
                            })

                    temp_shap_data.sort(key=lambda x: abs(x['impact']), reverse=True)
                    shap_data = temp_shap_data
                    xai_status = 'ready'
                    logger.info(f"SHAP: {len(shap_data)} active markers found")
                except Exception as se:
                    logger.error(f"SHAP calculation failed: {se}", exc_info=True)
                    xai_status = 'error'
            else:
                xai_status = 'unavailable'

            risk_level = "High" if risk_score >= 80 else ("Medium" if risk_score >= 50 else "Low")
            
            target_doc.reference.update({
                'endoScore': risk_score,
                'riskLevel': risk_level,
                'lastPredictedAt': firestore.SERVER_TIMESTAMP,
                'shapMarkers': shap_data,
                'xaiStatus': xai_status,
            })
            
            return {
                'score': risk_score,
                'riskLevel': risk_level,
                'shapMarkers': shap_data,
                'xaiStatus': xai_status
            }
            
        except Exception as e:
            logger.error(f"Prediction error for {uid}: {e}", exc_info=True)
            return None


class CycleManager:
    def __init__(self, db_client):
        self.db = db_client

    def get_current_cycle(self, uid):
        cycles_ref = self.db.collection('users').document(uid).collection('cycles')
        results = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).limit(5).get()
        for doc in results:
            if not doc.to_dict().get('closed', False):
                return doc
        return None

    def get_cycle_for_date(self, uid, date_str):
        cycles_ref = self.db.collection('users').document(uid).collection('cycles')
        preceding = cycles_ref.where('startDate', '<=', date_str)\
                              .order_by('startDate', direction=firestore.Query.DESCENDING)\
                              .limit(1).get()

        following = cycles_ref.where('startDate', '>', date_str)\
                              .order_by('startDate', direction=firestore.Query.ASCENDING)\
                              .limit(1).get()
        
        new_dt = datetime.datetime.strptime(date_str, '%Y-%m-%d')
        
        if preceding:
            p_data = preceding[0].to_dict()
            p_end_dt = datetime.datetime.strptime(p_data.get('endDate') or p_data['startDate'], '%Y-%m-%d')
            if (new_dt - p_end_dt).days <= NEW_CYCLE_GAP_DAYS:
                return preceding[0]
                
        if following:
            f_start_dt = datetime.datetime.strptime(following[0].to_dict()['startDate'], '%Y-%m-%d')
            if (f_start_dt - new_dt).days <= NEW_CYCLE_GAP_DAYS:
                return following[0]
                
        return None

    def calculate_cycle_stats(self, cycle_data):
        period_days = cycle_data.get('periodDays', [])
        return {
            'periodDuration': len(period_days),
            'cycleLength': cycle_data.get('cycleLength', None)
        }

    def auto_close_past_cycles(self, uid, exclude_cycle_id):
        cycles_ref = self.db.collection('users').document(uid).collection('cycles')
        open_cycles = cycles_ref.where('closed', '==', False).get()
        
        for doc in open_cycles:
            if doc.id != exclude_cycle_id:
                cycle_data = doc.to_dict()
                period_days = cycle_data.get('periodDays', [])
                end_date = max(period_days) if period_days else cycle_data.get('startDate')
                
                stats = self.calculate_cycle_stats({**cycle_data, 'endDate': end_date})
                
                doc.reference.update({
                    'closed': True,
                    'endDate': end_date,
                    'periodDuration': stats['periodDuration']
                })


predictor = EndoPredictor(MODEL_PATH)
cycle_manager = CycleManager(db)

def require_auth(f):
    """Verify Firebase ID token from Authorization header."""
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
    if token_uid != uid:
        return jsonify({'error': 'Forbidden: you can only access your own data'}), 403
    return None


@app.route('/api/create-profile', methods=['POST'])
@require_auth
def create_profile(token_uid):
    """Create a Firestore profile for a newly signed-up user."""
    try:
        data = request.get_json()
        name = data.get('name', '').strip()
        firebase_user = auth.get_user(token_uid)
        email = firebase_user.email or ''

        user_ref = db.collection('users').document(token_uid)
        if user_ref.get().exists:
            return jsonify({'message': 'Profile already exists', 'uid': token_uid}), 200

        user_ref.set({
            'name': name,
            'email': email,
            'createdAt': firestore.SERVER_TIMESTAMP,
            'profile': {
                'age': None,
                'diagnosisDate': None,
            }
        })

        return jsonify({'message': 'Profile created successfully', 'uid': token_uid, 'name': name, 'email': email}), 201
    except Exception as e:
        logger.error(f"Create profile error: {e}", exc_info=True)
        return jsonify({'error': 'Internal server error'}), 500

@app.route('/api/verify-token', methods=['POST'])
@require_auth
def verify_token(token_uid):
    """Verify a Firebase ID token and return the user's Firestore profile."""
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
    if err: return err

    if request.method == 'GET':
        try:
            doc = db.collection('users').document(uid).get()
            if doc.exists:
                user_data = doc.to_dict()
                return jsonify(user_data), 200
            return jsonify({'error': 'User not found'}), 404
        except Exception as e:
            return jsonify({'error': 'Internal server error'}), 500

    elif request.method == 'PUT':
        try:
            data = request.get_json()
            allowed_fields = ['age', 'height', 'weight', 'notifications']
            profile_update = {f'profile.{k}': data[k] for k in allowed_fields if k in data}

            if not profile_update:
                return jsonify({'error': 'No valid fields to update'}), 400

            doc_ref = db.collection('users').document(uid)
            if not doc_ref.get().exists:
                return jsonify({'error': 'User not found'}), 404

            doc_ref.update(profile_update)
            return jsonify({'message': 'Profile updated successfully', 'profile': data}), 200
        except Exception as e:
            return jsonify({'error': 'Internal server error'}), 500


@app.route('/api/log-day', methods=['POST'])
@require_auth
def log_day(token_uid):
    try:
        data = request.get_json()
        uid = data.get('uid')
        date_str = data.get('date') 
        flow = data.get('flow')   
        symptoms = data.get('symptoms', [])
        
        if not uid or not date_str:
            return jsonify({'error': 'uid and date are required'}), 400
            
        safe_today_dt = datetime.datetime.utcnow() + datetime.timedelta(days=1)
        if date_str > safe_today_dt.strftime('%Y-%m-%d'):
            return jsonify({'error': 'Cannot log a future date'}), 400

        err = _assert_owns(token_uid, uid)
        if err: return err

        day_entry = {'flow': flow, 'symptoms': symptoms}
        is_period = flow in ('heavy', 'medium', 'light')
        cycles_ref = db.collection('users').document(uid).collection('cycles')
        
        target_cycle = cycle_manager.get_cycle_for_date(uid, date_str)

        if is_period:
            if target_cycle:
                cycle_data = target_cycle.to_dict()
                period_days = cycle_data.get('periodDays', [])
                
                if len(period_days) > 0:
                    last_period = max(period_days)
                    last_dt = datetime.datetime.strptime(last_period, '%Y-%m-%d')
                    new_dt = datetime.datetime.strptime(date_str, '%Y-%m-%d')
                    gap = abs((new_dt - last_dt).days)
                    
                    if gap > NEW_CYCLE_GAP_DAYS:
                        old_ref = target_cycle.reference
                        old_end = cycle_data.get('endDate') or max(period_days)
                        old_stats = cycle_manager.calculate_cycle_stats({**cycle_data, 'endDate': old_end})
                        
                        old_start_dt = datetime.datetime.strptime(cycle_data['startDate'], '%Y-%m-%d')
                        new_start_dt = datetime.datetime.strptime(date_str, '%Y-%m-%d')
                        is_past_logging = new_start_dt < old_start_dt
                        real_cycle_length = abs((new_start_dt - old_start_dt).days)
                        
                        if is_past_logging:
                            new_cycle_ref = cycles_ref.document(f'cycle_{date_str}')
                            new_cycle_ref.set({
                                'startDate': date_str, 'endDate': date_str, 'closed': True,
                                'cycleLength': real_cycle_length, 'periodDays': [date_str],
                                'days': {date_str: day_entry}, 'periodDuration': 1,
                                'endoScore': None, 'riskLevel': None,
                            }, merge=True)
                            
                            threading.Thread(target=predictor.update_prediction, args=(uid, new_cycle_ref.get(), db)).start()
                            return jsonify({
                                'message': 'New PAST historical cycle logged',
                                'cycleId': f'cycle_{date_str}',
                                'newCycle': True
                            }), 201
                        else:
                            old_ref.update({
                                'endDate': old_end, 
                                'closed': True, 
                                'cycleLength': real_cycle_length,
                                'periodDuration': old_stats['periodDuration']
                            })

                            new_cycle_ref = cycles_ref.document(f'cycle_{date_str}')
                            new_cycle_ref.set({
                                'startDate': date_str, 
                                'endDate': date_str, 
                                'closed': False,
                                'periodDays': [date_str], 
                                'days': {date_str: day_entry}, 
                                'cycleLength': None,
                                'periodDuration': 1, 
                                'endoScore': None, 
                                'riskLevel': None,
                            }, merge=True)

                            cycle_manager.auto_close_past_cycles(uid, f'cycle_{date_str}')
                            threading.Thread(target=predictor.update_prediction, args=(uid, new_cycle_ref.get(), db)).start()
                            return jsonify({
                                'message': 'New cycle started', 
                                'cycleId': f'cycle_{date_str}', 
                                'newCycle': True
                            }), 201

                update_data = {f'days.{date_str}': day_entry}
                if date_str not in period_days:
                    update_data['periodDays'] = firestore.ArrayUnion([date_str])
                    
                current_start = cycle_data.get('startDate')
                current_end = cycle_data.get('endDate')
                if not current_start or date_str < current_start: update_data['startDate'] = date_str
                if not current_end or date_str > current_end: update_data['endDate'] = date_str

                target_cycle.reference.update(update_data)
                threading.Thread(target=predictor.update_prediction, args=(uid, target_cycle, db)).start()
                return jsonify({
                    'message': 'Day logged (Targeted/Merged)', 
                    'cycleId': target_cycle.id, 
                    'newCycle': False
                }), 200
            else:
                new_cycle_ref = cycles_ref.document(f'cycle_{date_str}')
                new_cycle_ref.set({
                    'startDate': date_str, 
                    'endDate': date_str, 
                    'closed': False,
                    'periodDays': [date_str], 
                    'days': {date_str: day_entry},
                    'cycleLength': None,    
                    'periodDuration': 1, 
                    'endoScore': None, 
                    'riskLevel': None,
                }, merge=True)
                
                cycle_manager.auto_close_past_cycles(uid, f'cycle_{date_str}')
                threading.Thread(target=predictor.update_prediction, args=(uid, None, db)).start()
                return jsonify({
                    'message': 'First cycle started', 
                    'cycleId': f'cycle_{date_str}', 
                    'newCycle': True
                    }), 201
        else:
            if target_cycle:
                update_data = {f'days.{date_str}': day_entry}
                cycle_data_dict = target_cycle.to_dict()
                period_days = cycle_data_dict.get('periodDays', [])
                
                if date_str in period_days:
                    update_data['periodDays'] = firestore.ArrayRemove([date_str])
                    ramase = [d for d in period_days if d != date_str]
                    if ramase:
                        update_data['startDate'] = min(ramase)
                        update_data['endDate'] = max(ramase)
                        
                target_cycle.reference.update(update_data)
                threading.Thread(target=predictor.update_prediction, args=(uid, target_cycle, db)).start()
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
    try:
        data = request.get_json()
        uid, date_str, symptoms = data.get('uid'), data.get('date'), data.get('symptoms', [])
        
        if not uid or not date_str: return jsonify({'error': 'uid and date are required'}), 400
        err = _assert_owns(token_uid, uid)
        if err: return err

        cycles_ref = db.collection('users').document(uid).collection('cycles')
        target_cycle = cycle_manager.get_cycle_for_date(uid, date_str)

        if not target_cycle:
            new_cycle_ref = cycles_ref.document(f'cycle_{date_str}')
            new_cycle_ref.set({
                'startDate': date_str, 
                'endDate': date_str, 
                'closed': False, 
                'periodDays': [],
                'days': {date_str: {'is_period': False, 'flow': 'none', 'symptoms': symptoms}},
                'cycleLength': None, 
                'periodDuration': 0, 
                'endoScore': None, 
                'riskLevel': None,
            })
            cycle_manager.auto_close_past_cycles(uid, f'cycle_{date_str}')
            threading.Thread(target=predictor.update_prediction, args=(uid, new_cycle_ref.get(), db)).start()
            return jsonify({
                'message': 'New cycle created with symptoms', 
                'cycleId': f'cycle_{date_str}'
            }), 201

        update_payload = {f'days.{date_str}.symptoms': symptoms}
        cycle_data = target_cycle.to_dict()
        current_start, current_end = cycle_data.get('startDate'), cycle_data.get('endDate')
        
        if not current_start or date_str < current_start: update_payload['startDate'] = date_str
        if not current_end or date_str > current_end: update_payload['endDate'] = date_str

        target_cycle.reference.update(update_payload)
        threading.Thread(target=predictor.update_prediction, args=(uid, target_cycle, db)).start()

        return jsonify({ 
            'message': 'Symptoms saved and merged into cycle', 
            'cycleId': target_cycle.id
            }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/cycle/<uid>/current', methods=['GET'])
@require_auth
def get_current_cycle(uid, token_uid):
    try:
        err = _assert_owns(token_uid, uid)
        if err: return err
        
        current = cycle_manager.get_current_cycle(uid)
        if not current:
            return jsonify({'hasCycle': False, 'message': 'No active cycle'}), 200

        cycle_data = current.to_dict()
        days = cycle_data.get('days', {})
        for date in cycle_data.get('periodDays', []):
            if date not in days: days[date] = {'flow': 'medium'}
        cycle_data['days'] = days

        start_dt = datetime.datetime.strptime(cycle_data['startDate'], '%Y-%m-%d').date()
        current_day = (datetime.datetime.utcnow().date() - start_dt).days
        stats = cycle_manager.calculate_cycle_stats(cycle_data)

        cycles_ref = db.collection('users').document(uid).collection('cycles')
        all_cycles = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).get()
        closed = [c.to_dict() for c in all_cycles if c.to_dict().get('closed', False)]
        
        avg_cycle_length = None
        if closed:
            lengths = [c['cycleLength'] for c in closed if c.get('cycleLength')]
            if lengths: avg_cycle_length = round(sum(lengths) / len(lengths))

        estimated_next = max((avg_cycle_length or 28) - current_day, 0)

        return jsonify({
            'hasCycle': True,
            'cycleId': current.id,
            'startDate': cycle_data['startDate'],
            'endDate': cycle_data.get('endDate'),
            'currentCycleDay': current_day,
            'periodDays': cycle_data.get('periodDays', []),
            'periodDuration': stats['periodDuration'],
            'days': cycle_data.get('days', {}),
            'avgCycleLength': avg_cycle_length,
            'estimatedNextPeriod': estimated_next,
            'endoScore': cycle_data.get('endoScore'),
            'riskLevel': cycle_data.get('riskLevel'),
            'shapMarkers': cycle_data.get('shapMarkers', []),
            'xaiStatus': cycle_data.get('xaiStatus')
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/cycle/<uid>/history', methods=['GET'])
@require_auth
def get_cycle_history(uid, token_uid):
    try:
        err = _assert_owns(token_uid, uid)
        if err: return err

        cycles_ref = db.collection('users').document(uid).collection('cycles')
        results = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).get()

        cycles = []
        for doc in results:
            c = doc.to_dict()
            c['id'] = doc.id
            days = c.get('days', {})
            for date in c.get('periodDays', []):
                if date not in days: days[date] = {'flow': 'medium'}
            c['days'] = days
            cycles.append(c)

        closed = [c for c in cycles if c.get('closed', False)]
        avg_cycle_length = None
        avg_period_duration = None

        if closed:
            lengths = [c['cycleLength'] for c in closed if c.get('cycleLength')]
            durations = [c['periodDuration'] for c in closed if c.get('periodDuration')]
            if lengths: avg_cycle_length = round(sum(lengths) / len(lengths), 1)
            if durations: avg_period_duration = round(sum(durations) / len(durations), 1)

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
    try:
        err = _assert_owns(token_uid, uid)
        if err: return err

        cycles_ref = db.collection('users').document(uid).collection('cycles')
        results = cycles_ref.order_by('startDate', direction=firestore.Query.ASCENDING).get()
        cycles = [(doc.id, doc.to_dict()) for doc in results]
        updated = 0

        for i, (doc_id, cycle_data) in enumerate(cycles):
            if not cycle_data.get('closed', False): continue
            
            next_start = cycles[i + 1][1].get('startDate') if i + 1 < len(cycles) else None
            if next_start:
                this_dt = datetime.datetime.strptime(cycle_data.get('startDate'), '%Y-%m-%d')
                next_dt = datetime.datetime.strptime(next_start, '%Y-%m-%d')
                
                cycles_ref.document(doc_id).update({'cycleLength': (next_dt - this_dt).days})
                updated += 1

        return jsonify({'message': f'Recalculated {updated} cycles', 'updated': updated}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/predict/<uid>', methods=['POST'])
@require_auth
def predict_risk(uid, token_uid):
    err = _assert_owns(token_uid, uid)
    if err: return err
    
    result = predictor.update_prediction(uid, db_client=db)
    if not result:
        return jsonify({'error': 'Prediction failed or model not loaded'}), 500
    return jsonify(result), 200

@app.route('/api/health', methods=['GET'])
def health():
    model_status = "loaded" if predictor.model is not None else "not loaded"
    return jsonify({
        'status': 'ok', 
        'message': 'EndoAI backend is running',
        'ml_model': model_status
    }), 200

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=PORT)
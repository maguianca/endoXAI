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

# Firebase Initialization
cred = credentials.Certificate("serviceAccountKey.json")
firebase_admin.initialize_app(cred)
db = firestore.client()

MODEL_PATH = "rf_model_youden.joblib"
NEW_CYCLE_GAP_DAYS = 14

class EndoPredictor:
    """Handles Machine Learning predictions and SHAP explainability."""
    
    # Hardcoded list for documentation and safety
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
        "Feeling sick",
    ]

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
                
                # Warm up explainer
                dummy = pd.DataFrame(
                    [np.zeros(len(self.features))],
                    columns=self.features
                )
                self.explainer = shap.TreeExplainer(self.model)
                _ = self.explainer.shap_values(dummy) 
                logger.info("EndoPredictor: Model and SHAP loaded successfully")
            else:
                logger.warning(f"EndoPredictor: {path} does not exist")
        except Exception as e:
            logger.error(f"EndoPredictor: Error loading model: {e}")

    def update_prediction(self, uid, cycle_doc=None):
        if self.model is None:
            logger.warning(f"Prediction skipped for {uid}: Model not loaded")
            return None
        try:
            if cycle_doc:
                target_doc = cycle_doc.reference.get()
            else:
                target_doc = cycle_manager.get_current_cycle(uid)
            
            if not target_doc or not target_doc.exists:
                return None
            
            target_doc.reference.update({'xaiStatus': 'pending'})
            cycle_data = target_doc.to_dict()
            days = cycle_data.get('days', {})

            logged_symptoms = set()
            for date, info in days.items():
                for s in info.get('symptoms', []):
                    logged_symptoms.add(s)
            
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
                        is_present = features_vec[idx]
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
                except Exception as se:
                    logger.error(f"SHAP calculation failed: {se}")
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
    """Handles Firestore operations and cycle calculation logic."""
    def __init__(self, firestore_db):
        self.db = firestore_db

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
        p_match = preceding[0] if preceding else None
        f_match = following[0] if following else None
        
        if p_match:
            p_data = p_match.to_dict()
            p_end_str = p_data.get('endDate') or p_data['startDate']
            p_end_dt = datetime.datetime.strptime(p_end_str, '%Y-%m-%d')
            if (new_dt - p_end_dt).days <= NEW_CYCLE_GAP_DAYS:
                return p_match
        if f_match:
            f_data = f_match.to_dict()
            f_start_dt = datetime.datetime.strptime(f_data['startDate'], '%Y-%m-%d')
            if (f_start_dt - new_dt).days <= NEW_CYCLE_GAP_DAYS:
                return f_match
        return None

    def calculate_cycle_stats(self, cycle_data):
        stats = {}
        period_days = cycle_data.get('periodDays', [])
        stats['periodDuration'] = len(period_days)
        stats['cycleLength'] = cycle_data.get('cycleLength', None)
        return stats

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

# Initialize Services
predictor = EndoPredictor(MODEL_PATH)
cycle_manager = CycleManager(db)


def require_auth(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return jsonify({'error': 'Missing or invalid Authorization header'}), 401
        id_token = auth_header.split(' ', 1)[1]
        try:
            decoded_token = auth.verify_id_token(id_token)
        except auth.ExpiredIdTokenError:
            return jsonify({'error': 'Token has expired'}), 401
        except Exception:
            return jsonify({'error': 'Invalid token'}), 401
        kwargs['token_uid'] = decoded_token['uid']
        return f(*args, **kwargs)
    return decorated

def _assert_owns(token_uid: str, uid: str):
    if token_uid != uid:
        return jsonify({'error': 'Forbidden'}), 403
    return None

@app.route('/api/create-profile', methods=['POST'])
@require_auth
def create_profile(token_uid):
    try:
        data = request.get_json()
        name = data.get('name', '').strip()
        firebase_user = auth.get_user(token_uid)
        email = firebase_user.email or ''

        user_ref = db.collection('users').document(token_uid)
        if user_ref.get().exists:
            return jsonify({'message': 'Profile exists', 'uid': token_uid}), 200

        user_ref.set({
            'name': name,
            'email': email,
            'createdAt': firestore.SERVER_TIMESTAMP,
            'profile': {'age': None, 'diagnosisDate': None}
        })
        return jsonify({'message': 'Profile created', 'uid': token_uid}), 201
    except Exception as e:
        logger.error(f"Create profile error: {e}")
        return jsonify({'error': 'Server error'}), 500

@app.route('/api/verify-token', methods=['POST'])
@require_auth
def verify_token(token_uid):
    try:
        user_doc = db.collection('users').document(token_uid).get()
        if not user_doc.exists:
            return jsonify({'error': 'User profile not found'}), 404
        user_data = user_doc.to_dict()
        return jsonify({
            'message': 'Token verified',
            'uid': token_uid,
            'name': user_data.get('name', ''),
            'email': user_data.get('email', ''),
        }), 200
    except Exception as e:
        logger.error(f"Verify token error: {e}")
        return jsonify({'error': 'Internal server error'}), 500

@app.route('/api/user/<uid>', methods=['GET', 'PUT'])
@require_auth
def user_profile(uid, token_uid):
    err = _assert_owns(token_uid, uid)
    if err: return err
    doc_ref = db.collection('users').document(uid)
    if request.method == 'GET':
        doc = doc_ref.get()
        return jsonify(doc.to_dict()) if doc.exists else (jsonify({'error': 'Not found'}), 404)
    else:
        data = request.get_json()
        profile_update = {f'profile.{k}': v for k, v in data.items() if k in ['age', 'height', 'weight', 'notifications']}
        doc_ref.update(profile_update)
        return jsonify({'message': 'Updated'}), 200

@app.route('/api/log-day', methods=['POST'])
@require_auth
def log_day(token_uid):
    try:
        data = request.get_json()
        uid, date_str, flow = data.get('uid'), data.get('date'), data.get('flow')
        symptoms = data.get('symptoms', [])
        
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
                    if abs((new_dt - last_dt).days) > NEW_CYCLE_GAP_DAYS:
                        # Start new cycle
                        target_cycle.reference.update({'closed': True})
                        new_ref = cycles_ref.document(f'cycle_{date_str}')
                        new_ref.set({
                            'startDate': date_str, 'endDate': date_str, 'closed': False,
                            'periodDays': [date_str], 'days': {date_str: day_entry}
                        }, merge=True)
                        cycle_manager.auto_close_past_cycles(uid, new_ref.id)
                        return jsonify({'message': 'New cycle started', 'cycleId': new_ref.id}), 201
                
                # Merge into existing
                update_data = {f'days.{date_str}': day_entry}
                if date_str not in period_days:
                    update_data['periodDays'] = firestore.ArrayUnion([date_str])
                target_cycle.reference.update(update_data)
                threading.Thread(target=predictor.update_prediction, args=(uid, target_cycle)).start()
                return jsonify({'message': 'Merged', 'cycleId': target_cycle.id}), 200
            else:
                new_ref = cycles_ref.document(f'cycle_{date_str}')
                new_ref.set({
                    'startDate': date_str, 'endDate': date_str, 'closed': False,
                    'periodDays': [date_str], 'days': {date_str: day_entry}
                }, merge=True)
                cycle_manager.auto_close_past_cycles(uid, new_ref.id)
                threading.Thread(target=predictor.update_prediction, args=(uid,)).start()
                return jsonify({'message': 'First cycle started', 'cycleId': new_ref.id}), 201
        else:
            if target_cycle:
                target_cycle.reference.update({f'days.{date_str}': day_entry})
                threading.Thread(target=predictor.update_prediction, args=(uid, target_cycle)).start()
                return jsonify({'message': 'Symptoms logged', 'cycleId': target_cycle.id}), 200
            return jsonify({'error': 'No cycle found'}), 400
    except Exception as e:
        logger.error(f"Log day error: {e}")
        return jsonify({'error': 'Server error'}), 500

@app.route('/api/log-symptoms', methods=['POST'])
@require_auth
def log_symptoms(token_uid):
    data = request.get_json()
    uid, date_str, symptoms = data.get('uid'), data.get('date'), data.get('symptoms', [])
    err = _assert_owns(token_uid, uid)
    if err: return err
    
    target_cycle = cycle_manager.get_cycle_for_date(uid, date_str)
    if not target_cycle:
        new_ref = db.collection('users').document(uid).collection('cycles').document(f'cycle_{date_str}')
        new_ref.set({
            'startDate': date_str, 'endDate': date_str, 'closed': False,
            'periodDays': [], 'days': {date_str: {'flow': 'none', 'symptoms': symptoms}}
        })
        threading.Thread(target=predictor.update_prediction, args=(uid, new_ref.get())).start()
        return jsonify({'message': 'New cycle created'}), 201
    
    target_cycle.reference.update({f'days.{date_str}.symptoms': symptoms})
    threading.Thread(target=predictor.update_prediction, args=(uid, target_cycle)).start()
    return jsonify({'message': 'Symptoms saved'}), 200

@app.route('/api/cycle/<uid>/current', methods=['GET'])
@require_auth
def get_current_cycle_route(uid, token_uid):
    err = _assert_owns(token_uid, uid)
    if err: return err
    current = cycle_manager.get_current_cycle(uid)
    if not current: return jsonify({'hasCycle': False}), 200
    
    cycle_data = current.to_dict()
    start_dt = datetime.datetime.strptime(cycle_data['startDate'], '%Y-%m-%d').date()
    current_day = (datetime.datetime.utcnow().date() - start_dt).days
    stats = cycle_manager.calculate_cycle_stats(cycle_data)
    
    return jsonify({
        'hasCycle': True,
        'cycleId': current.id,
        'startDate': cycle_data['startDate'],
        'currentCycleDay': current_day,
        'periodDays': cycle_data.get('periodDays', []),
        'periodDuration': stats['periodDuration'],
        'endoScore': cycle_data.get('endoScore'),
        'riskLevel': cycle_data.get('riskLevel'),
        'shapMarkers': cycle_data.get('shapMarkers', [])
    }), 200

@app.route('/api/cycle/<uid>/history', methods=['GET'])
@require_auth
def get_cycle_history(uid, token_uid):
    err = _assert_owns(token_uid, uid)
    if err: return err
    cycles_ref = db.collection('users').document(uid).collection('cycles')
    results = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).get()
    cycles = []
    for doc in results:
        c = doc.to_dict()
        c['id'] = doc.id
        cycles.append(c)
    return jsonify({'cycles': cycles, 'totalCycles': len(cycles)}), 200

@app.route('/api/cycle/<uid>/recalculate', methods=['POST'])
@require_auth
def recalculate_cycles(uid, token_uid):
    err = _assert_owns(token_uid, uid)
    if err: return err
    cycles_ref = db.collection('users').document(uid).collection('cycles')
    results = cycles_ref.order_by('startDate', direction=firestore.Query.ASCENDING).get()
    cycles = [(doc.id, doc.to_dict()) for doc in results]
    updated = 0
    for i, (doc_id, cycle_data) in enumerate(cycles):
        if not cycle_data.get('closed', False): continue
        if i + 1 < len(cycles):
            next_start = cycles[i + 1][1].get('startDate')
            this_dt = datetime.datetime.strptime(cycle_data.get('startDate'), '%Y-%m-%d')
            next_dt = datetime.datetime.strptime(next_start, '%Y-%m-%d')
            cycles_ref.document(doc_id).update({'cycleLength': (next_dt - this_dt).days})
            updated += 1
    return jsonify({'message': f'Recalculated {updated} cycles', 'updated': updated}), 200

@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'message': 'EndoAI backend is running'}), 200

@app.route('/api/predict/<uid>', methods=['POST'])
@require_auth
def predict_risk(uid, token_uid):
    err = _assert_owns(token_uid, uid)
    if err: return err
    result = predictor.update_prediction(uid)
    return jsonify(result) if result else (jsonify({'error': 'Prediction failed'}), 500)

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=PORT)

from flask import Flask, request, jsonify
from flask_cors import CORS
import firebase_admin
from firebase_admin import credentials, firestore
import bcrypt
import jwt
import datetime
from functools import wraps
import os
from dotenv import load_dotenv
load_dotenv()
app = Flask(__name__)
CORS(app)


JWT_SECRET = os.getenv("JWT_SECRET")
PORT = int(os.getenv("FLASK_PORT", 5000))

cred = credentials.Certificate("serviceAccountKey.json")
firebase_admin.initialize_app(cred)
db = firestore.client()

def require_auth(f):
    """Verify JWT token from Authorization header.
    Injects `token_uid` into kwargs so the route can
    compare it against the uid it is acting on.
    """
    @wraps(f)
    def decorated(*args, **kwargs):
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return jsonify({'error': 'Missing or invalid Authorization header'}), 401
        token = auth_header.split(' ', 1)[1]
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=['HS256'])
        except jwt.ExpiredSignatureError:
            return jsonify({'error': 'Token has expired. Please sign in again.'}), 401
        except jwt.InvalidTokenError:
            return jsonify({'error': 'Invalid token'}), 401
        kwargs['token_uid'] = payload['uid']
        return f(*args, **kwargs)
    return decorated


def _assert_owns(token_uid: str, uid: str):
    """Return a 403 response if token owner ≠ requested uid."""
    if token_uid != uid:
        return jsonify({'error': 'Forbidden: you can only access your own data'}), 403
    return None


@app.route('/api/signup', methods=['POST'])
def signup():
    """Create a new user account"""
    try:
        data = request.get_json()
        name = data.get('name', '').strip()
        email = data.get('email', '').strip().lower()
        password = data.get('password', '')

        if not name or not email or not password:
            return jsonify({'error': 'Name, email and password are required'}), 400

        if len(password) < 6:
            return jsonify({'error': 'Password should be at least 6 characters'}), 400

        # Check if user already exists
        users_ref = db.collection('users')
        existing = users_ref.where('email', '==', email).limit(1).get()

        if len(existing) > 0:
            return jsonify({'error': 'This email is already registered'}), 409

        # Hash the password
        hashed_password = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt())

        # Create user in Firestore
        user_ref = users_ref.document()
        user_ref.set({
            'name': name,
            'email': email,
            'password': hashed_password.decode('utf-8'),
            'createdAt': firestore.SERVER_TIMESTAMP,
            'profile': {
                'age': None,
                'diagnosisDate': None,
            }
        })

        uid = user_ref.id

        # Generate JWT token
        token = jwt.encode({
            'uid': uid,
            'email': email,
            'exp': datetime.datetime.utcnow() + datetime.timedelta(days=30)
        }, JWT_SECRET, algorithm='HS256')

        return jsonify({
            'message': 'Account created successfully',
            'uid': uid,
            'name': name,
            'email': email,
            'token': token
        }), 201

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/signin', methods=['POST'])
def signin():
    """Sign in an existing user"""
    try:
        data = request.get_json()
        email = data.get('email', '').strip().lower()
        password = data.get('password', '')

        if not email or not password:
            return jsonify({'error': 'Email and password are required'}), 400

        # Find user in Firestore
        users_ref = db.collection('users')
        results = users_ref.where('email', '==', email).limit(1).get()

        if len(results) == 0:
            return jsonify({'error': 'No account found with this email'}), 404

        user_doc = results[0]
        user_data = user_doc.to_dict()

        # Verify password
        if not bcrypt.checkpw(password.encode('utf-8'), user_data['password'].encode('utf-8')):
            return jsonify({'error': 'Incorrect password'}), 401

        uid = user_doc.id

        # Generate JWT token
        token = jwt.encode({
            'uid': uid,
            'email': email,
            'exp': datetime.datetime.utcnow() + datetime.timedelta(days=30)
        }, JWT_SECRET, algorithm='HS256')

        return jsonify({
            'message': 'Signed in successfully',
            'uid': uid,
            'name': user_data.get('name', ''),
            'email': email,
            'token': token
        }), 200

    except Exception as e:
        return jsonify({'error': str(e)}), 500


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
                # Don't send the password back!
                user_data.pop('password', None)
                return jsonify(user_data), 200
            else:
                return jsonify({'error': 'User not found'}), 404
        except Exception as e:
            return jsonify({'error': str(e)}), 500

    elif request.method == 'PUT':
        try:
            data = request.get_json()

            # Only allow these fields to be updated
            allowed_fields = ['age', 'height', 'weight', 'notifications']
            profile_update = {}

            for field in allowed_fields:
                if field in data:
                    profile_update[field] = data[field]

            if not profile_update:
                return jsonify({'error': 'No valid fields to update'}), 400

            # Check user exists
            doc_ref = db.collection('users').document(uid)
            doc = doc_ref.get()

            if not doc.exists:
                return jsonify({'error': 'User not found'}), 404

            # Update profile fields
            doc_ref.update({'profile': profile_update})

            return jsonify({
                'message': 'Profile updated successfully',
                'profile': profile_update
            }), 200

        except Exception as e:
            return jsonify({'error': str(e)}), 500



# Gap in period days (in calendar days) to consider it a new cycle
NEW_CYCLE_GAP_DAYS = 14


def _get_current_cycle(uid):
    """Find the current (open) cycle for a user — not marked as closed"""
    cycles_ref = db.collection('users').document(uid).collection('cycles')
    # Get most recent cycles, filter in Python to avoid composite index
    results = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).limit(5).get()
    for doc in results:
        if not doc.to_dict().get('closed', False):
            return doc
    return None


def _get_latest_cycle(uid):
    """Get the most recent cycle (by startDate) regardless of open/closed"""
    cycles_ref = db.collection('users').document(uid).collection('cycles')
    results = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).limit(1).get()
    if len(results) > 0:
        return results[0]
    return None


def _calculate_cycle_stats(cycle_data):
    """Calculate cycleLength, periodDuration, spottingCount from cycle data"""
    stats = {}
    period_days = cycle_data.get('periodDays', [])
    spotting_days = cycle_data.get('spottingDays', [])

    stats['periodDuration'] = len(period_days)
    stats['spottingCount'] = len(spotting_days)

    start = cycle_data.get('startDate')
    end = cycle_data.get('endDate')
    if start and end:
        start_dt = datetime.datetime.strptime(start, '%Y-%m-%d')
        end_dt = datetime.datetime.strptime(end, '%Y-%m-%d')
        stats['cycleLength'] = (end_dt - start_dt).days
    else:
        stats['cycleLength'] = None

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

        if not uid or not date_str:
            return jsonify({'error': 'uid and date are required'}), 400

        err = _assert_owns(token_uid, uid)
        if err:
            return err

        # Build the day entry
        day_entry = {
            'flow': flow,
        }

        is_period = flow in ('heavy', 'medium', 'light')
        is_spotting = flow == 'spotting'

        cycles_ref = db.collection('users').document(uid).collection('cycles')

        # ── Find or create the right cycle ──
        current_cycle = _get_current_cycle(uid)

        if is_period:
            if current_cycle:
                cycle_data = current_cycle.to_dict()
                period_days = cycle_data.get('periodDays', [])

                if len(period_days) > 0:
                    # Check gap from the last period day
                    last_period = max(period_days)
                    last_dt = datetime.datetime.strptime(last_period, '%Y-%m-%d')
                    new_dt = datetime.datetime.strptime(date_str, '%Y-%m-%d')
                    gap = (new_dt - last_dt).days

                    if gap > NEW_CYCLE_GAP_DAYS:
                        # ── Close the old cycle, start a new one ──
                        # endDate stays as it was (last period day already tracked)
                        old_ref = current_cycle.reference
                        old_end = cycle_data.get('endDate') or max(period_days)
                        old_stats = _calculate_cycle_stats({
                            **cycle_data,
                            'endDate': old_end
                        })
                        old_ref.update({
                            'endDate': old_end,
                            'closed': True,
                            'cycleLength': old_stats['cycleLength'],
                            'periodDuration': old_stats['periodDuration'],
                            'spottingCount': old_stats['spottingCount'],
                        })

                        # Create new cycle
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
                        })

                        return jsonify({
                            'message': 'New cycle started',
                            'cycleId': f'cycle_{date_str}',
                            'newCycle': True
                        }), 201
                    # else: same cycle, fall through

                # ── Add period day to current cycle ──
                update_data = {
                    f'days.{date_str}': day_entry,
                }
                if date_str not in period_days:
                    update_data['periodDays'] = firestore.ArrayUnion([date_str])

                # Update endDate if this date is later than current endDate
                current_end = cycle_data.get('endDate')
                if not current_end or date_str > current_end:
                    update_data['endDate'] = date_str

                current_cycle.reference.update(update_data)

                return jsonify({
                    'message': 'Day logged',
                    'cycleId': current_cycle.id,
                    'newCycle': False
                }), 200

            else:
                # ── No current cycle exists → create first one ──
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
                })

                return jsonify({
                    'message': 'First cycle started',
                    'cycleId': f'cycle_{date_str}',
                    'newCycle': True
                }), 201

        else:
            # ── Not a period day (spotting or just symptoms) ──
            if current_cycle:
                update_data = {
                    f'days.{date_str}': day_entry,
                }
                if is_spotting:
                    spotting_days = current_cycle.to_dict().get('spottingDays', [])
                    if date_str not in spotting_days:
                        update_data['spottingDays'] = firestore.ArrayUnion([date_str])

                current_cycle.reference.update(update_data)

                return jsonify({
                    'message': 'Day logged (no period)',
                    'cycleId': current_cycle.id,
                    'newCycle': False
                }), 200
            else:
                # No cycle exists and not a period day — can't assign
                return jsonify({
                    'error': 'No active cycle. Please log a period day first to start a cycle.'
                }), 400

    except Exception as e:
        return jsonify({'error': str(e)}), 500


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
        if err:
            return err

        current_cycle = _get_current_cycle(uid)
        if not current_cycle:
            return jsonify({'error': 'No active cycle. Please log a period day first.'}), 400

        # Update only the symptoms field for this day
        current_cycle.reference.update({
            f'days.{date_str}.symptoms': symptoms,
        })

        return jsonify({
            'message': 'Symptoms saved',
            'date': date_str,
            'count': len(symptoms)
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

        # Calculate current cycle day
        start_dt = datetime.datetime.strptime(cycle_data['startDate'], '%Y-%m-%d')
        today = datetime.datetime.utcnow()
        current_day = (today - start_dt).days + 1

        stats = _calculate_cycle_stats(cycle_data)

        # Get average cycle length from closed cycles
        cycles_ref = db.collection('users').document(uid).collection('cycles')
        all_cycles = cycles_ref.order_by('startDate', direction=firestore.Query.DESCENDING).get()
        closed = [c.to_dict() for c in all_cycles if c.to_dict().get('closed', False)]
        avg_cycle_length = None
        if closed:
            lengths = [c['cycleLength'] for c in closed if c.get('cycleLength')]
            if lengths:
                avg_cycle_length = round(sum(lengths) / len(lengths))

        # Estimate next period
        estimated_next = None
        if avg_cycle_length:
            estimated_next = max(avg_cycle_length - current_day, 0)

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
            cycles.append(c)

        # Calculate averages from closed cycles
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


# ── Health check ──
@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'message': 'EndoAI backend is running'}), 200


# ══════════════════════════════════════════════════════
#  RUN SERVER
# ══════════════════════════════════════════════════════
if __name__ == '__main__':
    app.run(debug=True, port=PORT)

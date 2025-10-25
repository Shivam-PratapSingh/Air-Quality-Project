import os
import sqlite3
import pickle
import numpy as np
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash, check_password_hash
import pandas as pd
from datetime import datetime, timedelta
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from sklearn.metrics import mean_absolute_error, r2_score, mean_squared_error
from scipy import stats
import warnings
warnings.filterwarnings('ignore')

UPLOAD_FOLDER = "uploads"
MODEL_FOLDER = "models"
DB_FILE = "app.db"
ALLOWED_EXTENSIONS = {"csv"}

os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(MODEL_FOLDER, exist_ok=True)

app = Flask(__name__)
app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER
app.config["MODEL_FOLDER"] = MODEL_FOLDER
CORS(app, origins="*")

# ---- Database helpers ----
def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fname TEXT,
        lname TEXT,
        email TEXT UNIQUE,
        password_hash TEXT,
        created_at TEXT
    )
    """)
    cur.execute("""
    CREATE TABLE IF NOT EXISTS dataset_meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        filename TEXT,
        uploaded_at TEXT,
        rows INTEGER,
        cols INTEGER
    )
    """)
    cur.execute("""
    CREATE TABLE IF NOT EXISTS predictions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        city TEXT,
        date TEXT,
        prediction REAL,
        confidence TEXT,
        created_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users (id)
    )
    """)
    conn.commit()
    conn.close()

init_db()

# ---- Utilities ----
def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS

DATA_CACHE = {
    'df': None,
    'city_col': None,
    'date_col': None,
    'pollutant_col': None,
    'aggregates': {},
    'global_mean': None,
    'model': None,
    'label_encoders': {},
    'feature_cols': [],
    'timeseries_data': {},
    'cities': [],
    'model_metrics': {},
    'date_range': {},
    'statistics': {}
}

def find_column(df, possible_names):
    """Find column by possible names (case-insensitive)"""
    df_cols_lower = {c.lower(): c for c in df.columns}
    for name in possible_names:
        if name.lower() in df_cols_lower:
            return df_cols_lower[name.lower()]
    return None

def calculate_statistics(df, city_col, pollutant_col):
    """Calculate comprehensive statistics"""
    stats_data = {}
    
    if not pollutant_col:
        return stats_data
    
    df_clean = df.copy()
    df_clean[pollutant_col] = pd.to_numeric(df_clean[pollutant_col], errors='coerce')
    df_clean = df_clean.dropna(subset=[pollutant_col])
    
    # Global statistics
    stats_data['global'] = {
        'mean': float(df_clean[pollutant_col].mean()),
        'median': float(df_clean[pollutant_col].median()),
        'std': float(df_clean[pollutant_col].std()),
        'min': float(df_clean[pollutant_col].min()),
        'max': float(df_clean[pollutant_col].max()),
        'q25': float(df_clean[pollutant_col].quantile(0.25)),
        'q75': float(df_clean[pollutant_col].quantile(0.75))
    }
    
    # City-wise statistics
    if city_col:
        city_stats = {}
        for city in df_clean[city_col].unique():
            city_data = df_clean[df_clean[city_col] == city][pollutant_col]
            if len(city_data) > 0:
                city_stats[str(city)] = {
                    'mean': float(city_data.mean()),
                    'median': float(city_data.median()),
                    'std': float(city_data.std()),
                    'min': float(city_data.min()),
                    'max': float(city_data.max()),
                    'count': int(len(city_data))
                }
        stats_data['by_city'] = city_stats
    
    return stats_data

def calculate_trends(df, city_col, date_col, pollutant_col):
    """Calculate trends and seasonality"""
    trends = {}
    
    if not date_col or not pollutant_col:
        return trends
    
    df_trend = df.copy()
    df_trend['_parsed_date'] = pd.to_datetime(df_trend[date_col], errors='coerce')
    df_trend = df_trend.dropna(subset=['_parsed_date'])
    df_trend[pollutant_col] = pd.to_numeric(df_trend[pollutant_col], errors='coerce')
    df_trend = df_trend.dropna(subset=[pollutant_col])
    
    # Overall trend
    df_trend['year'] = df_trend['_parsed_date'].dt.year
    yearly = df_trend.groupby('year')[pollutant_col].mean().reset_index()
    
    if len(yearly) >= 2:
        # Linear regression for trend
        years = yearly['year'].values
        values = yearly[pollutant_col].values
        slope, intercept, r_value, p_value, std_err = stats.linregress(years, values)
        
        trends['overall'] = {
            'slope': float(slope),
            'trend': 'increasing' if slope > 0 else 'decreasing',
            'r_squared': float(r_value ** 2),
            'yearly_change': float(slope),
            'yearly_data': yearly.to_dict(orient='records')
        }
    
    # Monthly seasonality
    df_trend['month'] = df_trend['_parsed_date'].dt.month
    monthly = df_trend.groupby('month')[pollutant_col].mean().reset_index()
    
    trends['seasonality'] = {
        'monthly_avg': monthly.to_dict(orient='records'),
        'peak_month': int(monthly.loc[monthly[pollutant_col].idxmax()]['month']),
        'low_month': int(monthly.loc[monthly[pollutant_col].idxmin()]['month'])
    }
    
    return trends

def prepare_features(df, city_col, date_col, pollutant_col):
    """Prepare features for ML model"""
    df_ml = df.copy()
    
    # Parse dates
    if date_col:
        df_ml['_parsed_date'] = pd.to_datetime(df_ml[date_col], errors='coerce')
        df_ml = df_ml.dropna(subset=['_parsed_date'])
        
        # Extract date features
        df_ml['year'] = df_ml['_parsed_date'].dt.year
        df_ml['month'] = df_ml['_parsed_date'].dt.month
        df_ml['day'] = df_ml['_parsed_date'].dt.day
        df_ml['day_of_week'] = df_ml['_parsed_date'].dt.dayofweek
        df_ml['quarter'] = df_ml['_parsed_date'].dt.quarter
        df_ml['day_of_year'] = df_ml['_parsed_date'].dt.dayofyear
        df_ml['week_of_year'] = df_ml['_parsed_date'].dt.isocalendar().week.astype(int)
        
        # Cyclical encoding for month
        df_ml['month_sin'] = np.sin(2 * np.pi * df_ml['month'] / 12)
        df_ml['month_cos'] = np.cos(2 * np.pi * df_ml['month'] / 12)
    
    # Encode city
    if city_col:
        le_city = LabelEncoder()
        df_ml['city_encoded'] = le_city.fit_transform(df_ml[city_col].astype(str))
        DATA_CACHE['label_encoders']['city'] = le_city
    
    # Clean pollutant column
    if pollutant_col:
        df_ml[pollutant_col] = pd.to_numeric(df_ml[pollutant_col], errors='coerce')
        df_ml = df_ml.dropna(subset=[pollutant_col])
        df_ml = df_ml[df_ml[pollutant_col] > 0]
    
    return df_ml

def train_ml_model(df, city_col, date_col, pollutant_col):
    """Train ML model for predictions"""
    try:
        df_ml = prepare_features(df, city_col, date_col, pollutant_col)
        
        if len(df_ml) < 50:
            return None, "Insufficient data for training (need at least 50 records)"
        
        # Define features
        feature_cols = ['year', 'month', 'day', 'day_of_week', 'quarter', 
                       'day_of_year', 'week_of_year', 'month_sin', 'month_cos']
        if city_col:
            feature_cols.append('city_encoded')
        
        X = df_ml[feature_cols]
        y = df_ml[pollutant_col]
        
        # Split data
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, random_state=42
        )
        
        # Train model
        model = GradientBoostingRegressor(
            n_estimators=150,
            learning_rate=0.08,
            max_depth=6,
            min_samples_split=5,
            min_samples_leaf=2,
            random_state=42
        )
        model.fit(X_train, y_train)
        
        # Evaluate
        y_pred = model.predict(X_test)
        mae = mean_absolute_error(y_test, y_pred)
        rmse = np.sqrt(mean_squared_error(y_test, y_pred))
        r2 = r2_score(y_test, y_pred)
        
        # Feature importance
        feature_importance = dict(zip(feature_cols, model.feature_importances_))
        sorted_features = sorted(feature_importance.items(), key=lambda x: x[1], reverse=True)
        
        # Store model and metadata
        DATA_CACHE['model'] = model
        DATA_CACHE['feature_cols'] = feature_cols
        DATA_CACHE['model_metrics'] = {
            'mae': float(mae),
            'rmse': float(rmse),
            'r2': float(r2),
            'train_samples': len(X_train),
            'test_samples': len(X_test),
            'feature_importance': [[f[0], float(f[1])] for f in sorted_features[:5]]
        }
        
        # Save model
        model_path = os.path.join(app.config["MODEL_FOLDER"], "air_quality_model.pkl")
        with open(model_path, 'wb') as f:
            pickle.dump({
                'model': model,
                'feature_cols': feature_cols,
                'label_encoders': DATA_CACHE['label_encoders'],
                'metrics': DATA_CACHE['model_metrics']
            }, f)
        
        return model, None
    except Exception as e:
        return None, str(e)

def compute_timeseries_data(df, city_col, date_col, pollutant_col, city_filter=None, year_range=None):
    """Compute time series data for charts with optional filters"""
    timeseries = {}
    
    if not date_col or not pollutant_col:
        return timeseries
    
    df_ts = df.copy()
    df_ts['_parsed_date'] = pd.to_datetime(df_ts[date_col], errors='coerce')
    df_ts = df_ts.dropna(subset=['_parsed_date'])
    df_ts[pollutant_col] = pd.to_numeric(df_ts[pollutant_col], errors='coerce')
    df_ts = df_ts.dropna(subset=[pollutant_col])
    
    # Apply filters
    if city_filter and city_filter != 'all' and city_col:
        df_ts = df_ts[df_ts[city_col].str.strip().str.lower() == city_filter.strip().lower()]
    
    if year_range:
        if isinstance(year_range, str) and '-' in year_range:
            start_year, end_year = map(int, year_range.split('-'))
            df_ts = df_ts[
                (df_ts['_parsed_date'].dt.year >= start_year) & 
                (df_ts['_parsed_date'].dt.year <= end_year)
            ]
        elif year_range:
            year = int(year_range)
            df_ts = df_ts[df_ts['_parsed_date'].dt.year == year]
    
    # Create year-month column
    df_ts['year_month'] = df_ts['_parsed_date'].dt.to_period('M').astype(str)
    
    if city_col and (not city_filter or city_filter == 'all'):
        # Group by city and year-month
        grouped = df_ts.groupby([city_col, 'year_month'])[pollutant_col].mean().reset_index()
        
        # Get top cities by data points
        city_counts = grouped[city_col].value_counts()
        top_cities = city_counts.head(5).index.tolist()
        
        for city in top_cities:
            city_data = grouped[grouped[city_col] == city].sort_values('year_month')
            timeseries[str(city)] = {
                'labels': city_data['year_month'].tolist(),
                'values': city_data[pollutant_col].round(2).tolist()
            }
    else:
        # Single city or overall
        grouped = df_ts.groupby('year_month')[pollutant_col].mean().reset_index()
        grouped = grouped.sort_values('year_month')
        
        label = city_filter if city_filter and city_filter != 'all' else 'overall'
        timeseries[label] = {
            'labels': grouped['year_month'].tolist(),
            'values': grouped[pollutant_col].round(2).tolist()
        }
    
    return timeseries

def get_top_cities(df, city_col, pollutant_col, limit=5):
    """Get top cities by average pollutant value"""
    if not city_col or not pollutant_col:
        return []
    
    df_copy = df.copy()
    df_copy[pollutant_col] = pd.to_numeric(df_copy[pollutant_col], errors='coerce')
    df_copy = df_copy.dropna(subset=[pollutant_col])
    
    # Get average value for each city
    city_avg = df_copy.groupby(city_col)[pollutant_col].mean().reset_index()
    city_avg = city_avg.sort_values(pollutant_col, ascending=False).head(limit)
    
    return [
        {'city': str(row[city_col]), 'value': round(float(row[pollutant_col]), 2)}
        for _, row in city_avg.iterrows()
    ]

def get_comparison_data(df, city_col, date_col, pollutant_col, cities):
    """Get comparison data for multiple cities"""
    if not city_col or not date_col or not pollutant_col or not cities:
        return {}
    
    df_comp = df.copy()
    df_comp['_parsed_date'] = pd.to_datetime(df_comp[date_col], errors='coerce')
    df_comp = df_comp.dropna(subset=['_parsed_date'])
    df_comp[pollutant_col] = pd.to_numeric(df_comp[pollutant_col], errors='coerce')
    df_comp = df_comp.dropna(subset=[pollutant_col])
    
    comparison = {}
    for city in cities:
        city_data = df_comp[df_comp[city_col].str.strip().str.lower() == city.strip().lower()]
        if len(city_data) > 0:
            comparison[city] = {
                'mean': float(city_data[pollutant_col].mean()),
                'median': float(city_data[pollutant_col].median()),
                'max': float(city_data[pollutant_col].max()),
                'min': float(city_data[pollutant_col].min()),
                'std': float(city_data[pollutant_col].std()),
                'data_points': int(len(city_data))
            }
    
    return comparison

def load_uploaded_csv(path):
    """Load and analyze CSV with ML training"""
    try:
        df = pd.read_csv(path, low_memory=False)
    except Exception:
        df = pd.read_csv(path, encoding="utf-8", low_memory=False)
    
    # Normalize column names
    df.columns = [c.strip() for c in df.columns]
    
    # Find columns
    city_col = find_column(df, ["city", "location", "station", "site", "City"])
    date_col = find_column(df, ["date", "datetime", "timestamp", "time", "Date"])
    pm25_col = find_column(df, ["pm2.5", "pm25", "pm_2_5", "pm_2.5", "PM2.5"])
    no2_col = find_column(df, ["no2", "n02", "nitrogen_dioxide", "NO2"])
    
    # Choose pollutant
    pollutant_col = None
    if pm25_col:
        pollutant_col = pm25_col
    elif no2_col:
        pollutant_col = no2_col
    else:
        numeric_cols = df.select_dtypes(include=['number']).columns.tolist()
        pollutant_col = numeric_cols[0] if numeric_cols else None
    
    # Compute aggregates
    aggregates = {}
    global_mean = None
    
    if pollutant_col:
        df[pollutant_col] = pd.to_numeric(df[pollutant_col], errors='coerce')
        global_mean = float(df[pollutant_col].dropna().mean()) if not df[pollutant_col].dropna().empty else None
        
        if date_col:
            df['_parsed_date'] = pd.to_datetime(df[date_col], errors='coerce')
            df['_ym'] = df['_parsed_date'].dt.to_period('M').astype(str).fillna('unknown')
            
            if city_col:
                grouped = df.groupby([city_col, '_ym'], dropna=True)[pollutant_col].mean().reset_index()
                for _, row in grouped.iterrows():
                    key = (str(row[city_col]).strip(), str(row['_ym']))
                    aggregates[key] = float(row[pollutant_col]) if pd.notna(row[pollutant_col]) else None
    
    # Get unique cities
    cities = []
    if city_col:
        cities = sorted(df[city_col].dropna().unique().astype(str).tolist())
    
    # Get date range
    date_range = {}
    if date_col:
        df['_parsed_date'] = pd.to_datetime(df[date_col], errors='coerce')
        valid_dates = df['_parsed_date'].dropna()
        if len(valid_dates) > 0:
            date_range = {
                'min_year': int(valid_dates.dt.year.min()),
                'max_year': int(valid_dates.dt.year.max())
            }
    
    # Calculate statistics
    statistics = calculate_statistics(df, city_col, pollutant_col)
    
    # Calculate trends
    trends = calculate_trends(df, city_col, date_col, pollutant_col)
    
    # Compute time series data
    timeseries_data = compute_timeseries_data(df, city_col, date_col, pollutant_col)
    
    # Get top cities
    top_cities = get_top_cities(df, city_col, pollutant_col)
    
    # Train ML model
    model, error = train_ml_model(df, city_col, date_col, pollutant_col)
    
    # Store in cache
    DATA_CACHE['df'] = df
    DATA_CACHE['city_col'] = city_col
    DATA_CACHE['date_col'] = date_col
    DATA_CACHE['pollutant_col'] = pollutant_col
    DATA_CACHE['aggregates'] = aggregates
    DATA_CACHE['global_mean'] = global_mean
    DATA_CACHE['timeseries_data'] = timeseries_data
    DATA_CACHE['cities'] = cities
    DATA_CACHE['date_range'] = date_range
    DATA_CACHE['statistics'] = statistics
    DATA_CACHE['trends'] = trends
    
    return {
        'rows': int(df.shape[0]),
        'cols': int(df.shape[1]),
        'city_col': city_col,
        'date_col': date_col,
        'pollutant_col': pollutant_col,
        'global_mean': global_mean,
        'cities': cities[:20],
        'top_cities': top_cities,
        'date_range': date_range,
        'statistics': statistics.get('global', {}),
        'trends': trends,
        'model_trained': model is not None,
        'model_error': error,
        'model_metrics': DATA_CACHE.get('model_metrics', {})
    }

# ---- Auth endpoints ----
@app.route("/api/register", methods=["POST"])
def api_register():
    data = request.get_json(force=True)
    fname = data.get("fname", "").strip()
    lname = data.get("lname", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({"ok": False, "error": "Email and password required."}), 400

    pwd_hash = generate_password_hash(password)
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("INSERT INTO users (fname, lname, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                    (fname, lname, email, pwd_hash, datetime.utcnow().isoformat()))
        conn.commit()
        return jsonify({"ok": True, "message": "Registered."})
    except sqlite3.IntegrityError:
        return jsonify({"ok": False, "error": "Email already registered."}), 400
    finally:
        conn.close()

@app.route("/api/login", methods=["POST"])
def api_login():
    data = request.get_json(force=True)
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({"ok": False, "error": "Email and password required."}), 400

    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT * FROM users WHERE email = ?", (email,))
    row = cur.fetchone()
    conn.close()
    
    if not row:
        return jsonify({"ok": False, "error": "Invalid credentials."}), 401

    if not check_password_hash(row["password_hash"], password):
        return jsonify({"ok": False, "error": "Invalid credentials."}), 401

    token = f"demo-token-{row['id']}"
    return jsonify({
        "ok": True, 
        "token": token, 
        "user": {
            "id": row["id"], 
            "email": row["email"], 
            "fname": row["fname"], 
            "lname": row["lname"]
        }
    })

# ---- CSV upload & preview ----
@app.route("/api/upload_csv", methods=["POST"])
def api_upload_csv():
    if "file" not in request.files:
        return jsonify({"ok": False, "error": "No file part"}), 400
    
    file = request.files["file"]
    if file.filename == "":
        return jsonify({"ok": False, "error": "No selected file"}), 400
    
    if file and allowed_file(file.filename):
        filename = secure_filename(file.filename)
        save_path = os.path.join(app.config["UPLOAD_FOLDER"], filename)
        file.save(save_path)

        # Load and analyze
        meta = load_uploaded_csv(save_path)

        # Store metadata in db
        conn = get_db()
        cur = conn.cursor()
        cur.execute("INSERT OR REPLACE INTO dataset_meta (id, filename, uploaded_at, rows, cols) VALUES (1, ?, ?, ?, ?)",
                    (filename, datetime.utcnow().isoformat(), meta["rows"], meta["cols"]))
        conn.commit()
        conn.close()

        # Preview data
        preview = []
        df = DATA_CACHE.get("df")
        if df is not None:
            preview = df.head(10).fillna("").to_dict(orient="records")

        return jsonify({
            "ok": True,
            "meta": meta,
            "preview": preview
        })
    else:
        return jsonify({"ok": False, "error": "Invalid file type"}), 400

@app.route("/api/data_preview", methods=["GET"])
def api_data_preview():
    df = DATA_CACHE.get("df")
    if df is None:
        return jsonify({"ok": False, "error": "No dataset uploaded"}), 404
    
    rows = int(request.args.get("rows", 20))
    data = df.head(rows).fillna("").to_dict(orient="records")
    return jsonify({"ok": True, "data": data})

@app.route("/api/dataset_meta", methods=["GET"])
def api_dataset_meta():
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT * FROM dataset_meta WHERE id=1")
    row = cur.fetchone()
    conn.close()
    
    if not row:
        return jsonify({"ok": False, "error": "No dataset uploaded"}), 404
    
    meta = dict(row)
    meta['date_range'] = DATA_CACHE.get('date_range', {})
    meta['statistics'] = DATA_CACHE.get('statistics', {}).get('global', {})
    meta['trends'] = DATA_CACHE.get('trends', {})
    meta['top_cities'] = get_top_cities(
        DATA_CACHE.get('df'), 
        DATA_CACHE.get('city_col'), 
        DATA_CACHE.get('pollutant_col')
    ) if DATA_CACHE.get('df') is not None else []
    
    return jsonify({"ok": True, "meta": meta})

@app.route("/api/timeseries_data", methods=["GET"])
def api_timeseries_data():
    """Get time series data for charts with optional filters"""
    df = DATA_CACHE.get('df')
    if df is None:
        return jsonify({"ok": False, "error": "No dataset uploaded"}), 404
    
    # Get filter parameters
    city_filter = request.args.get('city', 'all')
    year_range = request.args.get('year_range', None)
    
    # Compute filtered time series
    timeseries = compute_timeseries_data(
        df,
        DATA_CACHE.get('city_col'),
        DATA_CACHE.get('date_col'),
        DATA_CACHE.get('pollutant_col'),
        city_filter=city_filter if city_filter != 'all' else None,
        year_range=year_range
    )
    
    if not timeseries:
        return jsonify({"ok": False, "error": "No time series data available"}), 404
    
    return jsonify({"ok": True, "timeseries": timeseries})

@app.route("/api/cities", methods=["GET"])
def api_cities():
    """Get list of cities from dataset"""
    cities = DATA_CACHE.get('cities', [])
    return jsonify({"ok": True, "cities": cities})

@app.route("/api/statistics", methods=["GET"])
def api_statistics():
    """Get statistical analysis"""
    statistics = DATA_CACHE.get('statistics', {})
    if not statistics:
        return jsonify({"ok": False, "error": "No statistics available"}), 404
    
    return jsonify({"ok": True, "statistics": statistics})

@app.route("/api/trends", methods=["GET"])
def api_trends():
    """Get trend analysis"""
    trends = DATA_CACHE.get('trends', {})
    if not trends:
        return jsonify({"ok": False, "error": "No trends available"}), 404
    
    return jsonify({"ok": True, "trends": trends})

@app.route("/api/compare_cities", methods=["POST"])
def api_compare_cities():
    """Compare multiple cities"""
    data = request.get_json(force=True)
    cities = data.get('cities', [])
    
    if not cities or len(cities) < 2:
        return jsonify({"ok": False, "error": "Please select at least 2 cities"}), 400
    
    df = DATA_CACHE.get('df')
    if df is None:
        return jsonify({"ok": False, "error": "No dataset uploaded"}), 404
    
    comparison = get_comparison_data(
        df,
        DATA_CACHE.get('city_col'),
        DATA_CACHE.get('date_col'),
        DATA_CACHE.get('pollutant_col'),
        cities
    )
    
    return jsonify({"ok": True, "comparison": comparison})

@app.route("/api/model_info", methods=["GET"])
def api_model_info():
    """Get ML model information"""
    model = DATA_CACHE.get('model')
    if not model:
        return jsonify({"ok": False, "error": "No model trained"}), 404
    
    metrics = DATA_CACHE.get('model_metrics', {})
    return jsonify({
        "ok": True,
        "model_type": "Gradient Boosting Regressor",
        "metrics": metrics,
        "features": DATA_CACHE.get('feature_cols', [])
    })

# ---- Prediction endpoint ----
@app.route("/api/predict", methods=["POST"])
def api_predict():
    """ML-based prediction endpoint"""
    data = request.get_json(force=True)
    city = (data.get("city") or "").strip()
    date_str = (data.get("date") or "").strip()

    if not city or not date_str:
        return jsonify({"ok": False, "error": "city and date required (format YYYY-MM)."}), 400

    model = DATA_CACHE.get('model')
    
    if model is None:
        return fallback_prediction(city, date_str)
    
    try:
        # Parse date
        date_parts = date_str.split('-')
        if len(date_parts) != 2:
            return jsonify({"ok": False, "error": "Date format should be YYYY-MM"}), 400
        
        year = int(date_parts[0])
        month = int(date_parts[1])
        
        # Create feature vector
        day = 15
        date_obj = datetime(year, month, day)
        
        features = {
            'year': year,
            'month': month,
            'day': day,
            'day_of_week': date_obj.weekday(),
            'quarter': (month - 1) // 3 + 1,
            'day_of_year': date_obj.timetuple().tm_yday,
            'week_of_year': date_obj.isocalendar()[1],
            'month_sin': np.sin(2 * np.pi * month / 12),
            'month_cos': np.cos(2 * np.pi * month / 12)
        }
        
        # Encode city if needed
        if 'city_encoded' in DATA_CACHE.get('feature_cols', []):
            le_city = DATA_CACHE['label_encoders'].get('city')
            if le_city:
                try:
                    features['city_encoded'] = le_city.transform([city])[0]
                except:
                    features['city_encoded'] = 0
        
        # Create feature array
        feature_cols = DATA_CACHE.get('feature_cols', [])
        X = np.array([[features[col] for col in feature_cols]])
        
        # Predict
        prediction = model.predict(X)[0]
        
        # Calculate confidence based on model metrics
        r2 = DATA_CACHE.get('model_metrics', {}).get('r2', 0.5)
        confidence = int(max(50, min(95, r2 * 100)))
        
        # Prediction interval (approximate)
        mae = DATA_CACHE.get('model_metrics', {}).get('mae', prediction * 0.1)
        lower_bound = max(0, prediction - 1.96 * mae)
        upper_bound = prediction + 1.96 * mae
        
        return jsonify({
            "ok": True,
            "prediction": round(float(prediction), 2),
            "lower_bound": round(float(lower_bound), 2),
            "upper_bound": round(float(upper_bound), 2),
            "units": "µg/m³",
            "confidence": f"{confidence}%",
            "model_type": "ML (Gradient Boosting)"
        })
    
    except Exception as e:
        return fallback_prediction(city, date_str)

@app.route("/api/predict_batch", methods=["POST"])
def api_predict_batch():
    """Batch prediction for multiple dates"""
    data = request.get_json(force=True)
    city = (data.get("city") or "").strip()
    months = data.get("months", 6)  # Default 6 months ahead
    
    if not city:
        return jsonify({"ok": False, "error": "city required"}), 400
    
    model = DATA_CACHE.get('model')
    if model is None:
        return jsonify({"ok": False, "error": "No model trained"}), 404
    
    try:
        # Generate future dates
        current_date = datetime.now()
        predictions = []
        
        for i in range(1, months + 1):
            future_date = current_date + timedelta(days=30 * i)
            year = future_date.year
            month = future_date.month
            day = 15
            
            features = {
                'year': year,
                'month': month,
                'day': day,
                'day_of_week': future_date.weekday(),
                'quarter': (month - 1) // 3 + 1,
                'day_of_year': future_date.timetuple().tm_yday,
                'week_of_year': future_date.isocalendar()[1],
                'month_sin': np.sin(2 * np.pi * month / 12),
                'month_cos': np.cos(2 * np.pi * month / 12)
            }
            
            # Encode city
            if 'city_encoded' in DATA_CACHE.get('feature_cols', []):
                le_city = DATA_CACHE['label_encoders'].get('city')
                if le_city:
                    try:
                        features['city_encoded'] = le_city.transform([city])[0]
                    except:
                        features['city_encoded'] = 0
            
            # Create feature array
            feature_cols = DATA_CACHE.get('feature_cols', [])
            X = np.array([[features[col] for col in feature_cols]])
            
            # Predict
            prediction = model.predict(X)[0]
            
            predictions.append({
                'date': future_date.strftime('%Y-%m'),
                'value': round(float(prediction), 2)
            })
        
        r2 = DATA_CACHE.get('model_metrics', {}).get('r2', 0.5)
        confidence = int(max(50, min(95, r2 * 100)))
        
        return jsonify({
            "ok": True,
            "city": city,
            "predictions": predictions,
            "confidence": f"{confidence}%"
        })
    
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500

def fallback_prediction(city, date_str):
    """Fallback prediction using aggregates"""
    aggregates = DATA_CACHE.get("aggregates", {})
    global_mean = DATA_CACHE.get("global_mean")
    
    key = (city, date_str)
    val = aggregates.get(key)
    
    # Try case-insensitive match
    if val is None:
        for (c, ym), v in aggregates.items():
            if c.strip().lower() == city.strip().lower() and ym == date_str:
                val = v
                break
    
    # Try city average
    if val is None:
        city_vals = [v for (c, ym), v in aggregates.items() 
                     if c.strip().lower() == city.strip().lower() and v is not None]
        if city_vals:
            val = float(sum(city_vals) / len(city_vals))
    
    # Use global mean
    if val is None and global_mean is not None:
        val = global_mean
    
    if val is None:
        return jsonify({"ok": False, "error": "Insufficient data for prediction."}), 422
    
    confidence = "60%"
    if (city, date_str) in aggregates:
        confidence = "82%"
    elif any(c.strip().lower() == city.strip().lower() for (c, ym) in aggregates.keys()):
        confidence = "70%"
    
    return jsonify({
        "ok": True,
        "prediction": round(val, 2),
        "units": "µg/m³",
        "confidence": confidence,
        "model_type": "Aggregate-based"
    })

@app.route("/api/export_data", methods=["POST"])
def api_export_data():
    """Export filtered data as CSV"""
    data = request.get_json(force=True)
    city_filter = data.get('city', 'all')
    year_range = data.get('year_range', None)
    
    df = DATA_CACHE.get('df')
    if df is None:
        return jsonify({"ok": False, "error": "No dataset uploaded"}), 404
    
    df_export = df.copy()
    city_col = DATA_CACHE.get('city_col')
    date_col = DATA_CACHE.get('date_col')
    
    # Apply filters
    if city_filter and city_filter != 'all' and city_col:
        df_export = df_export[df_export[city_col].str.strip().str.lower() == city_filter.strip().lower()]
    
    if year_range and date_col:
        df_export['_parsed_date'] = pd.to_datetime(df_export[date_col], errors='coerce')
        if '-' in str(year_range):
            start_year, end_year = map(int, str(year_range).split('-'))
            df_export = df_export[
                (df_export['_parsed_date'].dt.year >= start_year) & 
                (df_export['_parsed_date'].dt.year <= end_year)
            ]
        else:
            year = int(year_range)
            df_export = df_export[df_export['_parsed_date'].dt.year == year]
        
        df_export = df_export.drop(columns=['_parsed_date'])
    
    # Save to file
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    filename = f"export_{timestamp}.csv"
    filepath = os.path.join(app.config["UPLOAD_FOLDER"], filename)
    df_export.to_csv(filepath, index=False)
    
    return jsonify({
        "ok": True,
        "filename": filename,
        "rows": len(df_export),
        "download_url": f"/uploads/{filename}"
    })

@app.route("/uploads/<path:filename>")
def uploaded_file(filename):
    return send_from_directory(app.config["UPLOAD_FOLDER"], filename, as_attachment=True)

@app.route("/api/health")
def health():
    return jsonify({"ok": True, "status": "running"})

@app.route("/")
def index():
    return jsonify({
        "ok": True,
        "message": "AirQualityX API",
        "version": "2.0",
        "endpoints": [
            "/api/register",
            "/api/login",
            "/api/upload_csv",
            "/api/data_preview",
            "/api/dataset_meta",
            "/api/timeseries_data",
            "/api/cities",
            "/api/statistics",
            "/api/trends",
            "/api/compare_cities",
            "/api/model_info",
            "/api/predict",
            "/api/predict_batch",
            "/api/export_data",
            "/api/health"
        ]
    })

if __name__ == "__main__":
    app.run(port=5000, debug=True)
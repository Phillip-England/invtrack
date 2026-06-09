use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{Html, IntoResponse, Response},
    routing::{delete, get},
};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool, sqlite::SqlitePoolOptions};
use std::{net::SocketAddr, path::Path as FsPath};
use tower_http::{services::ServeDir, trace::TraceLayer};

#[derive(Clone)]
struct AppState {
    db: SqlitePool,
}

#[derive(Debug)]
struct AppError {
    status: StatusCode,
    message: String,
}

impl AppError {
    fn bad_request(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            message: message.into(),
        }
    }

    fn not_found(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
            message: message.into(),
        }
    }
}

impl From<sqlx::Error> for AppError {
    fn from(error: sqlx::Error) -> Self {
        Self {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            message: error.to_string(),
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (
            self.status,
            Json(ErrorResponse {
                error: self.message,
            }),
        )
            .into_response()
    }
}

type AppResult<T> = Result<T, AppError>;

#[derive(Serialize)]
struct ErrorResponse {
    error: String,
}

#[derive(Serialize, FromRow)]
struct Store {
    id: i64,
    name: String,
}

#[derive(Deserialize)]
struct CreateStore {
    name: String,
}

#[derive(Serialize, FromRow)]
struct Vendor {
    id: i64,
    store_id: i64,
    name: String,
    color: String,
}

#[derive(Deserialize)]
struct CreateVendor {
    name: String,
    color: String,
}

#[derive(Serialize, FromRow)]
struct Invoice {
    id: i64,
    store_id: i64,
    vendor_id: i64,
    vendor_name: String,
    vendor_color: String,
    date: String,
}

#[derive(Deserialize)]
struct CreateInvoice {
    vendor_id: i64,
    date: String,
}

#[derive(Deserialize)]
struct MonthQuery {
    year: i32,
    month: u32,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            std::env::var("RUST_LOG").unwrap_or_else(|_| "invtrack=info,tower_http=info".into()),
        )
        .init();

    let database_url =
        std::env::var("DATABASE_URL").unwrap_or_else(|_| "sqlite:invtrack.db".into());
    ensure_sqlite_file(&database_url)?;

    let db = SqlitePoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await?;
    initialize_database(&db).await?;

    let state = AppState { db };
    let static_dir = std::env::var("INVTRACK_STATIC_DIR").unwrap_or_else(|_| "static".into());
    let app = Router::new()
        .route("/", get(index))
        .route("/api/stores", get(list_stores).post(create_store))
        .route(
            "/api/stores/{store_id}/vendors",
            get(list_vendors).post(create_vendor),
        )
        .route(
            "/api/stores/{store_id}/invoices",
            get(list_invoices).post(create_invoice),
        )
        .route("/api/invoices/{invoice_id}", delete(delete_invoice))
        .nest_service("/static", ServeDir::new(static_dir))
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let port = std::env::var("PORT").unwrap_or_else(|_| "3000".into());
    let addr: SocketAddr = format!("127.0.0.1:{port}").parse()?;
    println!("InvTrack is running at http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

fn ensure_sqlite_file(database_url: &str) -> Result<(), Box<dyn std::error::Error>> {
    if let Some(path) = database_url.strip_prefix("sqlite:") {
        if path != ":memory:" && !FsPath::new(path).exists() {
            std::fs::File::create(path)?;
        }
    }
    Ok(())
}

async fn initialize_database(db: &SqlitePool) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS stores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        "#,
    )
    .execute(db)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS vendors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            store_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            color TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
            UNIQUE (store_id, name)
        );
        "#,
    )
    .execute(db)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS invoices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            store_id INTEGER NOT NULL,
            vendor_id INTEGER NOT NULL,
            date TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
            FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
        );
        "#,
    )
    .execute(db)
    .await?;

    Ok(())
}

async fn index() -> Html<&'static str> {
    Html(include_str!("../static/index.html"))
}

async fn list_stores(State(state): State<AppState>) -> AppResult<Json<Vec<Store>>> {
    let stores = sqlx::query_as::<_, Store>("SELECT id, name FROM stores ORDER BY name")
        .fetch_all(&state.db)
        .await?;
    Ok(Json(stores))
}

async fn create_store(
    State(state): State<AppState>,
    Json(payload): Json<CreateStore>,
) -> AppResult<(StatusCode, Json<Store>)> {
    let name = clean_name(payload.name)?;
    let result = sqlx::query("INSERT INTO stores (name) VALUES (?)")
        .bind(&name)
        .execute(&state.db)
        .await
        .map_err(map_constraint_error)?;

    let store = Store {
        id: result.last_insert_rowid(),
        name,
    };
    Ok((StatusCode::CREATED, Json(store)))
}

async fn list_vendors(
    State(state): State<AppState>,
    Path(store_id): Path<i64>,
) -> AppResult<Json<Vec<Vendor>>> {
    require_store(&state.db, store_id).await?;
    let vendors = sqlx::query_as::<_, Vendor>(
        "SELECT id, store_id, name, color FROM vendors WHERE store_id = ? ORDER BY name",
    )
    .bind(store_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(vendors))
}

async fn create_vendor(
    State(state): State<AppState>,
    Path(store_id): Path<i64>,
    Json(payload): Json<CreateVendor>,
) -> AppResult<(StatusCode, Json<Vendor>)> {
    require_store(&state.db, store_id).await?;
    let name = clean_name(payload.name)?;
    let color = clean_hex_color(payload.color)?;

    let result = sqlx::query("INSERT INTO vendors (store_id, name, color) VALUES (?, ?, ?)")
        .bind(store_id)
        .bind(&name)
        .bind(&color)
        .execute(&state.db)
        .await
        .map_err(map_constraint_error)?;

    let vendor = Vendor {
        id: result.last_insert_rowid(),
        store_id,
        name,
        color,
    };
    Ok((StatusCode::CREATED, Json(vendor)))
}

async fn list_invoices(
    State(state): State<AppState>,
    Path(store_id): Path<i64>,
    Query(query): Query<MonthQuery>,
) -> AppResult<Json<Vec<Invoice>>> {
    require_store(&state.db, store_id).await?;
    let (start, end) = month_range(query.year, query.month)?;

    let invoices = sqlx::query_as::<_, Invoice>(
        r#"
        SELECT invoices.id,
               invoices.store_id,
               invoices.vendor_id,
               vendors.name AS vendor_name,
               vendors.color AS vendor_color,
               invoices.date
        FROM invoices
        INNER JOIN vendors ON vendors.id = invoices.vendor_id
        WHERE invoices.store_id = ? AND invoices.date >= ? AND invoices.date < ?
        ORDER BY invoices.date, vendors.name
        "#,
    )
    .bind(store_id)
    .bind(start.to_string())
    .bind(end.to_string())
    .fetch_all(&state.db)
    .await?;

    Ok(Json(invoices))
}

async fn create_invoice(
    State(state): State<AppState>,
    Path(store_id): Path<i64>,
    Json(payload): Json<CreateInvoice>,
) -> AppResult<(StatusCode, Json<Invoice>)> {
    require_store(&state.db, store_id).await?;
    let date = parse_date(&payload.date)?;
    let vendor = require_vendor(&state.db, store_id, payload.vendor_id).await?;

    let result = sqlx::query("INSERT INTO invoices (store_id, vendor_id, date) VALUES (?, ?, ?)")
        .bind(store_id)
        .bind(payload.vendor_id)
        .bind(date.to_string())
        .execute(&state.db)
        .await?;

    let invoice = Invoice {
        id: result.last_insert_rowid(),
        store_id,
        vendor_id: payload.vendor_id,
        vendor_name: vendor.name,
        vendor_color: vendor.color,
        date: date.to_string(),
    };
    Ok((StatusCode::CREATED, Json(invoice)))
}

async fn delete_invoice(
    State(state): State<AppState>,
    Path(invoice_id): Path<i64>,
) -> AppResult<StatusCode> {
    let result = sqlx::query("DELETE FROM invoices WHERE id = ?")
        .bind(invoice_id)
        .execute(&state.db)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::not_found("invoice not found"));
    }

    Ok(StatusCode::NO_CONTENT)
}

async fn require_store(db: &SqlitePool, store_id: i64) -> AppResult<()> {
    let found: Option<(i64,)> = sqlx::query_as("SELECT id FROM stores WHERE id = ?")
        .bind(store_id)
        .fetch_optional(db)
        .await?;
    found
        .map(|_| ())
        .ok_or_else(|| AppError::not_found("store not found"))
}

async fn require_vendor(db: &SqlitePool, store_id: i64, vendor_id: i64) -> AppResult<Vendor> {
    sqlx::query_as::<_, Vendor>(
        "SELECT id, store_id, name, color FROM vendors WHERE id = ? AND store_id = ?",
    )
    .bind(vendor_id)
    .bind(store_id)
    .fetch_optional(db)
    .await?
    .ok_or_else(|| AppError::bad_request("vendor does not belong to this store"))
}

fn clean_name(value: String) -> AppResult<String> {
    let cleaned = value.trim().to_string();
    if cleaned.is_empty() {
        return Err(AppError::bad_request("name is required"));
    }
    if cleaned.chars().count() > 120 {
        return Err(AppError::bad_request(
            "name must be 120 characters or fewer",
        ));
    }
    Ok(cleaned)
}

fn clean_hex_color(value: String) -> AppResult<String> {
    let color = value.trim();
    let valid = color.len() == 7
        && color.starts_with('#')
        && color.chars().skip(1).all(|ch| ch.is_ascii_hexdigit());
    if !valid {
        return Err(AppError::bad_request(
            "color must be a hex value like #2563eb",
        ));
    }
    Ok(color.to_ascii_lowercase())
}

fn parse_date(value: &str) -> AppResult<NaiveDate> {
    NaiveDate::parse_from_str(value, "%Y-%m-%d")
        .map_err(|_| AppError::bad_request("date must use YYYY-MM-DD format"))
}

fn month_range(year: i32, month: u32) -> AppResult<(NaiveDate, NaiveDate)> {
    let start = NaiveDate::from_ymd_opt(year, month, 1)
        .ok_or_else(|| AppError::bad_request("invalid year or month"))?;
    let (next_year, next_month) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    let end = NaiveDate::from_ymd_opt(next_year, next_month, 1)
        .ok_or_else(|| AppError::bad_request("invalid year or month"))?;
    Ok((start, end))
}

fn map_constraint_error(error: sqlx::Error) -> AppError {
    match error {
        sqlx::Error::Database(db_error)
            if db_error.message().to_ascii_lowercase().contains("unique") =>
        {
            AppError::bad_request("that name already exists")
        }
        other => AppError::from(other),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn database_allows_duplicate_vendor_invoices_on_same_day() {
        let db = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("connect to in-memory sqlite");
        initialize_database(&db).await.expect("initialize schema");

        let store_id = sqlx::query("INSERT INTO stores (name) VALUES ('Store A')")
            .execute(&db)
            .await
            .expect("insert store")
            .last_insert_rowid();
        let vendor_id = sqlx::query(
            "INSERT INTO vendors (store_id, name, color) VALUES (?, 'Frontier Produce', '#2563eb')",
        )
        .bind(store_id)
        .execute(&db)
        .await
        .expect("insert vendor")
        .last_insert_rowid();

        for _ in 0..2 {
            sqlx::query(
                "INSERT INTO invoices (store_id, vendor_id, date) VALUES (?, ?, '2025-01-01')",
            )
            .bind(store_id)
            .bind(vendor_id)
            .execute(&db)
            .await
            .expect("insert duplicate-day invoice");
        }

        let (count,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM invoices WHERE vendor_id = ? AND date = '2025-01-01'",
        )
        .bind(vendor_id)
        .fetch_one(&db)
        .await
        .expect("count invoices");

        assert_eq!(count, 2);
    }
}

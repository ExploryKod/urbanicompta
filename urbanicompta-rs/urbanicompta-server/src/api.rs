//! The accounts and their saved games over HTTP, for the home page and the game's menu. The login answers with the session's cookie, which the
//! page cannot read (`HttpOnly`) and the browser sends with every request and with the WebSocket, never for another site's page (`SameSite=Strict`).

use std::net::IpAddr;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::extract::{DefaultBodyLimit, Path, State};
use axum::http::header::{CONTENT_LENGTH, COOKIE, ORIGIN, SET_COOKIE};
use axum::http::{HeaderMap, Request, StatusCode};
use axum::middleware::{Next, from_fn_with_state};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::{Value, json};
use tower_governor::governor::GovernorConfigBuilder;
use tower_governor::key_extractor::KeyExtractor;
use tower_governor::{GovernorError, GovernorLayer};

use crate::account::{Ask, answer};
use crate::store::{Store, limits_of, password_matches};

const SESSION_COOKIE: &str = "urbanicompta_session";
/// How long the browser keeps the cookie, in seconds: the store alone says when a session is over.
const COOKIE_AGE: u32 = 400 * 24 * 60 * 60;
/// A password's check takes memory on purpose: one at a time, however many ask.
static CHECKING: Mutex<()> = Mutex::new(());

/// The session token a request's cookies carry.
pub fn session_token(headers: &HeaderMap) -> Option<&str> {
    let cookies = headers.get(COOKIE)?.to_str().ok()?;
    cookies.split(';').find_map(|cookie| cookie.trim().strip_prefix(SESSION_COOKIE)?.strip_prefix('='))
}

/// The `Set-Cookie` of a session. `Secure` unless the page that asks is a plain-HTTP one (development), which would drop it.
fn session_cookie(request: &HeaderMap, token: &str, age: u32) -> [(axum::http::HeaderName, String); 1] {
    let plain = request.get(ORIGIN).and_then(|origin| origin.to_str().ok()).is_some_and(|origin| origin.starts_with("http://"));
    let secure = if plain { "" } else { "; Secure" };
    [(SET_COOKIE, format!("{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}{secure}"))]
}

pub type Saves = Arc<Mutex<Store>>;
type Answer = Result<Json<Value>, (StatusCode, String)>;

fn broken(error: impl ToString) -> (StatusCode, String) {
    (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

fn refused(status: StatusCode, message: &str) -> (StatusCode, String) {
    (status, message.to_owned())
}

/// Runs `work` for the account the request's session names.
fn signed<T>(saves: &Saves, headers: &HeaderMap, work: impl FnOnce(&Store, &str) -> Result<T, (StatusCode, String)>) -> Result<T, (StatusCode, String)> {
    let store = saves.lock().map_err(broken)?;
    let pseudo = match session_token(headers) {
        Some(token) => store.resume(token).map_err(broken)?,
        None => None,
    };
    match pseudo {
        Some(pseudo) => work(&store, &pseudo),
        None => Err(refused(StatusCode::UNAUTHORIZED, "no open session")),
    }
}

fn text<'a>(body: &'a Value, name: &str) -> Result<&'a str, (StatusCode, String)> {
    body[name].as_str().ok_or_else(|| (StatusCode::BAD_REQUEST, format!("no {name}")))
}

/// What the account of the request's session asks (`account.rs`), answered in HTTP.
fn asked(saves: &Saves, headers: &HeaderMap, ask: Ask, body: Value) -> Answer {
    signed(saves, headers, |store, pseudo| match answer(store, pseudo, &ask, &body) {
        Ok(reply) => Ok(Json(reply)),
        Err((status, reason)) => Err((StatusCode::from_u16(status).map_err(broken)?, reason)),
    })
}

async fn login(State(saves): State<Saves>, headers: HeaderMap, Json(body): Json<Value>) -> Result<impl IntoResponse, (StatusCode, String)> {
    let (pseudo, password) = (text(&body, "pseudo")?, text(&body, "password")?.to_owned());
    let hash = saves.lock().map_err(broken)?.password_hash(pseudo).map_err(broken)?;
    // Checked aside, the store free: the others are not kept waiting.
    let right = tokio::task::spawn_blocking(move || {
        let _one = CHECKING.lock().map_err(|error| error.to_string())?;
        password_matches(&password, hash.as_deref())
    })
    .await
    .map_err(broken)?
    .map_err(broken)?;
    if !right {
        // Slows down who tries passwords one after another.
        tokio::time::sleep(Duration::from_secs(1)).await;
        return Err(refused(StatusCode::UNAUTHORIZED, "wrong pseudo or password"));
    }
    let token = saves.lock().map_err(broken)?.open_session(pseudo).map_err(broken)?;
    Ok((session_cookie(&headers, &token, COOKIE_AGE), Json(json!({ "pseudo": pseudo }))))
}

async fn logout(State(saves): State<Saves>, headers: HeaderMap) -> Result<impl IntoResponse, (StatusCode, String)> {
    if let Some(token) = session_token(&headers) {
        saves.lock().map_err(broken)?.close_session(token).map_err(broken)?;
    }
    Ok((session_cookie(&headers, "", 0), Json(json!({}))))
}

async fn whoami(State(saves): State<Saves>, headers: HeaderMap) -> Answer {
    asked(&saves, &headers, Ask::Account, Value::Null)
}

async fn list(State(saves): State<Saves>, headers: HeaderMap) -> Answer {
    asked(&saves, &headers, Ask::Saves, Value::Null)
}

async fn profiles(State(saves): State<Saves>, headers: HeaderMap) -> Answer {
    asked(&saves, &headers, Ask::Profiles, Value::Null)
}

async fn add_profile(State(saves): State<Saves>, headers: HeaderMap, Json(body): Json<Value>) -> Answer {
    asked(&saves, &headers, Ask::AddProfile, body)
}

async fn delete_profile(State(saves): State<Saves>, headers: HeaderMap, Path(profile): Path<String>) -> Answer {
    asked(&saves, &headers, Ask::DeleteProfile(profile), Value::Null)
}

async fn create(State(saves): State<Saves>, headers: HeaderMap, Json(body): Json<Value>) -> Answer {
    asked(&saves, &headers, Ask::Create, body)
}

async fn read(State(saves): State<Saves>, headers: HeaderMap, Path(id): Path<String>) -> Answer {
    asked(&saves, &headers, Ask::Read(id), Value::Null)
}

async fn overwrite(State(saves): State<Saves>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Answer {
    asked(&saves, &headers, Ask::Overwrite(id), body)
}

async fn rename(State(saves): State<Saves>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Answer {
    asked(&saves, &headers, Ask::Rename(id), body)
}

async fn delete(State(saves): State<Saves>, headers: HeaderMap, Path(id): Path<String>) -> Answer {
    asked(&saves, &headers, Ask::Delete(id), Value::Null)
}

/// Logins an address may try at once, then one more every `LOGIN_REFILL`.
const LOGIN_BURST: u32 = 5;
const LOGIN_REFILL: Duration = Duration::from_secs(6);

/// The visitor's address as the proxy in front gives it (nginx, or the development server). It is believed only because the server listens to its own
/// machine alone. A request without it did not come through a proxy set up for it, and is refused.
#[derive(Clone)]
struct Visitor;

impl KeyExtractor for Visitor {
    type Key = IpAddr;

    fn extract<T>(&self, request: &Request<T>) -> Result<IpAddr, GovernorError> {
        let address = request.headers().get("x-real-ip").and_then(|value| value.to_str().ok()?.parse().ok());
        address.ok_or(GovernorError::UnableToExtractKey)
    }
}

fn limited(error: GovernorError) -> axum::response::Response {
    match error {
        GovernorError::TooManyRequests { wait_time, .. } => {
            (StatusCode::TOO_MANY_REQUESTS, format!("trop d'essais de connexion : réessayez dans {} s", wait_time + 1)).into_response()
        }
        other => (StatusCode::INTERNAL_SERVER_ERROR, format!("the proxy gives no X-Real-IP, the login is refused: {other}")).into_response(),
    }
}

/// Must be called inside the Tokio runtime: it starts the task that forgets the addresses whose limit is whole again.
pub fn routes(saves: Saves) -> Router {
    let config = GovernorConfigBuilder::default()
        .period(LOGIN_REFILL)
        .burst_size(LOGIN_BURST)
        .key_extractor(Visitor)
        .finish()
        .expect("a burst and a period above zero");
    let limiter = config.limiter().clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(60)).await;
            limiter.retain_recent();
        }
    });
    // Only the login is counted: the layer is laid before the other methods are added.
    let session = post(login).layer(GovernorLayer::new(config).error_handler(limited)).get(whoami).delete(logout);
    let account = Router::new()
        .route("/api/profiles", get(profiles).post(add_profile))
        .route("/api/profiles/{name}", axum::routing::delete(delete_profile))
        .route("/api/saves", get(list).post(create))
        .route("/api/saves/{id}", get(read).put(overwrite).patch(rename).delete(delete))
        .route_layer(from_fn_with_state(saves.clone(), gate));
    Router::new()
        // Read before anyone is known: a pseudo and a password, nothing larger.
        .route("/api/session", session.layer(DefaultBodyLimit::max(4 * 1024)))
        .merge(account)
        .with_state(saves)
}

/// Who asks is known before anything of what they send is read: a stranger is refused unread, and an account reads no more than its limit.
async fn gate(State(saves): State<Saves>, mut request: axum::extract::Request, next: Next) -> Result<axum::response::Response, (StatusCode, String)> {
    let limit = signed(&saves, request.headers(), |_, pseudo| Ok(limits_of(pseudo).save_bytes))?;
    let limit = limit.ok_or_else(|| refused(StatusCode::INTERNAL_SERVER_ERROR, "an account with no limit is the desktop application's own, never one of the server"))?;
    let announced = request.headers().get(CONTENT_LENGTH).and_then(|length| length.to_str().ok()?.parse::<usize>().ok());
    if announced.is_some_and(|length| length > limit) {
        return Err((StatusCode::PAYLOAD_TOO_LARGE, format!("cette partie dépasse la taille permise à ce compte ({} Mo)", limit / (1024 * 1024))));
    }
    // A body that does not announce its length is stopped at the limit all the same.
    DefaultBodyLimit::max(limit).apply(&mut request);
    Ok(next.run(request).await)
}
